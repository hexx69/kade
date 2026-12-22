// A projected small step uses compliance scaled by dt², so frame rate does
// not change fabric stiffness. The last solved frame supplies motion vectors.
// Mesh-load work welds seams and limits the simulation graph before upload.
// Six nearest people use this solver. Distant clothes use the bone springs.
// Measure the separate cloth timestamp with weighted assets and running or cut cameras.
struct Node {
  p: vec3f, leash: f32,
  bones: u32, weights: u32, stretch: u32, bend: u32,
  softness: f32, p0: f32, p1: f32, p2: f32,
}
struct Job { count: u32, first: u32, root: u32, reset: u32, pad: vec4u }
struct State { offset: vec3f, p0: f32, velocity: vec3f, p1: f32 }
struct Predicted {
  skinnedAnchor: vec3f, p0: f32,
  p: vec3f, p1: f32,
  previous: vec3f, p2: f32,
  anchorVelocity: vec3f, p3: f32,
}
struct LooseOutput { current: vec4f, previous: vec4f }
@group(1) @binding(0) var<storage,read> nodes: array<Node>;
@group(1) @binding(1) var<storage,read> jobs: array<Job>;
@group(1) @binding(2) var<storage,read_write> state: array<State>;
@group(1) @binding(3) var<storage,read_write> projected: array<Predicted>;
@group(1) @binding(4) var<storage,read_write> out: array<LooseOutput>;

fn skinnedAnchor(n:Node,root:u32) -> vec3f {
  var pos=vec3f(0);
  let weights=unpack4x8unorm(n.weights);
  for(var j=0u;j<4u;j++) {
    if(weights[j]<=0.0){continue;}
    let id=(n.bones>>(j*8u))&255u;
    let b=instances[root+id];
    let rest=restBone(id);
    pos+=(b.pos+qrot(b.rot,(n.p-rest.pos)*b.scale/rest.scale))*weights[j];
  }
  return pos;
}

fn checkReset(job:Job,root:u32) -> bool {
  return job.reset!=0u || F.historyValid<.5 || (instances[root].flags&FLAG_NO_INTERPOLATE)!=0u;
}

fn looseEdge(n:Node) -> f32 {
  let hem=smoothstep(.88,.96,n.p.y)*(1.0-smoothstep(1.10,1.19,n.p.y));
  return select(hem,f32(n.softness>1.5),n.softness!=1.0);
}

@compute @workgroup_size(64)
fn predict(@builtin(global_invocation_id) gid:vec3u) {
  let job=jobs[gid.y];
  if(gid.x>=job.count) { return; }
  let k=gid.y*CLOTH_JOB_SIZE+gid.x;
  let n=nodes[job.first+gid.x];
  let root=DYN_BASE+job.root;
  let p=skinnedAnchor(n,root);
  let dt=clamp(F.dt,.004,.032);
  var old=state[k];
  let reset=checkReset(job,root);
  if(reset || n.leash<=.001) { old=State(vec3f(0),0,vec3f(0),0); }
  let edge=looseEdge(n);
  let hair=n.softness>1.5;
  let frequency=select(13.0,15.5,hair);
  let resistance=mix(mix(11.0,17.0,F.weather.x)*n.softness,frequency*mix(1.1,1.5,F.weather.x),edge);
  let air=wind(p,F.time)*1.65*n.softness;
  let gravity=vec3f(0,-9.81*(.28+.20*F.weather.x),0);
  let restoring=-old.offset*(frequency*frequency*edge);
  var velocity=old.velocity*exp(-dt*resistance)+(gravity+air+restoring)*dt;
  var anchorVelocity=vec3f(0);
  if(!reset) {
    let prior=projected[k];
    let displacement=p-prior.skinnedAnchor;
    let measured=clamp(displacement/dt,vec3f(-4),vec3f(4));
    anchorVelocity=mix(prior.anchorVelocity,measured,1.0-exp(-dt*34.0));
    // Predict in the moving anchor's reference frame. The momentum change
    // drives follow-through when a turn starts or ends.
    let inertia=mix(.44,select(.28,.26,hair),edge);
    velocity-=(anchorVelocity-prior.anchorVelocity)*inertia*n.leash;
    velocity-=displacement*(mix(.28,.21,edge)/sqrt(dt));
  }
  let leash=n.leash*.12;
  let offset=old.offset+velocity*dt;
  let capped=offset*min(1.0,leash/max(length(offset),1e-5));
  projected[k]=Predicted(p,0,p+capped,0,old.offset,0,anchorVelocity,0);
}

