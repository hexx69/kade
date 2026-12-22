@group(1) @binding(0) var<storage, read> grid: array<u32>;
@group(1) @binding(1) var<storage, read> previousProbes: array<Probe>;
@group(1) @binding(2) var<storage, read_write> nextProbes: array<Probe>;

fn daylightOn(q: vec3f, incomingDir: vec3f, coord: vec3i, level: u32) -> vec3f {
  if (F.daylight <= .03) { return vec3f(0); }
  let axis = abs(incomingDir);
  var n = vec3f(0,-sign(incomingDir.y),0);
  if (axis.x > max(axis.y,axis.z)) { n=vec3f(-sign(incomingDir.x),0,0); }
  else if (axis.z > axis.y) { n=vec3f(0,0,-sign(incomingDir.z)); }
  let step = cellSize(level);
  let look = eraMixAt(q);
  let key = lookv(0u,look);
  let sun = normalize(key.xyz);
  let low = .16 + .50 * max(n.y,0.0);
  var trans = max(0.0,dot(n,sun));
  if (trans>0.0) {
    var p = q + n*step*.92 + sun*step;
    for(var i=0u;i<14u;i++) {
      let test = voxelCoord(p,level);
      if (!gridInside(test)) { break; }
      if (any(test!=coord) && grid[gridIndex(test,level)]!=0u) { trans=0.0; break; }
      p += sun*step*.92;
    }
  }
  return (lookv(5u,look).rgb*low + lookv(1u,look).rgb*key.w*trans*.80*cloudSun(q,sun))*F.daylight;
}

fn incoming(p: vec3f, direction: vec3f, level: u32) -> vec4f {
  let size = cellSize(level);
  var p0 = p;
  for (var step = 0u; step < 18u; step++) {
    let coord = voxelCoord(p0, level);
    if (!gridInside(coord)) { break; }
    let v = grid[gridIndex(coord, level)];
    if (v != 0u) {
      let dist = length(p0 - p);
      let emission = f32((v >> 24u) & 127u) * .25;
      let color = unpack4x8unorm(v).rgb;
      let previous = clamp(vec3i((p0 - gridOrigin(level)) / (size*4.0)), vec3i(0), vec3i(PROBE_GRID)-1);
      let previousAxis = select(2u, 3u, direction.y > 0.0);
      let bounced = previousProbes[probeIndex(previous, level)].lobes[previousAxis].rgb;
      let look = eraMixAt(p0);
      let nonEmissive = color * (lookv(5u,look).rgb*.22 + daylightOn(p0,direction,coord,level) + bounced*.31);
      let energy = select(nonEmissive, color * emission * .42 * (1.0-F.daylight*.95), emission > 0.0);
      return vec4f(energy / (1.0 + .14 * dist * dist), dist);
    }
    p0 += direction * size * .74;
  }
  return vec4f(0,0,0,14.0*size);
}

@compute @workgroup_size(64)
fn probeTrace(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= PROBE_N * 2u) { return; }
  let level = id.x / PROBE_N;
  let index = id.x % PROBE_N;
  let coord = vec3f(f32(index % PROBE_GRID.x), f32(index / PROBE_GRID.x % PROBE_GRID.y), f32(index / (PROBE_GRID.x*PROBE_GRID.y)));
  let size = cellSize(level);
  // Probes sit between voxel centres, providing an escape route from thin rasterized floors.
  let p = gridOrigin(level) + (coord * 4.0 + vec3f(2.0, 2.4, 2.0)) * size;
  let cohort = (id.x % PROBE_COHORTS + PROBE_COHORTS - F.probeStart) % PROBE_COHORTS;
  if (F.voxelReset < .5 && cohort >= F.probeCount) {
    nextProbes[id.x] = previousProbes[id.x];
    return;
  }
  let hash = hash11(f32(id.x) * .31 + f32(F.probeSample & 65535u) * .17);
  for (var axis = 0u; axis < 6u; axis++) {
    let dir = axisDirection(axis);
    let orth = select(vec3f(0,1,0), vec3f(1,0,0), abs(dir.y) > .5);
    let tangent = cross(dir, orth);
    let a = hash * TAU;
    let ray = normalize(dir + .75 * (orth * cos(a) + tangent * sin(a)));
    let ray2 = normalize(dir - .85 * (orth * cos(a) + tangent * sin(a)));
    let value = (incoming(p,dir,level) + incoming(p,ray,level) + incoming(p,ray2,level)) / 3.0;
    let old = previousProbes[id.x].lobes[axis];
    nextProbes[id.x].lobes[axis] = mix(old, value, select(.28, 1.0, F.voxelReset > .5));
  }
}
