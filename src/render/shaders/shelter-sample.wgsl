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
