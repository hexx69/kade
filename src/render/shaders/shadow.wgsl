@fragment
fn fs_shadow(in: ShadowOut) {
  let footprint = max(length(dpdx(in.uv)),length(dpdy(in.uv)));
  let id=in.material;
  let kind=select(0u,packMaterials[min(id,MATERIAL_SLOTS-1u)].flags>>8u,id<MATERIAL_SLOTS);
  if(cutout(id,in.uv,footprint)<select(.50,.44,kind==4u)){discard;}
}