fn projectCapsules(pos:vec3f, root:u32) -> vec3f {
  var p=pos;
  for(var id=0u;id<BONE_COUNT;id++) {
    let bone=instances[root+id];
    let r=select(min(bone.scale.x,bone.scale.z)*.265,min(bone.scale.x,bone.scale.z)*.43,id<=BONE_HEAD||id==BONE_HAND_L||id==BONE_HAND_R);
    let halfLength=max(0.0,bone.scale.y*.47-r);
    let delta=p-bone.pos;
    let d2=dot(delta,delta);
    let reach=r+halfLength+.019;
    if(d2>reach*reach) { continue; }
    let axis=qrot(bone.rot,vec3f(0,1,0));
    let centre=bone.pos+axis*clamp(dot(delta,axis),-halfLength,halfLength);
    let d=p-centre;
    let lengthD=length(d);
    if(lengthD<r+.008) { p+=select(vec3f(0,0,1),d/max(lengthD,1e-5),lengthD>1e-5)*(r+.008-lengthD); }
  }
  return p;
}

fn projectLink(node:Node, vertex:Predicted, k:u32, first:u32, other:u32, compliance:f32, dt:f32) -> vec3f {
  if(other>=CLOTH_JOB_SIZE){return vec3f(0);}
  let otherNode=nodes[first+other];
  let point=projected[k+other];
  let separation=vertex.p-point.p;
  let l=max(length(separation),1e-5);
  // Retain the rest edge in slack cloth, but permit skinning to set a
  // longer anchor distance where an articulated joint requires it.
  let rest=max(length(node.p-otherNode.p),length(vertex.skinnedAnchor-point.skinnedAnchor)*.97);
  let invMass=node.leash;
  let inverse=invMass+otherNode.leash+compliance/(dt*dt);
  let dl=-(l-rest)/max(1e-5,inverse);
  return separation/l*dl*invMass;
}

@compute @workgroup_size(64)
fn constrain(@builtin(global_invocation_id) gid:vec3u) {
  let job=jobs[gid.y];
  if(gid.x>=job.count) { return; }
  let base=gid.y*CLOTH_JOB_SIZE;
  let k=base+gid.x;
  let n=nodes[job.first+gid.x];
  let root=DYN_BASE+job.root;
  let data=projected[k];
  let dt=clamp(F.dt,.004,.032);
  if(n.leash<=.001) {
    out[k]=LooseOutput(vec4f(0),vec4f(0));
    state[k]=State(vec3f(0),0,vec3f(0),0);
    return;
  }
  var update=vec3f(0);
  for(var i=0u;i<3u;i++) {
    update+=projectLink(n,data,base,job.first,(n.stretch>>(i*10u))&1023u,.000025*n.softness,dt);
  }
  for(var i=0u;i<2u;i++) {
    update+=projectLink(n,data,base,job.first,(n.bend>>(i*10u))&1023u,.002*n.softness,dt);
  }
  let anchorRate=mix(11.0,35.0,F.weather.x)*(1.0-.58*n.leash)*(1.0-looseEdge(n));
  let anchorStrength=1.0-exp(-dt*anchorRate);
  var p=mix(data.p+update*.37,data.skinnedAnchor,anchorStrength);
  p=projectCapsules(p,root);
  let delta=p-data.skinnedAnchor;
  let offset=delta*min(1.0,n.leash*.12/max(length(delta),1e-5));
  let previous=data.previous;
  let velocity=clamp((offset-previous)/dt,vec3f(-1.6),vec3f(1.6));
  state[k]=State(offset,0,velocity,0);
  out[k]=LooseOutput(vec4f(offset,n.leash),vec4f(previous,0));
}
