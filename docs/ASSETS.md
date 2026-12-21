# Assets

## Rule
Only assets we made, or whose licence allows commercial use and modification. Assets extracted from other games are not
allowed, **including converted, retextured or remodelled versions**: a modified copy is still a derivative of the original.

## Where volume comes from
Nobody hand-models a city. In order of preference:
1. **Generated:** buildings, streets, signs and dressing from our own generator (`src/stream/gen`). Unlimited variety.
2. **Free scanned and modelled libraries (CC0):** Poly Haven and ambientCG for materials and props; Quaternius and Kenney
   for base models.
3. **Animation:** Mixamo clips (usable inside a game; do not redistribute the raw files), then our own capture.
4. **Bought packs** for hero cars and characters, licence checked per item.
5. **Made for us:** main characters, the diner, story props. These carry the game's identity.

## Converter (after the foundation renderer lands)
Input: glTF/GLB, and FBX through Blender. Runs on the server, originals stay there; the Mac never stores them.
1. Validate: scale, axes, licence entry present (the converter refuses files with no entry below).
2. Restyle to our art direction: shared material library, palette, wear, decals; one source model becomes a 2026 and a
   2226 variant.
3. Optimise: mesh simplification into 3-4 detail levels, quantised vertices, texture atlases, compressed textures
   (BC7 for desktop, ASTC for phones), automatic collision shapes.
4. Pack into immutable, content-hashed files of about 4 MB, uploaded to object storage and streamed by the engine.

It needs from the engine: mesh ids from `MESH_ASSET_BASE`, textured materials, skinned meshes. All are contract version 2.

## Register
Every third-party entry needs: file, source URL, author, licence, date. None yet.

| File | Source URL or project source | Author | Licence | Verified |
| --- | --- | --- | --- | --- |
| tools/assets/build.py | In-house converter sample generator | KADE | Original | 2026-12-22 |
