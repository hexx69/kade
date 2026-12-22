# City texture delivery

`pnpm ship` writes a staged city tree, checks the download and ASTC 4×4 budgets, then publishes it as `public/city/`. The limits are 170 MB on disk and 450 MB of texture allocation. The allocation includes all mip levels and array layers, using a conservative 16 bytes per block for both UASTC and ETC1S. People, cars, trees and the close-up brick color map use UASTC. Props and most loose color maps use ETC1S to meet the download budget. All normal maps use UASTC. The relief lookup PNGs count as single-level RGBA8 and retain their exact values.

## Source preparation

Use the [KTX-Software 4.4.2 macOS arm64 release](https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2). Expand the package with `pkgutil --expand-full` and merge the payloads' `usr/local` trees into `/tmp/ktx/usr/local`. No installer is required. The packer also accepts `TOKTX` pointing to an unpacked encoder and uses Python with Pillow. A Pillow installation under `/tmp/ktx/python` is picked up automatically.

- `tools/assets/people/fetch.py` and `convert.mjs` rebuild the licensed avatars. Color sources keep up to 1024 pixels and normals keep up to 512. The existing motion library is reused.
- `tools/assets/melt.mjs` preserves the original per-layer images in `raw/melt/layers/`. Array assembly does the final resize. The packed profile keeps people color and trees at 1024, cars at 640, and props at 512 and people normals at 384. The consistent layer indexing preserves TEXCOORD_1 exactly.
- `tools/assets/pack/upgrade-surfaces.py` retrieves 2K color and normal maps for the existing Poly Haven house and furniture surfaces. The close-up asphalt and brick use 2K color and 1536-pixel normals. Pavement color is capped at 1536, most other surfaces at 1024, and combined maps at 1024 or 512.

Use `nice -n 19 pnpm ship` on this Mac. The encoder runs with four threads. The temporary encoding cache lives under the system temporary directory and can be moved using `KADE_PACK_CACHE`. The builder can also read an alternate melt tree via `KADE_MELT_INPUT`.

## Comparison

Compile `tools/assets/pack/compare.html` as a separate Vite entry. Host it beside the new build, with the previous build available at `/baseline/`. It renders paired close-ups of a face, car door, brick at 1 m, and asphalt from 1.6 m. Use SwiftShader when testing on this Mac.
