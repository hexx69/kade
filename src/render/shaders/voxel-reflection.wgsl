fn voxelReflection(p: vec3f, n: vec3f, ray: vec3f) -> vec4f {
  let step = cellSize(0u) * .80;
  var q = p + n * step * 1.4 + ray * step;
  for (var i = 0u; i < 19u; i++) {
    let coord = voxelCoord(q, 0u);
    if (!gridInside(coord)) { break; }
    let v = grid[gridIndex(coord,0u)];
    if (v != 0u) {
      let color = unpack4x8unorm(v).rgb;
      let emis = f32((v >> 24u) & 127u) * .25;
      let weight = .32 * (1.0 - f32(i) / 20.0);
      return vec4f(color * (emis + .075) * weight, weight);
    }
    q += ray * step;
  }
  return vec4f(0);
}
