@group(1) @binding(0) var<storage, read_write> springs: array<Spring>;

@compute @workgroup_size(64)
fn integrateSway(@builtin(global_invocation_id) gid: vec3u) {
  let i=gid.x;
  if (i>=F.dynCount) { return; }
  let b=instances[DYN_BASE+i];
  let dt=clamp(F.dt,.001,.034);
  var previous=springs[i];
  if (previous.entity!=b.entity || (b.flags&FLAG_NO_INTERPOLATE)!=0u || F.historyValid<.5) {
    previous=Spring(vec3f(0),b.entity,vec3f(0),0,vec3f(0),0,b.pos,0,vec3f(0),0);
  }
  let rootVelocity=clamp((b.pos-previous.bonePosition)/dt,vec3f(-8),vec3f(8));
  let impulse=clamp((rootVelocity-previous.boneVelocity)/dt,vec3f(-30),vec3f(30));
  let drag=-rootVelocity*.27;
  let windForce=wind(b.pos,F.time)*1.4;
  let mass=1.0;
  let k=86.0; let c=2.0*sqrt(k*mass)*.52;
  let force=windForce+drag-impulse*.17-k*previous.offset-c*previous.velocity;
  let speed=previous.velocity+force*dt;
  let offset=clamp(previous.offset+speed*dt,vec3f(-.115),vec3f(.115));
  springs[i]=Spring(offset,b.entity,speed,0,previous.offset,0,b.pos,0,rootVelocity,0);
}
