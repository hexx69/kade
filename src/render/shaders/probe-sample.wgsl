fn probeLight(p: vec3f, n: vec3f) -> vec3f {
  var level = 0u;
  let local = voxelCoord(p, 0u);
  if (any(local < vec3i(6)) || any(local >= vec3i(GRID)-6)) { level = 1u; }
  let size = cellSize(level);
  let fp = ((p + n * (.27 * size) - gridOrigin(level)) / size - vec3f(2.0,2.4,2.0)) * .25;
  if (any(fp < vec3f(-.5)) || any(fp > vec3f(PROBE_GRID)-.5)) { return vec3f(0); }
  let frac = fract(fp);
  let base = vec3i(floor(fp));
  let axis = vec3u(select(1u,0u,n.x >= 0.0), select(3u,2u,n.y >= 0.0), select(5u,4u,n.z >= 0.0));
  var sum = vec3f(0);
  var weights = .01;
  for (var i = 0u; i < 8u; i++) {
    let off = vec3i(i32(i&1u),i32((i>>1u)&1u),i32(i>>2u));
    let coord = clamp(base + off, vec3i(0), vec3i(PROBE_GRID)-1);
    let wp = gridOrigin(level) + (vec3f(coord)*4.0 + vec3f(2.0,2.4,2.0))*size;
    let diff = wp - p;
    let front = sat(dot(n, diff) / max(length(diff), .001) * 1.5 + .16);
    if (front <= .01) { continue; }
    let mid = voxelCoord(mix(p+n*size*.56, wp, .5), level);
    if (gridInside(mid) && grid[gridIndex(mid,level)] != 0u) { continue; }
    let w = mix(1.0-frac,frac,vec3f(off));
    let weight = w.x*w.y*w.z*front;
    let pr = probes[probeIndex(coord,level)];
    sum += (pr.lobes[axis.x].rgb*abs(n.x) + pr.lobes[axis.y].rgb*abs(n.y) + pr.lobes[axis.z].rgb*abs(n.z)) * weight;
    weights += weight;
  }
  return sum / weights;
}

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
