// Occupancy is rebuilt when the snapped grid origin, streamed geometry or era changes.
// The high bit marks geometry, the next seven encode emission, and RGB is stored in linear space.
const GRID = vec3u(64, 20, 64);
const GRID_N = 81920u;
const PROBE_GRID = vec3u(16, 5, 16);
const PROBE_N = 1280u;
struct Probe { lobes: array<vec4f, 6> }

fn gridOrigin(level: u32) -> vec3f { return F.voxelOrigin[level].xyz; }
fn cellSize(level: u32) -> f32 { return F.voxelOrigin[level].w; }

fn voxelCoord(p: vec3f, level: u32) -> vec3i {
  return vec3i(floor((p - gridOrigin(level)) / cellSize(level)));
}
fn gridInside(p: vec3i) -> bool { return all(p >= vec3i(0)) && all(p < vec3i(GRID)); }
fn gridIndex(p: vec3i, level: u32) -> u32 {
  return level * GRID_N + (u32(p.z) * GRID.y + u32(p.y)) * GRID.x + u32(p.x);
}
fn probeIndex(p: vec3i, level: u32) -> u32 {
  return level * PROBE_N + (u32(p.z) * PROBE_GRID.y + u32(p.y)) * PROBE_GRID.x + u32(p.x);
}
fn axisDirection(axis: u32) -> vec3f {
  let s = select(-1.0, 1.0, (axis & 1u) == 0u);
  return vec3f(select(0.0,s,axis < 2u), select(0.0,s,axis >= 2u && axis < 4u), select(0.0,s,axis >= 4u));
}
