// Clustered light assignment: 16 x 9 x 24 view-space clusters, up to CL_MAXL lights each.
@group(1) @binding(0) var<storage, read_write> clusterCount: array<u32>;
@group(1) @binding(1) var<storage, read_write> clusterIdx: array<u32>;
@group(1) @binding(2) var<storage, read_write> lightsView: array<vec4f>;

@compute @workgroup_size(64)
fn prep(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= F.lightCount) { return; }
  let l = lights[i];
  var r = l.range;
  if ((F.daylight > .97 && F.portrait<.5) || !eraVisible(l.era, l.pos) || l.intensity <= 0.0 || r <= 0.0) { r = -1.0; }
  // beyond the cluster volume nothing can use it
  let v = F.view * vec4f(l.pos, 1.0);
  if (-v.z - r > CL_FAR) { r = -1.0; }
  lightsView[i] = vec4f(v.xyz, r);
}

@compute @workgroup_size(64)
fn assign(@builtin(global_invocation_id) id: vec3u) {
  let ci = id.x;
  if (ci >= CL_X * CL_Y * CL_Z) { return; }
  if (F.daylight > .97 && F.portrait<.5) { clusterCount[ci] = 0u; return; }
  let cx = ci % CL_X;
  let cy = (ci / CL_X) % CL_Y;
  let cz = ci / (CL_X * CL_Y);
  let zn = CL_NEAR * pow(CL_FAR / CL_NEAR, f32(cz) / f32(CL_Z));
  let zf = CL_NEAR * pow(CL_FAR / CL_NEAR, f32(cz + 1u) / f32(CL_Z));
  let x0 = f32(cx) / f32(CL_X) * 2.0 - 1.0;
  let x1 = f32(cx + 1u) / f32(CL_X) * 2.0 - 1.0;
  let y0 = 1.0 - f32(cy + 1u) / f32(CL_Y) * 2.0;
  let y1 = 1.0 - f32(cy) / f32(CL_Y) * 2.0;
  let tx = F.tanHalfFov * F.aspect;
  let ty = F.tanHalfFov;
  var lo = vec3f(1e9);
  var hi = vec3f(-1e9);
  for (var k = 0u; k < 8u; k++) {
    let z = select(zn, zf, (k & 1u) != 0u);
    let x = select(x0, x1, (k & 2u) != 0u);
    let y = select(y0, y1, (k & 4u) != 0u);
    let p = vec3f(x * z * tx, y * z * ty, -z);
    lo = min(lo, p); hi = max(hi, p);
  }
  var n = 0u;
  for (var i = 0u; i < F.lightCount && n < CL_MAXL; i++) {
    let lv = lightsView[i];
    if (lv.w < 0.0) { continue; }
    let q = max(max(lo - lv.xyz, lv.xyz - hi), vec3f(0.0));
    if (dot(q, q) <= lv.w * lv.w) {
      clusterIdx[ci * CL_MAXL + n] = i;
      n++;
    }
  }
  clusterCount[ci] = n;
}
