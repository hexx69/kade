# Hero renderer proposal

## Asset formats

- Keep the packed vertex, skin-weight and index streams for the hero body. Limit LOD0 to 80,000 triangles including eyes, lashes, teeth and hair.
- Add an optional versioned hero descriptor to the pack manifest after contract review. It names the hero mesh, material ranges, 4K texture chunks and morph stream.
- Store 4K skin as a BC7 sRGB base-color texture and linear BC7 normal, roughness and mask texture. Preserve the existing channel convention.
- Store the 4K mip levels in content-addressed row bands under the pack size limit. Upload a complete coarse chain first and replace it when the high mips are ready.
- Keep one resident high-detail hero. The ordinary character packs remain drawable during load and on devices without compressed-texture support.

## Close-up material ranges

- Give skin, eyes, lashes, teeth and scalp separate material ranges in the hero descriptor.
- Use the current skin transport with bounded direct subsurface and face metering. Make pores affect normal and roughness over their measured scale.
- Shade the iris and sclera under a thin reflective cornea. Use actual eye-socket occlusion and the face's incident light.
- Keep lash alpha coverage independent of color and make the teeth receive the same local mouth shadow as the gums.
- Keep lip, eye and teeth occlusion in the asset channels. Inspect native 1080p face, eye and mouth crops in late daylight and in shade.

## Face shapes

- Supply 52 named weights in a fixed manifest order. The renderer accepts the current and previous 52-element weight arrays.
- Store per-vertex spans as u32 first entry and u16 count. Each 12-byte entry contains i16×3 position, i8×3 normal, u8 shape index and two pad bytes. The descriptor supplies per-shape displacement scales.
- Resolve morphs in a GPU compute pass before skinning. Keep the actual previous deformed positions for motion vectors.
- Use the existing per-person skeleton and joint attachments. The simulation can add facial inputs through a lead-approved contract revision.
- Verify each shape independently and combined, including blinking, closed lips, exposed teeth and camera cuts.

## Hair layers

- Author up to five layers of strand cards with per-vertex tangent and painted sway. Keep the matte, hair-colored scalp as the depth anchor.
- Store independent card alpha and coverage-preserving mips. Leave one stable seed per layer in the hero descriptor.
- Use stochastic coverage with the same seed and threshold in depth and shading. The nearest surviving layer wins in depth, and temporal accumulation resolves partial coverage.
- Use the existing two shifted strand lobes with a low sheen, edge transmission and motion from the nearest-person solver.
- Compare reference and engine from the front, profile and rear, including a quick turn and a high-contrast rim in sunlight.

## Performance and verification

- Budget 1.5 ms for one hero at 1.5 m. Start with 0.20 ms for morph and skin updates, 0.70 ms for opaque materials, 0.45 ms for cards and 0.15 ms for scheduling overhead.
- Measure the whole-frame difference against the same scene with the ordinary character, after a five-minute warm-up on the M4.
- Compare native crops with matched reference lighting and exposure, then check motion and coverage at 55% reconstruction on the actual street.
- Report triangles, active morphs, texture residency, hair layers, missed frames and any shot that fails visual parity.
- Start implementation after the descriptor, texture layout and weight ordering are agreed with the asset and simulation owners.
