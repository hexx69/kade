// Depth + normal/roughness + velocity. Roughness comes from the same wetness function as the main pass so that
// screen-space reflections are driven by what the viewer will actually see (puddles mirror, dry asphalt does not).
struct PO { @location(0) nr: vec4f, @location(1) vel: vec2f }

@fragment
fn fs_prepass(in: VOut,@builtin(front_facing) front: bool) -> PO {
  let dpx = dpdx(in.wpos);
  let dpy = dpdy(in.wpos);
  let fp = max(length(dpx), length(dpy));
  let uvFootprint=max(length(dpdx(in.assetUV)),length(dpdy(in.assetUV)));
  if(!lodVisible(in)){discard;}
  let inst = instances[in.inst];
  let mat = min(inst.material, MATERIAL_COUNT - 1u);
  let em = eraMixAt(in.wpos);
  let n=unitOr(select(-in.nrm,in.nrm,front),vec3f(0,1,0));
  if (mat == MATERIAL_HOLOGRAM) {
    let h = matHologram(makeSIn(in, fp, inst, em), Surf());
    if (h.alpha < 0.5) { discard; }
  }
  var rough = materials[mat].a.x;
  if (mat == MATERIAL_FACADE_FUTURE) { rough = 0.28; }
  if (mat == MATERIAL_FACADE_OLD) { rough = 0.7; }
  if (mat == MATERIAL_CAR_PAINT) { rough = select(0.3, select(0.4, 0.03, in.part == 1u), in.part < 2u); }
  let ns = snapNormal(inst, n);
  let wf = wetness(mat, in.wpos, ns, fp, inst);
  rough = mix(rough, rough * 0.42, wf.y);
  rough = mix(rough, 0.025, wf.x);
  if(mat==MATERIAL_ASPHALT) { rough=asphaltRoughness(max(.82,materials[mat].a.x),wf); }
  let id = select(inst.material,in.assetMaterial-1u,in.assetMaterial>0u);
  if(F.transmission>.5 && paneMaterial(id)){discard;}
  if (textureReady(id)) {
    let alpha=cutout(id,in.assetUV,uvFootprint,true);
    let hair=(packMaterials[id].flags>>8u)==4u;
    if(hair) { if(!hairCoverage(alpha,in.pos.xy,uvFootprint,in.skinZone.w)){discard;} }
    else if(alpha<.50){discard;}
    rough=samplePackRoughness(id,in,makeSIn(in,fp,inst,em),uvFootprint,wf);
  }
  var o: PO;
  o.nr=vec4f(n,select(1.0,clamp(rough,.025,1.0),finite1(rough)));
  var v = vec2f(0.0);
  if (in.prev.w > 0.01 && in.cur.w > 0.01) {
    v = (in.cur.xy / in.cur.w - in.prev.xy / in.prev.w) * vec2f(0.5, -0.5);
  }
  o.vel=select(vec2f(0),v,finite2(v));
  return o;
}
