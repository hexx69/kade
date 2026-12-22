// Vertex stages for the camera and the shadow cascades. Instances come from the GPU-built visible lists.
struct Draw { base: u32, view: u32, closedGlass: u32, p1: u32 }
@group(1) @binding(0) var<storage, read> visible: array<u32>;
@group(1) @binding(1) var<uniform> draw: Draw;
@group(1) @binding(2) var<storage, read> bucketOffsets: array<u32>;
@group(1) @binding(3) var<storage, read> springs: array<Spring>;
struct DrawRig { bone: u32, cloth: u32, dirt: f32, wet: f32, blood: f32, tint: f32, hair: u32, coverage: f32 }
@group(1) @binding(4) var<storage, read> rigs: array<DrawRig>;
struct LooseOffset { current: vec4f, previous: vec4f }
@group(1) @binding(5) var<storage, read> looseCloth: array<LooseOffset>;

fn poseRoot(idx: u32) -> u32 {
  if(idx>=DYN_BASE) {
    let rig=rigs[idx-DYN_BASE];
    if(rig.bone!=0u) { return DYN_BASE+rig.bone-1u; }
  }
  return idx;
}

struct VIn {
  @builtin(instance_index) ii: u32,
  @location(0) pos: vec3f,
  @location(1) nrm: vec4f,
  @location(2) uv: vec2f,
  @location(3) material: u32,
  @location(4) tangent: vec4f,
  @location(5) aux: vec4f,
  @location(6) bones: vec4u,
  @location(7) weights: vec4f,
}
struct VOut {
  // The depth prepass and colour pass compile their vertex stage separately.
  // Their clip-space positions must round identically for the depth test.
  @builtin(position) @invariant pos: vec4f,
  @location(0) wpos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) @interpolate(flat) inst: u32,
  @location(3) @interpolate(flat) part: u32,
  @location(4) cur: vec4f,
  @location(5) prev: vec4f,
  @location(6) assetUV: vec2f,
  @location(7) @interpolate(flat) assetMaterial: u32,
  @location(8) assetTangent: vec4f,
  @location(9) assetAux: vec4f,
  @location(10) @interpolate(flat) decal: u32,
  @location(11) @interpolate(flat) kit: vec4f,
  @location(12) skinZone: vec4f,
  @location(13) @interpolate(flat) lodFade: u32,
  @location(14) @interpolate(flat) coverage: f32,
}

fn visibleCoverage(coverage:f32,pattern:f32) -> bool {
  return select((pattern < coverage), (pattern >= coverage - 2.0), (coverage >= 2.0));
}

fn lodVisible(in:VOut) -> bool {
  if(in.lodFade==0u && in.coverage==1.0){return true;}
  let pattern=fract(52.9829189*fract(dot(floor(in.pos.xy),vec2f(.06711056,.00583715))));
  if(!visibleCoverage(in.coverage,fract(pattern+.382))){return false;}
  if(in.lodFade==0u){return true;}
  let t=f32(in.lodFade&255u)/255.0;
  return (pattern<t)==((in.lodFade&256u)!=0u);
}

fn xformP(q: vec4f, s: vec3f, t: vec3f, p: vec3f) -> vec3f { return qrot(q, p * s) + t; }

fn swayPosition(v: VIn, idx: u32, wp: vec3f, previous: bool) -> vec3f {
  if (v.aux.w<=.001) { return wp; }
  let time=F.time-select(0.0,F.dt,previous);
  if(idx>=DYN_BASE) {
    let root=poseRoot(idx);
    if(distance(instances[root].pos,F.camPos)>25.0) { return wp; }
    let slot=rigs[idx-DYN_BASE].cloth;
    let node=v.material>>10u;
    if(slot>0u && node>0u) {
      let offset=looseCloth[(slot-1u)*CLOTH_JOB_SIZE+node-1u];
      return wp+select(offset.current.xyz,offset.previous.xyz,previous)*v.aux.w/max(offset.current.w,v.aux.w);
    }
  }
  var offset=elasticWind(instances[idx].pos,time);
  if (idx>=DYN_BASE) {
    offset*=.22;
    let weighted=dot(v.weights,vec4f(1.0))>.001;
    if (weighted) {
      for(var j=0u;j<4u;j++) {
        if(v.weights[j]<=0.0){continue;}
        let spr=springs[poseRoot(idx)-DYN_BASE+v.bones[j]];
        offset+=select(spr.offset,spr.previousOffset,previous)*v.weights[j];
      }
    } else {
      let spr=springs[idx-DYN_BASE];
      offset+=select(spr.offset,spr.previousOffset,previous);
    }
  }
  return wp+offset*v.aux.w*v.aux.w;
}

fn skinPosition(v: VIn, idx: u32, previous: bool) -> vec3f {
  var p = vec3f(0.0);
  for (var j = 0u; j < 4u; j++) {
    if (v.weights[j] <= 0.0) { continue; }
    let bone = v.bones[j];
    let root=poseRoot(idx);
    let rest = restBone(bone);
    var part = instances[root+bone];
    if (previous) { part = dynPrev[root-DYN_BASE+bone]; }
    p += xformP(part.rot,part.scale/rest.scale,part.pos,v.pos-rest.pos)*v.weights[j];
  }
  return p;
}

