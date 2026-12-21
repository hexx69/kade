@fragment
fn fs_shadow(in: ShadowOut) {
  let footprint = max(length(dpdx(in.uv)),length(dpdy(in.uv)));
  if (cutout(in.material,in.uv,footprint)<.5) { discard; }
}
