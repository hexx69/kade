struct Spring {
  offset: vec3f, entity: u32,
  velocity: vec3f, _padA: f32,
  previousOffset: vec3f, _padB: f32,
  bonePosition: vec3f, _padC: f32,
  boneVelocity: vec3f, _padD: f32,
}

fn wind(p: vec3f, t: f32) -> vec3f {
  let phase=dot(p.xz,vec2f(.177,.103));
  let gust=sin(t*1.64+phase)*.71+sin(t*3.7+phase*.43)*.26;
  return vec3f(F.wind.x,.11,F.wind.y)*gust;
}

fn elasticWind(p: vec3f, t: f32) -> vec3f {
  // Steady response of x'' + c x' + k x = A sin(wt). Using a closed form
  // keeps static plants and cables stable when they stream in or change LOD.
  let phase=dot(p.xz,vec2f(.177,.103));
  let w=1.64;
  let k=41.0; let c=8.3;
  let phaseLag=atan2(c*w,k-w*w);
  let amplitude=1.0/sqrt(pow(k-w*w,2.0)+pow(c*w,2.0));
  let gust=sin(t*w+phase-phaseLag)*amplitude*3.0+sin(t*3.7+phase*.43-.64)*.016;
  return vec3f(F.wind.x,.10,F.wind.y)*gust;
}