@vertex
fn vs_main(v: VIn) -> VOut {
  let record=visible[bucketOffsets[draw.base]+v.ii];
  let idx=record&((1u<<DRAW_INDEX_BITS)-1u);
  let inst = instances[idx];
  var wp = xformP(inst.rot, inst.scale, inst.pos, v.pos);
  var pwp = wp;
  if (idx >= DYN_BASE) {
    let pi = dynPrev[idx - DYN_BASE];
    pwp = xformP(pi.rot, pi.scale, pi.pos, v.pos);
  }
  var normal = qrot(inst.rot,v.nrm.xyz/max(inst.scale,vec3f(.0001)));
  var tangent = qrot(inst.rot,v.tangent.xyz*inst.scale);
  if (v.weights.x+v.weights.y+v.weights.z+v.weights.w > 0.0 && idx >= DYN_BASE) {
    wp = skinPosition(v,idx,false);
    pwp = skinPosition(v,idx,true);
    normal = vec3f(0);
    tangent = vec3f(0);
    for (var j=0u;j<4u;j++) {
      if (v.weights[j]<=0.0) { continue; }
      let b = instances[poseRoot(idx)+v.bones[j]];
      let scale = b.scale/restBone(v.bones[j]).scale;
      normal += qrot(b.rot,v.nrm.xyz/max(scale,vec3f(.0001)))*v.weights[j];
      tangent += qrot(b.rot,v.tangent.xyz*scale)*v.weights[j];
    }
  }
  wp=swayPosition(v,idx,wp,false);
  pwp=swayPosition(v,idx,pwp,true);
  var o: VOut;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.wpos = wp;
  o.nrm = normalize(normal);
  o.assetUV = v.uv;
  o.kit=vec4f(0);
  o.skinZone=vec4f(0);
  o.coverage=1.0;
  if(idx>=DYN_BASE) {
    let rig=rigs[idx-DYN_BASE];
    if(rig.bone>0u){o.coverage=rig.coverage;}
    o.kit=vec4f(rig.dirt,rig.wet,rig.blood,rig.tint);
    let hand=dot(v.weights,select(vec4f(0),vec4f(1),v.bones==vec4u(BONE_HAND_L))+select(vec4f(0),vec4f(1),v.bones==vec4u(BONE_HAND_R)));
    let crown=smoothstep(1.65,1.745,v.pos.y)*smoothstep(-.085,-.022,v.pos.z);
    let back=smoothstep(1.485,1.558,v.pos.y)*smoothstep(-.008,.055,v.pos.z);
    let scalp=max(crown,back)*f32(rig.hair&1u);
    let thin=smoothstep(.056,.091,abs(v.pos.x))*smoothstep(1.56,1.67,v.pos.y);
    let eye=(1.0-smoothstep(-.088,-.053,v.pos.z))*smoothstep(1.584,1.609,v.pos.y)*(1.0-smoothstep(1.655,1.68,v.pos.y));
    o.skinZone=vec4f(select(scalp,2.0,(rig.hair&2u)!=0u),smoothstep(.62,.92,hand)*(1.0-smoothstep(.85,.92,v.pos.y)),thin,eye);
  }
  o.assetMaterial = v.material & 511u;
  o.decal = (v.material>>9u)&1u;
  if (o.decal!=0u) { o.pos.z += o.pos.w*.000025; }
  o.assetTangent = vec4f(normalize(tangent+vec3f(1e-6,0,0)),v.tangent.w);
  o.assetAux = v.aux;
  o.inst = idx;
  o.lodFade=record>>DRAW_INDEX_BITS;
  o.part = u32(round(v.nrm.w * 32.767));
  o.cur = F.viewProjU * vec4f(wp, 1.0);
  o.prev = F.prevViewProjU * vec4f(pwp, 1.0);
  return o;
}

struct ShadowOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) material: u32,
  @location(2) @interpolate(flat) coverage: f32,
}
@vertex
fn vs_shadow(v: VIn) -> ShadowOut {
  let idx = visible[bucketOffsets[draw.base]+v.ii];
  let inst = instances[idx];
  var wp = xformP(inst.rot, inst.scale, inst.pos, v.pos);
  if (v.weights.x+v.weights.y+v.weights.z+v.weights.w > 0.0 && idx >= DYN_BASE) { wp = skinPosition(v,idx,false); }
  wp=swayPosition(v,idx,wp,false);
  var out: ShadowOut;
  out.pos = F.cascadeVP[(draw.view-1u)%3u]*vec4f(wp,1);
  out.uv = v.uv;
  out.material = select(inst.material,(v.material&511u)-1u,(v.material&511u)>0u);
  out.coverage=1.0;
  if(idx>=DYN_BASE && rigs[idx-DYN_BASE].bone>0u){out.coverage=rigs[idx-DYN_BASE].coverage;}
  return out;
}
