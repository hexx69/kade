# Assets

## Rule
Only assets we made, or whose licence allows commercial use and modification. Assets extracted from other games are not
allowed, **including converted, retextured or remodelled versions**: a modified copy is still a derivative of the original.

## Allowed licences: CC0, MIT, CC-BY (with attribution). See `docs/BLOCK.md` for the approved sources.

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
Source maps are registered individually. All Poly Haven material pages link to its CC0 licence.

| File | Source URL or project source | Author | Licence | Verified |
| --- | --- | --- | --- | --- |
| tools/assets/build.py | In-house converter sample generator | KADE | Original | 2026-12-22 |
| sources/polyhaven/asphalt_02/asphalt_02_diff_1k.jpg | https://polyhaven.com/a/asphalt_02 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/asphalt_02/asphalt_02_nor_gl_1k.jpg | https://polyhaven.com/a/asphalt_02 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/asphalt_02/asphalt_02_arm_1k.jpg | https://polyhaven.com/a/asphalt_02 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/pavement_04/pavement_04_diff_1k.jpg | https://polyhaven.com/a/pavement_04 | Jan Burghardt | CC0 | 2026-12-22 |
| sources/polyhaven/pavement_04/pavement_04_nor_gl_1k.jpg | https://polyhaven.com/a/pavement_04 | Jan Burghardt | CC0 | 2026-12-22 |
| sources/polyhaven/pavement_04/pavement_04_arm_1k.jpg | https://polyhaven.com/a/pavement_04 | Jan Burghardt | CC0 | 2026-12-22 |
| sources/polyhaven/brick_wall_04/brick_wall_04_diff_1k.jpg | https://polyhaven.com/a/brick_wall_04 | Dario Barresi, Dimitrios Savva, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/brick_wall_04/brick_wall_04_nor_gl_1k.jpg | https://polyhaven.com/a/brick_wall_04 | Dario Barresi, Dimitrios Savva, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/brick_wall_04/brick_wall_04_arm_1k.jpg | https://polyhaven.com/a/brick_wall_04 | Dario Barresi, Dimitrios Savva, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/concrete/concrete_diff_1k.jpg | https://polyhaven.com/a/concrete | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/concrete/concrete_nor_gl_1k.jpg | https://polyhaven.com/a/concrete | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/concrete/concrete_arm_1k.jpg | https://polyhaven.com/a/concrete | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/metal_plate/metal_plate_diff_1k.jpg | https://polyhaven.com/a/metal_plate | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/metal_plate/metal_plate_nor_gl_1k.jpg | https://polyhaven.com/a/metal_plate | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/metal_plate/metal_plate_arm_1k.jpg | https://polyhaven.com/a/metal_plate | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/rusty_painted_metal/rusty_painted_metal_diff_1k.jpg | https://polyhaven.com/a/rusty_painted_metal | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/rusty_painted_metal/rusty_painted_metal_nor_gl_1k.jpg | https://polyhaven.com/a/rusty_painted_metal | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/rusty_painted_metal/rusty_painted_metal_arm_1k.jpg | https://polyhaven.com/a/rusty_painted_metal | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/brown_leather/brown_leather_albedo_1k.jpg | https://polyhaven.com/a/brown_leather | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/brown_leather/brown_leather_nor_gl_1k.jpg | https://polyhaven.com/a/brown_leather | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/brown_leather/brown_leather_arm_1k.jpg | https://polyhaven.com/a/brown_leather | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/rubber_tiles/rubber_tiles_diff_1k.jpg | https://polyhaven.com/a/rubber_tiles | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/rubber_tiles/rubber_tiles_nor_gl_1k.jpg | https://polyhaven.com/a/rubber_tiles | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/rubber_tiles/rubber_tiles_arm_1k.jpg | https://polyhaven.com/a/rubber_tiles | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/denim_fabric/denim_fabric_diff_1k.jpg | https://polyhaven.com/a/denim_fabric | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/denim_fabric/denim_fabric_nor_gl_1k.jpg | https://polyhaven.com/a/denim_fabric | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/denim_fabric/denim_fabric_arm_1k.jpg | https://polyhaven.com/a/denim_fabric | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/worn_plaster_wall/worn_plaster_wall_diff_1k.jpg | https://polyhaven.com/a/worn_plaster_wall | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/worn_plaster_wall/worn_plaster_wall_nor_gl_1k.jpg | https://polyhaven.com/a/worn_plaster_wall | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/worn_plaster_wall/worn_plaster_wall_arm_1k.jpg | https://polyhaven.com/a/worn_plaster_wall | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/box_profile_metal_sheet/box_profile_metal_sheet_diff_1k.jpg | https://polyhaven.com/a/box_profile_metal_sheet | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/box_profile_metal_sheet/box_profile_metal_sheet_nor_gl_1k.jpg | https://polyhaven.com/a/box_profile_metal_sheet | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/box_profile_metal_sheet/box_profile_metal_sheet_arm_1k.jpg | https://polyhaven.com/a/box_profile_metal_sheet | Amal Kumar | CC0 | 2026-12-22 |
| tools/assets/props.py | In-house 2026 street props generator | KADE | Original | 2026-12-22 |
| tools/assets/characters.py | In-house garment, hair and rig generator | KADE | Original | 2026-12-22 |
| sources/makehuman/base.obj | https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj | Data Collection AB, Joel Palmius and Jonas Hauquier | CC0 | 2026-12-22 |
| tools/assets/cars.py | In-house 2026 automotive generator | KADE | Original | 2026-12-22 |
