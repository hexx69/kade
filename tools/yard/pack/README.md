# Kade asset pack

The packer reads the current melt manifest and geometry, the catalog models still loaded separately, models and textures for the houses, the exact motion library, the city and shed surface sets, and the relief sheets. The five melt arrays use `melt/<group>.ktx2` with the same layer indices as the WebP stacks. The other paths mirror `public/yard` with `.gltf` changed to `.glb` and eligible loose pictures changed to `.ktx2`. The `-h.png` and `-s.png` sheets retain their dimensions and every decoded channel value.

UASTC with Zstandard lets Three.js choose ASTC 4×4 or BC7 for all five arrays. Color arrays have an sRGB transfer function and the normal array is linear. Each layer gets its own full mip chain. Cutout mips use the material threshold when matching base-level alpha coverage. Geometry uses Meshopt with signed normalized 16-bit normals and tangents wherever the source values fit. Positions, UVs, colors, joint indices, weights and animation accessors retain their source precision. TEXCOORD_1 therefore retains the exact material-layer and kind values.

## Rebuild and verify

Install [KTX-Software 4.4.2](https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2) under `~/kade-build/pack/ktx`. Its Linux Debian package can be unpacked with `dpkg-deb -x` without system installation. The server uses its Python 3 and Pillow packages. Use Node 22 or later and install the project's existing `@gltf-transform/core`, `@gltf-transform/extensions`, `meshoptimizer` and `three` packages in that directory.

Copy this directory to `~/kade-build/pack/tools/yard/pack` and copy `catalog.ts`, `city.ts`, `shed.ts` and `surfaces.ts` to `~/kade-build/pack/src/world`. Mirror the source assets into `~/kade-build/pack/yard`, including external buffers and images for any catalog glTFs. Run from `~/kade-build/pack`.

```sh
bash tools/yard/pack/server.sh pack
bash tools/yard/pack/server.sh verify
```

The output is `melt-packed/`. Sync that tree to `public/yard-packed/` in the shared checkout. The pack report records downloaded file bytes and estimates texture allocation using RGBA8 before packing and 16-byte GPU blocks after packing. The estimate includes every mip and all layers. Relief data sheets count as single-level RGBA8. `node tools/yard/pack/pack.mjs --estimate` reads dimensions and reports the same allocation estimate without encoding. The verification script decodes geometry with the same Meshopt decoder shipped by Three.js and checks the KTX2 headers, the geometry attributes, animation data and skin bindings.

## Wire into the world

- Initialize the renderer and call `const { gl, loadStack, loadTexture } = await makeLoaders(renderer, manager)` once. Pass `gl` to the existing model loaders and use `/yard-packed/` as the asset base. Change model requests ending in `.gltf` to `.glb`. Shed props covered by the melt manifest use `melt/models/<name>/<name>.glb` and the shared prop material.
- Forward `Melt.stack(group, normals)` to `loadStack(normals ? group + "-n" : group)`. The normal variant is `people-n`. Keep the existing melt geometry paths and material nodes. The loader caches array promises so each stack is downloaded and transcoded once.
- Preload the loose compressed textures before constructing the materials that use synchronous texture lookups. Pass their packed URLs to `loadTexture` with the existing `srgb`, `repeat`, and `anisotropy` values. A two-number `repeat` tuple sets repetition in metres-based materials. The encoder bakes the vertical flip used by `tex/` and keeps the original orientation for house and relief textures.
- Keep `-h.png` and `-s.png` on the ordinary texture loader with the existing nearest filters, `flipY: false` and mip generation disabled.

## RTX comparison

Build the page locally with `PAGE=tools/yard/pack/compare.html pnpm exec vite build --config vite.yard.config.ts --outDir tools/yard/pack/.cache/compare --emptyOutDir`. Sync that output to the server's `compare-root/` and link `compare-root/yard` and `compare-root/yard-packed` to `../yard` and `../melt-packed`. Send `scripts/shot.mjs` and `scripts/play.mjs` to the server pack directory. Run `bash tools/yard/pack/server.sh compare`. The server script binds port 5391 and uses the RTX Vulkan settings from the project. It encodes and runs Chrome with a three-core affinity and a 4 GB memory cap. The five screenshots and logs go to `reports/`.

The panels use the same camera and lighting on both sides. The figure reports asset readiness time. The JSON in the log records readiness including the first render submission and individual Basis callback wall times. A callback wall time can include worker startup and queue time.
