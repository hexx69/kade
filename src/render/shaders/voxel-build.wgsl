@group(1) @binding(0) var<storage, read_write> grid: array<atomic<u32>>;
@group(1) @binding(1) var<storage, read> chunkState: array<f32>;

@compute @workgroup_size(64)
fn voxelize(@builtin(global_invocation_id) id: vec3u) {
  let idx = id.x;
  if (idx >= F.staticCount) { return; }
  if (F.chunkFades!=0u && chunkState[CHUNK_FADE_AT+idx]<0.0) { return; }
  let it = instances[idx];
  if (!eraVisible(it.flags & FLAG_ERA_MASK, it.pos)) { return; }
  let material = min(it.material, MATERIAL_COUNT - 1u);
  if (material == MATERIAL_HOLOGRAM) { return; }
  let tint = unpack4x8unorm(it.tint).rgb;
  let rgb = materials[material].b.rgb * mix(vec3f(1), tint, .68);
  let radiance = clamp(it.emissive, 0.0, 30.0);
  let color = select(rgb, tint, radiance > 0.0);
  let v = (pack4x8unorm(vec4f(color,0)) & 0xffffffu) | 0x80000000u | (u32(round(radiance * 4.0)) << 24u);
  var pos=it.pos;
  var halfSize=abs(it.scale)*.5;
  if(it.mesh>=MESH_ASSET_BASE && it.mesh<MESH_ASSET_BASE+ASSET_MESH_SLOTS) {
    let info=geometry.assets[it.mesh-MESH_ASSET_BASE];
    if(info.flags.x==0u || info.flags.z!=0u){return;}
    let bounds=geometry.meshes[info.lod.x];
    pos+=qrot(it.rot,bounds.center*it.scale);
    halfSize=bounds.halfExtent*abs(it.scale);
  }
  let extent = abs(qrot(it.rot, vec3f(halfSize.x,0,0))) +
    abs(qrot(it.rot, vec3f(0,halfSize.y,0))) + abs(qrot(it.rot, vec3f(0,0,halfSize.z)));
  for (var level = 0u; level < 2u; level++) {
    let step = cellSize(level);
    let lo = max(voxelCoord(pos - extent, level), vec3i(0));
    let hi = min(voxelCoord(pos + extent, level), vec3i(GRID)-1);
    for (var z=lo.z; z<=hi.z; z++) {
      for (var y=lo.y; y<=hi.y; y++) {
        for (var x=lo.x; x<=hi.x; x++) {
          let p = vec3i(x,y,z);
          let center = gridOrigin(level) + (vec3f(p)+.5) * step;
          let local = abs(qrot(qinv(it.rot), center - pos));
          if (all(local <= halfSize + step * .51)) { atomicMax(&grid[gridIndex(p, level)], v); }
        }
      }
    }
  }
}
