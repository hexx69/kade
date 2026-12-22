fn precipitationExposure(p: vec3f, n: vec3f) -> f32 {
  // Sample outside the wall face. A floor's own top is below the roof threshold.
  let probe=p+vec3f(n.x,0.0,n.z)*.68;
  var level=0u;
  let fine=vec2i(floor((probe.xz-F.voxelOrigin[0].xz)/F.voxelOrigin[0].w));
  if (any(fine<vec2i(0)) || any(fine>=vec2i(64))) { level=1u; }
  let cell=F.voxelOrigin[level].w;
  let q=vec2i(floor((probe.xz-F.voxelOrigin[level].xz)/cell));
  if (any(q<vec2i(0)) || any(q>=vec2i(64))) { return 1.0; }
  let top=shelter[level*4096u+u32(q.y)*64u+u32(q.x)];
  return 1.0-smoothstep(cell*.8,cell*1.4,top-p.y);
}

fn surfaceExposure(p: vec3f, n: vec3f) -> f32 {
  let probe=p+vec3f(n.x,0.0,n.z)*.68;
  let fine=(probe.xz-F.voxelOrigin[0].xz)/F.voxelOrigin[0].w;
  let level=select(0u,1u,any(fine<vec2f(1)) || any(fine>vec2f(63)));
  let cell=F.voxelOrigin[level].w;
  let uv=(probe.xz-F.voxelOrigin[level].xz)/cell-vec2f(.5);
  if(any(uv<vec2f(-.5)) || any(uv>vec2f(63.5))) { return 1.0; }
  let q=vec2i(floor(uv));
  let lo=vec2u(clamp(q,vec2i(0),vec2i(63)));
  let hi=vec2u(clamp(q+vec2i(1),vec2i(0),vec2i(63)));
  let base=level*4096u;
  let heights=vec4f(shelter[base+lo.y*64u+lo.x],shelter[base+lo.y*64u+hi.x],
    shelter[base+hi.y*64u+lo.x],shelter[base+hi.y*64u+hi.x]);
  // Blend coverage after the height test. Interpolated heights would make the
  // edge expand with the height of the roof and leave visible grid squares.
  let coverage=smoothstep(vec4f(cell*.8),vec4f(cell*1.4),heights-vec4f(p.y));
  let t=fract(uv);
  let w=t*t*(3.0-2.0*t);
  return 1.0-mix(mix(coverage.x,coverage.y,w.x),mix(coverage.z,coverage.w,w.x),w.y);
}
