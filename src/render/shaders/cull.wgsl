// GPU culling: frustum, distance, small size, era mask and (previous frame) hierarchical-Z occlusion for the camera;
// frustum and caster flag for each shadow cascade. One thread per instance, all views at once.
@group(1) @binding(0) var<storage, read_write> visible: array<u32>;
@group(1) @binding(1) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(2) var hiz: texture_2d<f32>;

@compute @workgroup_size(64)
fn reset(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < NUM_VIEWS * MESH_COUNT) { atomicStore(&args[id.x * 5u + 1u], 0u); }
}

fn occluded(c: vec3f, r: f32) -> bool {
  if (F.hizValid < 0.5) { return false; }
  let cp = F.prevViewProjU * vec4f(c, 1.0);
  let w = cp.w;
  if (w <= r + F.near * 2.0) { return false; }
  let ndc = cp.xy / w;
  let ry = r / (w * F.tanHalfFov) * 1.15;
  let rx = ry / F.aspect;
  let uvMin = vec2f(0.5 + (ndc.x - rx) * 0.5, 0.5 - (ndc.y + ry) * 0.5);
  let uvMax = vec2f(0.5 + (ndc.x + rx) * 0.5, 0.5 - (ndc.y - ry) * 0.5);
  if (uvMax.x < 0.0 || uvMax.y < 0.0 || uvMin.x > 1.0 || uvMin.y > 1.0) { return false; }
  let lo = clamp(uvMin, vec2f(0.0), vec2f(0.999)) * F.renderSize;
  let hi = clamp(uvMax, vec2f(0.0), vec2f(0.999)) * F.renderSize;
  let sz = max(hi.x - lo.x, hi.y - lo.y);
  let mip = min(u32(max(ceil(log2(max(sz, 1.0))), 0.0)), F.hizMips - 1u);
  let dims = vec2i(textureDimensions(hiz, mip));
  let a = clamp(vec2i(lo) >> vec2u(mip), vec2i(0), dims - 1);
  let b = clamp(vec2i(hi) >> vec2u(mip), vec2i(0), dims - 1);
  let m = min(min(textureLoad(hiz, vec2i(a.x, a.y), mip).x, textureLoad(hiz, vec2i(b.x, a.y), mip).x),
              min(textureLoad(hiz, vec2i(a.x, b.y), mip).x, textureLoad(hiz, vec2i(b.x, b.y), mip).x));
  let nearest = F.near / max(w - r, F.near);
  return nearest * 1.03 < m;
}

@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let total = F.staticCount + F.dynCount;
  if (i >= total) { return; }
  let idx = select(DYN_BASE + (i - F.staticCount), i, i < F.staticCount);
  let inst = instances[idx];
  let mask = inst.flags & FLAG_ERA_MASK;
  if (mask == 0u || inst.mesh >= MESH_COUNT) { return; }
  if (!eraVisible(mask, inst.pos)) { return; }
  let mi = meshInfos[inst.mesh];
  let maxS = max(inst.scale.x, max(inst.scale.y, inst.scale.z));
  let c = inst.pos + qrot(inst.rot, mi.center * inst.scale);
  let r = mi.radius * maxS;
  let isDyn = idx >= DYN_BASE;

  for (var v = 0u; v < NUM_VIEWS; v++) {
    if ((F.viewMask & (1u << v)) == 0u) { continue; }
    var ok = true;
    if (v == 0u) {
      let d = distance(F.camPos, c);
      if (d - r > F.cullDist) { ok = false; }
      // projected radius in pixels; emissive things stay visible a little longer
      let px = r / max(d, 0.1) * (F.renderSize.y * 0.5 / F.tanHalfFov);
      if (px < F.minPx * select(1.0, 0.4, inst.emissive > 0.5)) { ok = false; }
      for (var k = 0u; k < 6u && ok; k++) {
        let p = F.planes[k];
        if (dot(p.xyz, c) + p.w < -r) { ok = false; }
      }
      if (ok && !isDyn && r < 60.0 && occluded(c, r)) { ok = false; }
    } else {
      if ((inst.flags & FLAG_CAST_SHADOW) == 0u) { ok = false; }
      let cv = v - 1u;
      if (ok && r < F.cascadeInfo[cv].x * 1.5) { ok = false; }
      for (var k = 0u; k < 6u && ok; k++) {
        let p = F.cascadePlanes[cv * 6u + k];
        if (dot(p.xyz, c) + p.w < -r) { ok = false; }
      }
    }
    if (ok) {
      let b = v * MESH_COUNT + inst.mesh;
      let n = atomicAdd(&args[b * 5u + 1u], 1u);
      visible[b * TOTAL_INSTANCES + n] = idx;
    }
  }
}
