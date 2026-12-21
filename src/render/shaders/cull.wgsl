// GPU culling: frustum, distance, small size, era mask and (previous frame) hierarchical-Z occlusion for the camera;
// frustum and caster flag for each shadow cascade. One thread per instance, all views at once.
@group(1) @binding(0) var<storage, read_write> visible: array<u32>;
@group(1) @binding(1) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(2) var hiz: texture_2d<f32>;

@group(1) @binding(3) var<storage, read_write> scratch: array<u32>;
const ASSIGNMENTS = NUM_VIEWS*DRAW_BUCKETS;
const INDEX_MASK = (1u<<17u)-1u;
const REJECTED = 0xffffffffu;

@compute @workgroup_size(64)
fn reset(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < NUM_VIEWS * DRAW_BUCKETS) { atomicStore(&args[id.x * 5u + 1u], 0u); }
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
  for (var v=0u;v<NUM_VIEWS;v++) {
    if ((F.viewMask & (1u<<v))!=0u) { scratch[ASSIGNMENTS+v*TOTAL_INSTANCES+i]=REJECTED; }
  }
  let inst = instances[idx];
  let mask = inst.flags & FLAG_ERA_MASK;
  if (mask == 0u) { return; }
  var bucket = inst.mesh;
  var character = false;
  var maxS = max(inst.scale.x, max(inst.scale.y, inst.scale.z));
  if (bucket >= MESH_COUNT) {
    if (bucket < MESH_ASSET_BASE || bucket >= MESH_ASSET_BASE + ASSET_MESH_SLOTS) { return; }
    let asset = geometry.assets[bucket-MESH_ASSET_BASE];
    if (asset.flags.x == 0u) { return; }
    bucket = asset.lod.x;
    character = asset.flags.y != 0u;
    if (character) { maxS = 1.4; }
    let size = geometry.meshes[bucket].radius * 2.0 * maxS;
    let screen = size / max(distance(inst.pos,F.camPos) * 2.0 * F.tanHalfFov, .1);
    for (var level = 1u; level < asset.flags.x; level++) {
      if (screen < asset.screen[level]) { bucket = asset.lod[level]; }
    }
  }
  if (!eraVisible(mask, inst.pos)) { return; }
  let mi = geometry.meshes[bucket];
  let c = select(inst.pos + qrot(inst.rot, mi.center * inst.scale), inst.pos, character);
  let r = mi.radius * maxS;
  let isDyn = idx >= DYN_BASE;

  for (var v = 0u; v < NUM_VIEWS; v++) {
    if ((F.viewMask & (1u << v)) == 0u) { continue; }
    var ok = true;
    var drawing = bucket;
    if (v == 0u) {
      if ((inst.flags & FLAG_FIRST_PERSON_HIDDEN) != 0u) { continue; }
      let d = distance(F.camPos, c);
      if (d - r > F.cullDist) { ok = false; }
      // projected radius in pixels; emissive things stay visible a little longer
      let px = r / max(d, 0.1) * (F.renderSize.y * 0.5 / F.tanHalfFov);
      if (bucket==MESH_BEVEL_BOX && px<8.0) { drawing=MESH_BOX; }
      if (px < F.minPx * select(1.0, 0.4, inst.emissive > 0.5)) { ok = false; }
      for (var k = 0u; k < 6u && ok; k++) {
        let p = F.planes[k];
        if (dot(p.xyz, c) + p.w < -r) { ok = false; }
      }
      if (ok && !isDyn && r < 60.0 && occluded(c, r)) { ok = false; }
    } else {
      if ((inst.flags & FLAG_CAST_SHADOW) == 0u) { ok = false; }
      let cv = v - 1u;
      if (bucket==MESH_BEVEL_BOX && r < F.cascadeInfo[cv].x*13.0) { drawing=MESH_BOX; }
      if (ok && r < F.cascadeInfo[cv].x * select(1.0,2.0,cv>0u)) { ok = false; }
      for (var k = 0u; k < 6u && ok; k++) {
        let p = F.cascadePlanes[cv * 6u + k];
        if (dot(p.xyz, c) + p.w < -r) { ok = false; }
      }
    }
    if (ok) {
      let b = v * DRAW_BUCKETS + drawing;
      let n = atomicAdd(&args[b * 5u + 1u], 1u);
      scratch[ASSIGNMENTS+v*TOTAL_INSTANCES+i]=(drawing<<17u)|n;
    }
  }
}

@compute @workgroup_size(1)
fn prefixCounts(@builtin(global_invocation_id) gid: vec3u) {
  let view = gid.x;
  if ((F.viewMask & (1u<<view))==0u) { return; }
  var at = view*VIEW_VISIBLE;
  for (var m=0u;m<F.drawCount;m++) {
    let b=view*DRAW_BUCKETS+m;
    scratch[b]=at;
    at+=atomicLoad(&args[b*5u+1u]);
  }
}

@compute @workgroup_size(64)
fn scatterVisible(@builtin(global_invocation_id) gid: vec3u) {
  let i=gid.x;
  if (i>=F.staticCount+F.dynCount) { return; }
  let idx=select(DYN_BASE+(i-F.staticCount),i,i<F.staticCount);
  for (var v=0u;v<NUM_VIEWS;v++) {
    if ((F.viewMask & (1u<<v))==0u) { continue; }
    let assignment=scratch[ASSIGNMENTS+v*TOTAL_INSTANCES+i];
    if (assignment!=REJECTED) {
      let slot=v*DRAW_BUCKETS+(assignment>>17u);
      visible[scratch[slot]+(assignment&INDEX_MASK)]=idx;
    }
  }
}
