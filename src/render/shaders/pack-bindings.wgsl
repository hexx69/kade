@group(3) @binding(0) var smallA: texture_2d_array<f32>;
@group(3) @binding(1) var smallB: texture_2d_array<f32>;
@group(3) @binding(2) var largeA: texture_2d_array<f32>;
@group(3) @binding(3) var largeB: texture_2d_array<f32>;
struct PackedMaterial { flags: u32, layer: f32, side: f32, metres: f32, world: f32, tintable: f32, roughness: f32, emission: f32 }
@group(3) @binding(4) var<storage, read> packMaterials: array<PackedMaterial>;

@group(3) @binding(5) var<storage, read> shelter: array<f32>;

fn hairCoverage(alpha: f32, pos: vec2f, footprint: f32) -> bool {
  if(F.portrait>.5) { return alpha >= .43; }
  // The texture contains coverage, not an opaque surface with a translucent tint.
  // A stable screen-space sequence integrates the partially covered edge in TAA.
  let threshold=mix(.22,.80,ign(pos,F.frame));
  return alpha >= threshold - min(footprint*.65,.045);
}

fn cutout(material: u32, uv: vec2f, footprint: f32) -> f32 {
  if (material >= MATERIAL_SLOTS) { return 1.0; }
  let m = packMaterials[material];
  let kind = m.flags >> 8u;
  if ((kind!=1u && kind!=4u) || (m.flags & 1u)==0u) { return 1.0; }
  let lod=max(0.0,log2(max(1.0,footprint*m.side))-select(0.0,.65,kind==4u));
  if (m.side<1500.0) { return textureSampleLevel(smallA,smpRepeat,uv,i32(m.layer),lod).a; }
  return textureSampleLevel(largeA,smpRepeat,uv,i32(m.layer),lod).a;
}
