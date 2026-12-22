@fragment
fn fs_shadow(in: ShadowOut) {
  let footprint = max(length(dpdx(in.uv)),length(dpdy(in.uv)));
  if(in.coverage!=1.0 && !visibleCoverage(in.coverage,hash12(floor(in.pos.xy)))){discard;}
  let id=in.material;
  if(F.transmission>.5 && paneMaterial(id)){discard;}
  let kind=select(0u,packMaterials[min(id,MATERIAL_SLOTS-1u)].flags>>8u,id<MATERIAL_SLOTS);
  if(cutout(id,in.uv,footprint,false)<select(.50,.44,kind==4u)){discard;}
}
