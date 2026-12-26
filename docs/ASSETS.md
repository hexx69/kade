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
Source files are licensed per item. Poly Haven asset pages link to the CC0 license.

The 2K house and street-furniture texture editions use the existing CC0 Poly Haven sources: [asphalt_02](https://polyhaven.com/a/asphalt_02), [red_brick_03](https://polyhaven.com/a/red_brick_03), [plastered_wall_04](https://polyhaven.com/a/plastered_wall_04), and [rusty_painted_metal](https://polyhaven.com/a/rusty_painted_metal). Cream brick and weathered steel are KADE color treatments of those source images.

The street shaders reuse the shipped 2K asphalt colour scan, its normal map, and the existing concrete pavement and worn concrete scans. Lane paint, dampness, wear and slab variation are generated in the shaders.

| File | Source URL or project source | Author | Licence | Verified |
| --- | --- | --- | --- | --- |
| public/harbor/district.json | [NYC Open Data geometry, extraction and modifications](../public/harbor/PROVENANCE.md) | NYC Office of Technology and Innovation, KADE | NYC Open Data public-use terms | 2026-12-23 |
| Water Street brick, bridges, fixtures and skyline | [KADE procedural geometry](../src/world/harbor-geometry.ts) | KADE | Original | 2026-12-23 |
| public/audio/city.{webm,m4a} | https://freesound.org/people/Colonnades/sounds/805343/ | Colonnades | CC0 | 2026-12-22 |
| public/audio/rain.{webm,m4a} | https://freesound.org/people/RyanKingArt/sounds/607228/ | RyanKingArt | CC0 | 2026-12-22 |
| public/audio/rain-roof.{webm,m4a} | https://freesound.org/people/Simon%20Spiers/sounds/577507/ | Simon Spiers | CC0 | 2026-12-22 |
| public/audio/pass.{webm,m4a} | https://freesound.org/people/Breviceps/sounds/452756/ | Breviceps | CC0 | 2026-12-22 |
| public/audio/step-0 through step-3.{webm,m4a} | https://freesound.org/people/BlondPanda/sounds/778501/ | BlondPanda | CC0 | 2026-12-22 |
| public/audio/step-grass.{webm,m4a} | https://freesound.org/people/Fission9/sounds/521587/ | Fission9 | CC0 | 2026-12-22 |
| public/audio/step-metal.{webm,m4a} | https://freesound.org/people/alec_mackay/sounds/463666/ | alec_mackay | CC0 | 2026-12-22 |
| public/audio/cloth.{webm,m4a} | https://freesound.org/people/Nox_Sound/sounds/495390/ | Nox_Sound | CC0 | 2026-12-22 |
| public/audio/shot.{webm,m4a} | https://freesound.org/people/snapssound/sounds/536630/ | snapssound | CC0 | 2026-12-22 |
| public/audio/score-*, title.*, ending.* | In-house score and instrument synthesis | KADE | Original | 2026-12-22 |
| public/audio/voice-*.bin | In-house dialogue, offline [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) using [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx) | KADE dialogue, hexgrad model, thewh1teagle ONNX tooling | Original dialogue, Apache-2.0 model, MIT tooling | 2026-12-22 |
| Harbor shoreline and player footsteps | [Filtered wash and synthesized footfalls](../src/world/harbor-audio.ts) | KADE | Original synthesis using Web Audio | 2026-12-24 |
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
| sources/rocketbox/Male_Adult_04/Export/Male_Adult_04.fbx | https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Avatars/Adults/Male_Adult_04 | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_07/Export/Female_Adult_07.fbx | https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Avatars/Adults/Female_Adult_07 | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_04/Textures/m006_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Male_Adult_04/Textures/m006_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_04/Textures/m006_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Male_Adult_04/Textures/m006_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_04/Textures/m006_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Male_Adult_04/Textures/m006_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_04/Textures/m006_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Male_Adult_04/Textures/m006_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_04/Textures/m006_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Male_Adult_04/Textures/m006_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_07/Textures/f007_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Female_Adult_07/Textures/f007_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_07/Textures/f007_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Female_Adult_07/Textures/f007_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_07/Textures/f007_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Female_Adult_07/Textures/f007_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_07/Textures/f007_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Female_Adult_07/Textures/f007_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_07/Textures/f007_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Adults/Female_Adult_07/Textures/f007_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Dog_GermanShepard_01/Export/Dog_GermanShepard_01.fbx | https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Animals/Dog_GermanShepard_01 | Microsoft | MIT | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/modular_urban_apartments_facade_1k.gltf | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_factory_facade/modular_factory_facade_1k.gltf | https://polyhaven.com/a/modular_factory_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/modular_fire_escape_1k.gltf | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_metal_gutter/modular_metal_gutter_1k.gltf | https://polyhaven.com/a/modular_metal_gutter | Maxim Domnin | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/modular_pipes_1k.gltf | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes_plastic_01/modular_pipes_plastic_01_1k.gltf | https://polyhaven.com/a/modular_pipes_plastic_01 | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_industrial_pipes_01/modular_industrial_pipes_01_1k.gltf | https://polyhaven.com/a/modular_industrial_pipes_01 | Jorge Camacho | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_door/rollershutter_door_1k.gltf | https://polyhaven.com/a/rollershutter_door | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_window_01/rollershutter_window_01_1k.gltf | https://polyhaven.com/a/rollershutter_window_01 | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_window_02/rollershutter_window_02_1k.gltf | https://polyhaven.com/a/rollershutter_window_02 | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_window_03/rollershutter_window_03_1k.gltf | https://polyhaven.com/a/rollershutter_window_03 | MP | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/exterior_aircon_unit_1k.gltf | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/security_camera_01/security_camera_01_1k.gltf | https://polyhaven.com/a/security_camera_01 | Alexander Otterbeck, Yann Kervran | CC0 | 2026-12-22 |
| sources/polyhaven/security_camera_02/security_camera_02_1k.gltf | https://polyhaven.com/a/security_camera_02 | Garrison Gager, Yann Kervran | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/modular_electricity_poles_1k.gltf | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/modular_electric_cables_1k.gltf | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/street_lamp_01/street_lamp_01_1k.gltf | https://polyhaven.com/a/street_lamp_01 | Josh Dean | CC0 | 2026-12-22 |
| sources/polyhaven/street_lamp_02/street_lamp_02_1k.gltf | https://polyhaven.com/a/street_lamp_02 | Josh Dean | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_01/utility_box_01_1k.gltf | https://polyhaven.com/a/utility_box_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_02/utility_box_02_1k.gltf | https://polyhaven.com/a/utility_box_02 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/fire_hydrant_1k.gltf | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier/concrete_road_barrier_1k.gltf | https://polyhaven.com/a/concrete_road_barrier | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier_02/concrete_road_barrier_02_1k.gltf | https://polyhaven.com/a/concrete_road_barrier_02 | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/water_manhole_cover/water_manhole_cover_1k.gltf | https://polyhaven.com/a/water_manhole_cover | Raunox | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/modular_chainlink_fence_1k.gltf | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/modular_street_seating_1k.gltf | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/metal_trash_can_1k.gltf | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/old_tyre/old_tyre_1k.gltf | https://polyhaven.com/a/old_tyre | MP | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/boombox_1k.gltf | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/sofa_02/sofa_02_1k.gltf | https://polyhaven.com/a/sofa_02 | Kirill Sannikov | CC0 | 2026-12-22 |
| sources/polyhaven/sofa_03/sofa_03_1k.gltf | https://polyhaven.com/a/sofa_03 | Fran Calvente | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_monobloc_chair_01/plastic_monobloc_chair_01_1k.gltf | https://polyhaven.com/a/plastic_monobloc_chair_01 | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/dining_chair_02/dining_chair_02_1k.gltf | https://polyhaven.com/a/dining_chair_02 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/painted_wooden_chair_01/painted_wooden_chair_01_1k.gltf | https://polyhaven.com/a/painted_wooden_chair_01 | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/industrial_pastic_container/industrial_pastic_container_1k.gltf | https://polyhaven.com/a/industrial_pastic_container | Galo Benivegna | CC0 | 2026-12-22 |
| sources/polyhaven/trashbag/trashbag_1k.gltf | https://polyhaven.com/a/trashbag | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/island_tree_01/island_tree_01_1k.gltf | https://polyhaven.com/a/island_tree_01 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/island_tree_02/island_tree_02_1k.gltf | https://polyhaven.com/a/island_tree_02 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/island_tree_03/island_tree_03_1k.gltf | https://polyhaven.com/a/island_tree_03 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/jacaranda_tree/jacaranda_tree_1k.gltf | https://polyhaven.com/a/jacaranda_tree | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/tree_small_02_1k.gltf | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_01/potted_plant_01_1k.gltf | https://polyhaven.com/a/potted_plant_01 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/potted_plant_02_1k.gltf | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/weed_plant_02/weed_plant_02_1k.gltf | https://polyhaven.com/a/weed_plant_02 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/covered_car/covered_car_1k.gltf | https://polyhaven.com/a/covered_car | MP | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/modular_urban_apartments_facade_2k.gltf | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_trim_01_arm_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_trim_02_diff_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_plaster_diff_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_trim_02_nor_gl_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_trim_01_diff_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_plaster_nor_gl_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_plaster_arm_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_trim_02_arm_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_objects_diff_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_trim_01_nor_gl_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_objects_nor_gl_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_objects_arm_2k.jpg | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_urban_apartments_facade/modular_urban_apartments_facade.bin | https://polyhaven.com/a/modular_urban_apartments_facade | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/textures/modular_fire_escape_01_arm_1k.jpg | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/textures/modular_fire_escape_02_nor_gl_1k.jpg | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/textures/modular_fire_escape_02_arm_1k.jpg | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/modular_fire_escape.bin | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/textures/modular_fire_escape_02_diff_1k.jpg | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/textures/modular_fire_escape_01_diff_1k.jpg | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/modular_fire_escape/textures/modular_fire_escape_01_nor_gl_1k.jpg | https://polyhaven.com/a/modular_fire_escape | Juniix | CC0 | 2026-12-22 |
| sources/polyhaven/street_lamp_01/textures/street_lamp_01_arm_1k.jpg | https://polyhaven.com/a/street_lamp_01 | Josh Dean | CC0 | 2026-12-22 |
| sources/polyhaven/street_lamp_01/textures/street_lamp_01_diff_1k.jpg | https://polyhaven.com/a/street_lamp_01 | Josh Dean | CC0 | 2026-12-22 |
| sources/polyhaven/street_lamp_01/textures/street_lamp_01_nor_gl_1k.jpg | https://polyhaven.com/a/street_lamp_01 | Josh Dean | CC0 | 2026-12-22 |
| sources/polyhaven/street_lamp_01/street_lamp_01.bin | https://polyhaven.com/a/street_lamp_01 | Josh Dean | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/fire_hydrant.bin | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/textures/fire_hydrant_nor_gl_1k.jpg | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/textures/fire_hydrant_aged_diff_1k.jpg | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/textures/fire_hydrant_aged_arm_1k.jpg | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/textures/fire_hydrant_aged_nor_gl_1k.jpg | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/textures/fire_hydrant_diff_1k.jpg | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/fire_hydrant/textures/fire_hydrant_arm_1k.jpg | https://polyhaven.com/a/fire_hydrant | Gonçalo Felício | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_01_nor_gl_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_01_opacity_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_rusted_01_arm_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_01_arm_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_02_arm_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_rusted_02_arm_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/exterior_aircon_unit.bin | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_02_nor_gl_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_rusted_01_nor_gl_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_rusted_01_diff_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_01_diff_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_rusted_02_opacity_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/exterior_aircon_unit/textures/exterior_aircon_unit_rusted_02_nor_gl_1k.jpg | https://polyhaven.com/a/exterior_aircon_unit | Monsta3D | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/textures/metal_trash_can_diff_1k.jpg | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/textures/metal_trash_can_rust_diff_1k.jpg | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/textures/metal_trash_can_arm_1k.jpg | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/textures/metal_trash_can_rust_nor_gl_1k.jpg | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/textures/metal_trash_can_nor_gl_1k.jpg | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/metal_trash_can.bin | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/metal_trash_can/textures/metal_trash_can_rust_arm_1k.jpg | https://polyhaven.com/a/metal_trash_can | GurJas Studios | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_door/rollershutter_door.bin | https://polyhaven.com/a/rollershutter_door | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_door/textures/rollershutter_door_arm_1k.jpg | https://polyhaven.com/a/rollershutter_door | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_door/textures/rollershutter_door_diff_1k.jpg | https://polyhaven.com/a/rollershutter_door | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_door/textures/rollershutter_door_nor_gl_1k.jpg | https://polyhaven.com/a/rollershutter_door | MP | CC0 | 2026-12-22 |
| sources/polyhaven/rollershutter_door/textures/rollershutter_door_graffiti_diff_1k.jpg | https://polyhaven.com/a/rollershutter_door | MP | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_01/textures/utility_box_01_diff_1k.jpg | https://polyhaven.com/a/utility_box_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_01/textures/utility_box_01_nor_gl_1k.jpg | https://polyhaven.com/a/utility_box_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_01/textures/utility_box_01_arm_1k.jpg | https://polyhaven.com/a/utility_box_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_01/utility_box_01.bin | https://polyhaven.com/a/utility_box_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/trashbag/textures/trashbag_nor_gl_1k.jpg | https://polyhaven.com/a/trashbag | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/trashbag/textures/trashbag_diff_1k.jpg | https://polyhaven.com/a/trashbag | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/trashbag/textures/trashbag_arm_1k.jpg | https://polyhaven.com/a/trashbag | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/trashbag/trashbag.bin | https://polyhaven.com/a/trashbag | Benny Weimer | CC0 | 2026-12-22 |
| sources/rocketbox/motion/static/m_idle_neutral_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_idle_neutral_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/f_idle_neutral_04.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/f_idle_neutral_04.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xy/m_walk_neutral_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xy/f_walk_neutral_02.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_02.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xy/m_run_neutral_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/m_run_neutral_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_gestic_talk_neutral_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_gestic_talk_neutral_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/f_gestic_talk_relaxed_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/f_gestic_talk_relaxed_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_gestic_listen_neutral_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_gestic_listen_neutral_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/f_gestic_listen_relaxed_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/f_gestic_listen_relaxed_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xyz/m_cell_phone_talk_02.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xyz/m_cell_phone_talk_02.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_sit_chair_idle_neutral_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_sit_chair_idle_neutral_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/polyhaven/sofa_02/textures/sofa_02_diff_1k.jpg | https://polyhaven.com/a/sofa_02 | Kirill Sannikov | CC0 | 2026-12-22 |
| sources/polyhaven/sofa_02/textures/sofa_02_arm_1k.jpg | https://polyhaven.com/a/sofa_02 | Kirill Sannikov | CC0 | 2026-12-22 |
| sources/polyhaven/sofa_02/textures/sofa_02_nor_gl_1k.jpg | https://polyhaven.com/a/sofa_02 | Kirill Sannikov | CC0 | 2026-12-22 |
| sources/polyhaven/sofa_02/sofa_02.bin | https://polyhaven.com/a/sofa_02 | Kirill Sannikov | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_monobloc_chair_01/plastic_monobloc_chair_01.bin | https://polyhaven.com/a/plastic_monobloc_chair_01 | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_monobloc_chair_01/textures/plastic_monobloc_chair_01_arm_1k.jpg | https://polyhaven.com/a/plastic_monobloc_chair_01 | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_monobloc_chair_01/textures/plastic_monobloc_chair_01_diff_1k.jpg | https://polyhaven.com/a/plastic_monobloc_chair_01 | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_monobloc_chair_01/textures/plastic_monobloc_chair_01_nor_gl_1k.jpg | https://polyhaven.com/a/plastic_monobloc_chair_01 | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/textures/modular_electricity_poles_pieces_diff_1k.jpg | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/modular_electricity_poles.bin | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/textures/modular_electricity_poles_pieces_arm_1k.jpg | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/textures/modular_electricity_poles_pieces_nor_gl_1k.jpg | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/textures/modular_electricity_poles_arm_1k.jpg | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/textures/modular_electricity_poles_diff_1k.jpg | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electricity_poles/textures/modular_electricity_poles_nor_gl_1k.jpg | https://polyhaven.com/a/modular_electricity_poles | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/textures/modular_electric_cables_nor_gl_1k.jpg | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/textures/modular_electric_cables_diff_1k.jpg | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/textures/modular_electric_cables_arm_1k.jpg | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/textures/modular_electric_cables_boxes_nor_gl_1k.jpg | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/textures/modular_electric_cables_boxes_diff_1k.jpg | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/textures/modular_electric_cables_boxes_arm_1k.jpg | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_electric_cables/modular_electric_cables.bin | https://polyhaven.com/a/modular_electric_cables | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_branch_nor_gl_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_branch_diff_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_branch_arm_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_leaves_nor_gl_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_leaves_diff_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_leaves_arm_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_nor_gl_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_diff_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/textures/tree_small_02_arm_1k.jpg | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/tree_small_02/tree_small_02.bin | https://polyhaven.com/a/tree_small_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/covered_car/covered_car.bin | https://polyhaven.com/a/covered_car | MP | CC0 | 2026-12-22 |
| sources/polyhaven/covered_car/textures/covered_car_nor_gl_1k.jpg | https://polyhaven.com/a/covered_car | MP | CC0 | 2026-12-22 |
| sources/polyhaven/covered_car/textures/covered_car_arm_1k.jpg | https://polyhaven.com/a/covered_car | MP | CC0 | 2026-12-22 |
| sources/polyhaven/covered_car/textures/covered_car_diff_1k.jpg | https://polyhaven.com/a/covered_car | MP | CC0 | 2026-12-22 |
| sources/polyhaven/security_camera_01/security_camera_01.bin | https://polyhaven.com/a/security_camera_01 | Alexander Otterbeck, Yann Kervran | CC0 | 2026-12-22 |
| sources/polyhaven/security_camera_01/textures/security_camera_01_diff_1k.jpg | https://polyhaven.com/a/security_camera_01 | Alexander Otterbeck, Yann Kervran | CC0 | 2026-12-22 |
| sources/polyhaven/security_camera_01/textures/security_camera_01_arm_1k.jpg | https://polyhaven.com/a/security_camera_01 | Alexander Otterbeck, Yann Kervran | CC0 | 2026-12-22 |
| sources/polyhaven/security_camera_01/textures/security_camera_01_nor_gl_1k.jpg | https://polyhaven.com/a/security_camera_01 | Alexander Otterbeck, Yann Kervran | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/modular_chainlink_fence.bin | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/textures/modular_chainlink_fence_posts_nor_gl_1k.jpg | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/textures/modular_chainlink_fence_wire_arm_1k.jpg | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/textures/modular_chainlink_fence_wire_nor_gl_1k.jpg | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/textures/modular_chainlink_fence_wire_diff_1k.jpg | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/textures/modular_chainlink_fence_posts_arm_1k.jpg | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_chainlink_fence/textures/modular_chainlink_fence_posts_diff_1k.jpg | https://polyhaven.com/a/modular_chainlink_fence | James Ray Cock, Amal Kumar | CC0 | 2026-12-22 |
| sources/rocketbox/Female_Adult_04/Export/Female_Adult_04.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_04/Export/Female_Adult_04.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_04/Textures/f004_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_04/Textures/f004_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_04/Textures/f004_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_04/Textures/f004_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_04/Textures/f004_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_04/Textures/f004_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_04/Textures/f004_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_04/Textures/f004_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_04/Textures/f004_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_04/Textures/f004_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_08/Export/Female_Adult_08.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_08/Export/Female_Adult_08.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_08/Textures/f008_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_08/Textures/f008_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_08/Textures/f008_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_08/Textures/f008_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_08/Textures/f008_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_08/Textures/f008_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_08/Textures/f008_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_08/Textures/f008_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_08/Textures/f008_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_08/Textures/f008_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_09/Export/Female_Adult_09.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_09/Export/Female_Adult_09.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_09/Textures/f009_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_09/Textures/f009_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_09/Textures/f009_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_09/Textures/f009_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_09/Textures/f009_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_09/Textures/f009_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_09/Textures/f009_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_09/Textures/f009_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_09/Textures/f009_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_09/Textures/f009_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_11/Export/Female_Adult_11.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_11/Export/Female_Adult_11.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_11/Textures/f011_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_11/Textures/f011_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_11/Textures/f011_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_11/Textures/f011_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_11/Textures/f011_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_11/Textures/f011_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_11/Textures/f011_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_11/Textures/f011_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_11/Textures/f011_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_11/Textures/f011_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_14/Export/Female_Adult_14.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_14/Export/Female_Adult_14.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_14/Textures/f017_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_14/Textures/f017_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_14/Textures/f017_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_14/Textures/f017_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_14/Textures/f017_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_14/Textures/f017_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_14/Textures/f017_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_14/Textures/f017_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_14/Textures/f017_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_14/Textures/f017_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_02/Export/Male_Adult_02.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_02/Export/Male_Adult_02.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_02/Textures/m003_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_02/Textures/m003_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_02/Textures/m003_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_02/Textures/m003_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_02/Textures/m003_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_02/Textures/m003_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_02/Textures/m003_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_02/Textures/m003_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_02/Textures/m003_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_02/Textures/m003_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_03/Export/Male_Adult_03.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_03/Export/Male_Adult_03.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_03/Textures/m004_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_03/Textures/m004_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_03/Textures/m004_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_03/Textures/m004_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_03/Textures/m004_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_03/Textures/m004_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_03/Textures/m004_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_03/Textures/m004_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_03/Textures/m004_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_03/Textures/m004_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_05/Export/Male_Adult_05.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_05/Export/Male_Adult_05.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_05/Textures/m009_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_05/Textures/m009_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_05/Textures/m009_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_05/Textures/m009_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_05/Textures/m009_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_05/Textures/m009_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_05/Textures/m009_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_05/Textures/m009_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_05/Textures/m009_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_05/Textures/m009_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_10/Export/Male_Adult_10.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_10/Export/Male_Adult_10.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_10/Textures/m024_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_10/Textures/m024_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_10/Textures/m024_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_10/Textures/m024_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_10/Textures/m024_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_10/Textures/m024_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_10/Textures/m024_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_10/Textures/m024_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_10/Textures/m024_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_10/Textures/m024_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_12/Export/Male_Adult_12.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_12/Export/Male_Adult_12.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_12/Textures/m007_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_12/Textures/m007_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_12/Textures/m007_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_12/Textures/m007_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_12/Textures/m007_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_12/Textures/m007_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_12/Textures/m007_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_12/Textures/m007_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/polyhaven/fishermans_hat/fishermans_hat_1k.gltf | https://polyhaven.com/a/fishermans_hat | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/fishermans_hat/textures/fishermans_hat_nor_gl_1k.jpg | https://polyhaven.com/a/fishermans_hat | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/fishermans_hat/textures/fishermans_hat_diff_1k.jpg | https://polyhaven.com/a/fishermans_hat | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/fishermans_hat/textures/fishermans_hat_arm_1k.jpg | https://polyhaven.com/a/fishermans_hat | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/fishermans_hat/fishermans_hat.bin | https://polyhaven.com/a/fishermans_hat | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/digital_wrist_watch/digital_wrist_watch_1k.gltf | https://polyhaven.com/a/digital_wrist_watch | Adrian C | CC0 | 2026-12-22 |
| sources/polyhaven/digital_wrist_watch/textures/digital_wrist_watch_nor_gl_1k.jpg | https://polyhaven.com/a/digital_wrist_watch | Adrian C | CC0 | 2026-12-22 |
| sources/polyhaven/digital_wrist_watch/textures/digital_wrist_watch_diff_1k.jpg | https://polyhaven.com/a/digital_wrist_watch | Adrian C | CC0 | 2026-12-22 |
| sources/polyhaven/digital_wrist_watch/textures/digital_wrist_watch_arm_1k.jpg | https://polyhaven.com/a/digital_wrist_watch | Adrian C | CC0 | 2026-12-22 |
| sources/polyhaven/digital_wrist_watch/digital_wrist_watch.bin | https://polyhaven.com/a/digital_wrist_watch | Adrian C | CC0 | 2026-12-22 |
| sources/rocketbox/Dog_GermanShepard_01/Textures/shepherd_dog_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animals/Dog_GermanShepard_01/Textures/shepherd_dog_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Dog_GermanShepard_01/Textures/shepherd_dog_bump.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animals/Dog_GermanShepard_01/Textures/shepherd_dog_bump.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Dog_GermanShepard_01/Textures/shepherd_dog_specular.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animals/Dog_GermanShepard_01/Textures/shepherd_dog_specular.tga | Microsoft | MIT | 2026-12-22 |

| sources/polyhaven/cracked_concrete/cracked_concrete_diff_1k.jpg | https://polyhaven.com/a/cracked_concrete | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/cracked_concrete/cracked_concrete_nor_gl_1k.jpg | https://polyhaven.com/a/cracked_concrete | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/cracked_concrete/cracked_concrete_arm_1k.jpg | https://polyhaven.com/a/cracked_concrete | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/leaf_scattered_gravel/leaf_scattered_gravel_diff_1k.jpg | https://polyhaven.com/a/leaf_scattered_gravel | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/leaf_scattered_gravel/leaf_scattered_gravel_nor_gl_1k.jpg | https://polyhaven.com/a/leaf_scattered_gravel | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/leaf_scattered_gravel/leaf_scattered_gravel_arm_1k.jpg | https://polyhaven.com/a/leaf_scattered_gravel | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001_1K-JPG_Color.jpg | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001_1K-JPG_Displacement.jpg | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001_1K-JPG_NormalDX.jpg | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001_1K-JPG_NormalGL.jpg | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001_1K-JPG_Opacity.jpg | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001_1K-JPG_Roughness.jpg | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/Leaking001/Leaking001.png | https://ambientcg.com/view?id=Leaking001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/SurfaceImperfections001/SurfaceImperfections001_1K-JPG_Color.jpg | https://ambientcg.com/view?id=SurfaceImperfections001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/SurfaceImperfections001/SurfaceImperfections001_1K-JPG_NormalDX.jpg | https://ambientcg.com/view?id=SurfaceImperfections001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/SurfaceImperfections001/SurfaceImperfections001_1K-JPG_NormalGL.jpg | https://ambientcg.com/view?id=SurfaceImperfections001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/SurfaceImperfections001/SurfaceImperfections001_1K-JPG_Opacity.jpg | https://ambientcg.com/view?id=SurfaceImperfections001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/ambientcg/SurfaceImperfections001/SurfaceImperfections001.png | https://ambientcg.com/view?id=SurfaceImperfections001 | Lennart Demes | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/textures/boombox_nor_gl_1k.jpg | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/textures/boombox_speakers_arm_1k.jpg | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/textures/boombox_diff_1k.jpg | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/boombox.bin | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/textures/boombox_speakers_diff_1k.jpg | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/boombox/textures/boombox_arm_1k.jpg | https://polyhaven.com/a/boombox | Thomas Paul Mouilleron | CC0 | 2026-12-22 |
| sources/polyhaven/old_tyre/textures/old_tyre_diff_1k.jpg | https://polyhaven.com/a/old_tyre | MP | CC0 | 2026-12-22 |
| sources/polyhaven/old_tyre/textures/old_tyre_arm_1k.jpg | https://polyhaven.com/a/old_tyre | MP | CC0 | 2026-12-22 |
| sources/polyhaven/old_tyre/old_tyre.bin | https://polyhaven.com/a/old_tyre | MP | CC0 | 2026-12-22 |
| sources/polyhaven/old_tyre/textures/old_tyre_nor_gl_1k.jpg | https://polyhaven.com/a/old_tyre | MP | CC0 | 2026-12-22 |
| sources/polyhaven/water_manhole_cover/textures/water_manhole_cover_arm_1k.jpg | https://polyhaven.com/a/water_manhole_cover | Raunox | CC0 | 2026-12-22 |
| sources/polyhaven/water_manhole_cover/textures/water_manhole_cover_nor_gl_1k.jpg | https://polyhaven.com/a/water_manhole_cover | Raunox | CC0 | 2026-12-22 |
| sources/polyhaven/water_manhole_cover/textures/water_manhole_cover_diff_1k.jpg | https://polyhaven.com/a/water_manhole_cover | Raunox | CC0 | 2026-12-22 |
| sources/polyhaven/water_manhole_cover/water_manhole_cover.bin | https://polyhaven.com/a/water_manhole_cover | Raunox | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier/textures/concrete_road_barrier_nor_gl_1k.jpg | https://polyhaven.com/a/concrete_road_barrier | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier/textures/concrete_road_barrier_arm_1k.jpg | https://polyhaven.com/a/concrete_road_barrier | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier/textures/concrete_road_barrier_diff_1k.jpg | https://polyhaven.com/a/concrete_road_barrier | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier/concrete_road_barrier.bin | https://polyhaven.com/a/concrete_road_barrier | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier_02/concrete_road_barrier_02.bin | https://polyhaven.com/a/concrete_road_barrier_02 | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier_02/textures/concrete_road_barrier_02_arm_1k.jpg | https://polyhaven.com/a/concrete_road_barrier_02 | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier_02/textures/concrete_road_barrier_02_nor_gl_1k.jpg | https://polyhaven.com/a/concrete_road_barrier_02 | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/concrete_road_barrier_02/textures/concrete_road_barrier_02_diff_1k.jpg | https://polyhaven.com/a/concrete_road_barrier_02 | Amal Kumar | CC0 | 2026-12-22 |
| sources/polyhaven/modular_metal_gutter/textures/modular_metal_gutter_arm_1k.jpg | https://polyhaven.com/a/modular_metal_gutter | Maxim Domnin | CC0 | 2026-12-22 |
| sources/polyhaven/modular_metal_gutter/textures/modular_metal_gutter_diff_1k.jpg | https://polyhaven.com/a/modular_metal_gutter | Maxim Domnin | CC0 | 2026-12-22 |
| sources/polyhaven/modular_metal_gutter/textures/modular_metal_gutter_nor_gl_1k.jpg | https://polyhaven.com/a/modular_metal_gutter | Maxim Domnin | CC0 | 2026-12-22 |
| sources/polyhaven/modular_metal_gutter/modular_metal_gutter.bin | https://polyhaven.com/a/modular_metal_gutter | Maxim Domnin | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/textures/modular_pipes_metal_nor_gl_1k.jpg | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/textures/modular_pipes_metal_diff_1k.jpg | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/textures/modular_pipes_metal_arm_1k.jpg | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/textures/modular_pipes_pvc_nor_gl_1k.jpg | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/textures/modular_pipes_pvc_diff_1k.jpg | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/textures/modular_pipes_pvc_arm_1k.jpg | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/modular_pipes/modular_pipes.bin | https://polyhaven.com/a/modular_pipes | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/textures/potted_plant_02_leaves_diff_1k.jpg | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/potted_plant_02.bin | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/textures/potted_plant_02_pot_rough_1k.jpg | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/textures/potted_plant_02_leaves_rough_1k.jpg | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/textures/potted_plant_02_pot_diff_1k.jpg | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/textures/potted_plant_02_leaves_nor_gl_1k.jpg | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/potted_plant_02/textures/potted_plant_02_pot_nor_gl_1k.jpg | https://polyhaven.com/a/potted_plant_02 | Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/weed_plant_02/textures/weed_plant_02_nor_gl_1k.jpg | https://polyhaven.com/a/weed_plant_02 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/weed_plant_02/textures/weed_plant_02_diff_1k.jpg | https://polyhaven.com/a/weed_plant_02 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/weed_plant_02/textures/weed_plant_02_arm_1k.jpg | https://polyhaven.com/a/weed_plant_02 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |
| sources/polyhaven/weed_plant_02/weed_plant_02.bin | https://polyhaven.com/a/weed_plant_02 | Rob Tuytel, Rico Cilliers | CC0 | 2026-12-22 |

| sources/rocketbox/Female_Adult_13/Export/Female_Adult_13.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_13/Export/Female_Adult_13.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_13/Textures/f019_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_13/Textures/f019_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_13/Textures/f019_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_13/Textures/f019_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_13/Textures/f019_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_13/Textures/f019_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_13/Textures/f019_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_13/Textures/f019_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_13/Textures/f019_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_13/Textures/f019_opacity_color.tga | Microsoft | MIT | 2026-12-22 |

| sources/rocketbox/motion/xy/m_run_fast_02.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/m_run_fast_02.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xyz/m_turn_left_60_to_walk.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xyz/m_turn_left_60_to_walk.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xyz/m_turn_right_60_to_walk.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xyz/m_turn_right_60_to_walk.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xy/m_walk_start.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/m_walk_start.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xy/m_walk_stop.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/m_walk_stop.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/f_sit_chair_gestic_shrug_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/f_sit_chair_gestic_shrug_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_work_mid.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_work_mid.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_idle_look_around_02.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_idle_look_around_02.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/f_idle_look_around_03.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/f_idle_look_around_03.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/xyz/m_gestic_talk_angry_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xyz/m_gestic_talk_angry_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_wave_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_wave_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/f_drink_drinking.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/f_drink_drinking.max.fbx | Microsoft | MIT | 2026-12-22 |

### Approval-block placement

The stable placement inventory is `public/packs/planned.json`. Its minimum and maximum are
relative to each placement origin. The pivot records that origin in the rotated source scene,
in metres, with +Y up and the street-facing side at -Z. Place a piece using its local bounds and
the indicated join faces. The layout-scene pivot is useful for reconstructing groups of loose source parts.

- Standard apartment and factory bays have 3 m horizontal and 3 m vertical joins. For example,
  `wall-window-centered-large-01` and the corresponding `window-centered-large-01` share a bay
  datum. Place the frame at the wall piece's local origin to populate the aperture.
- Use the listed join edges on straight modules. Match the left edge to the prior right edge,
  align the local wall planes, and stack matching top and bottom edges. Cornice, corner, and
  separate window and door inserts retain their own offsets and do not set storey height.
- Fire-escape platforms, railing, stairs, and ladder retain their authored relative pivots.
  For an assembled object use the `main` entry or the indicated variant, such as
  `prop/metal-trash-can/main@dirty`.

### Round 2 source register

| File | Source URL or project source | Author | Licence | Verified |
| --- | --- | --- | --- | --- |
| sources/polyhaven/white_bricks/white_bricks_diff_1k.jpg | https://polyhaven.com/a/white_bricks | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/white_bricks/white_bricks_nor_gl_1k.jpg | https://polyhaven.com/a/white_bricks | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/white_bricks/white_bricks_arm_1k.jpg | https://polyhaven.com/a/white_bricks | Rob Tuytel | CC0 | 2026-12-22 |
| sources/grab3d/diner-booth/diner-booth.glb | https://grab3d.com/models/furniture/diner-booth/ | Grab3D | CC0 | 2026-12-22 |
| sources/grab3d/diner-counter/diner-counter.glb | https://grab3d.com/models/furniture/diner-counter/ | Grab3D | CC0 | 2026-12-22 |
| sources/grab3d/roadside-diner-small/roadside-diner-small.glb | https://grab3d.com/models/buildings/roadside-diner-small/ | Grab3D | CC0 | 2026-12-22 |
| sources/grab3d/1970s-sedan/1970s-sedan.glb | https://grab3d.com/models/vehicles/1970s-sedan/ | Grab3D | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/hanging_industrial_lamp_1k.gltf | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/textures/hanging_industrial_lamp_emissive_1k.jpg | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/textures/hanging_industrial_lamp_nor_gl_1k.jpg | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/textures/hanging_industrial_lamp_diff_1k.jpg | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/textures/hanging_industrial_lamp_arm_1k.jpg | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/textures/hanging_industrial_lamp_glass_nor_gl_1k.jpg | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/hanging_industrial_lamp/hanging_industrial_lamp.bin | https://polyhaven.com/a/hanging_industrial_lamp | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/rocketbox/motion/xy/m_crouch_out.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_xy/m_crouch_out.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/grab3d/mountain-bike/mountain-bike.glb | https://grab3d.com/models/vehicles/mountain-bike/ | Grab3D | CC0 | 2026-12-22 |
| sources/polyhaven/cardboard_box_01/cardboard_box_01_1k.gltf | https://polyhaven.com/a/cardboard_box_01 | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/cardboard_box_01/textures/cardboard_box_01_arm_1k.jpg | https://polyhaven.com/a/cardboard_box_01 | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/cardboard_box_01/cardboard_box_01.bin | https://polyhaven.com/a/cardboard_box_01 | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/cardboard_box_01/textures/cardboard_box_01_diff_1k.jpg | https://polyhaven.com/a/cardboard_box_01 | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/cardboard_box_01/textures/cardboard_box_01_nor_gl_1k.jpg | https://polyhaven.com/a/cardboard_box_01 | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_crate_01/plastic_crate_01_1k.gltf | https://polyhaven.com/a/plastic_crate_01 | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_crate_01/textures/plastic_crate_01_nor_gl_1k.jpg | https://polyhaven.com/a/plastic_crate_01 | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_crate_01/textures/plastic_crate_01_diff_1k.jpg | https://polyhaven.com/a/plastic_crate_01 | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_crate_01/textures/plastic_crate_01_arm_1k.jpg | https://polyhaven.com/a/plastic_crate_01 | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_crate_01/plastic_crate_01.bin | https://polyhaven.com/a/plastic_crate_01 | PierreB3D | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_01/wooden_crate_01_1k.gltf | https://polyhaven.com/a/wooden_crate_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_01/textures/wooden_crate_01_diff_1k.jpg | https://polyhaven.com/a/wooden_crate_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_01/textures/wooden_crate_01_nor_gl_1k.jpg | https://polyhaven.com/a/wooden_crate_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_01/wooden_crate_01.bin | https://polyhaven.com/a/wooden_crate_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_01/textures/wooden_crate_01_arm_1k.jpg | https://polyhaven.com/a/wooden_crate_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/mint/city-pigeon/city-pigeon.glb | https://mint.gg/free-3d-models/city-pigeon | Mint | CC0 | 2026-12-22 |
| sources/grab3d/clothesline/clothesline.glb | https://grab3d.com/models/props/clothesline/ | Grab3D | CC0 | 2026-12-22 |
| tools/assets/street_marks.py | KADE street graphics | KADE | Original | 2026-12-22 |
| tools/assets/sedan_detail.py and tools/assets/sedan_shell.py | KADE sedan trim, upholstery and fitted exterior proxy for the registered Grab3D sedan | KADE and Grab3D | Original / CC0 | 2026-12-22 |
| tools/assets/masonry_variants.py | KADE finish adjustments and mortar repair artwork, derived from the registered CC0 masonry scans and ambientCG masks listed above | KADE and the scan authors listed above | Original / CC0 | 2026-12-22 |

### Fired-clay masonry and even render

The Poly Haven scans below are CC0. Horizontal mortar spacing measures 14 courses in one dark-red repeat and 20 in each orange-brown and painted repeat. The pack uses a 75 mm course pitch, or 13.33 courses per metre.

| Files in sources/polyhaven | Source | Author | Licence | Verified |
| --- | --- | --- | --- | --- |
| sources/polyhaven/red_brick_03/red_brick_03_diff_1k.jpg | https://polyhaven.com/a/red_brick_03 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/red_brick_03/red_brick_03_nor_gl_1k.jpg | https://polyhaven.com/a/red_brick_03 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/red_brick_03/red_brick_03_arm_1k.jpg | https://polyhaven.com/a/red_brick_03 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/red_brick/red_brick_diff_1k.jpg | https://polyhaven.com/a/red_brick | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/red_brick/red_brick_nor_gl_1k.jpg | https://polyhaven.com/a/red_brick | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/red_brick/red_brick_arm_1k.jpg | https://polyhaven.com/a/red_brick | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/painted_worn_brick/painted_worn_brick_diff_1k.jpg | https://polyhaven.com/a/painted_worn_brick | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/painted_worn_brick/painted_worn_brick_nor_gl_1k.jpg | https://polyhaven.com/a/painted_worn_brick | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/painted_worn_brick/painted_worn_brick_arm_1k.jpg | https://polyhaven.com/a/painted_worn_brick | Dimitrios Savva | CC0 | 2026-12-22 |
| sources/polyhaven/plastered_wall_04/plastered_wall_04_diff_1k.jpg | https://polyhaven.com/a/plastered_wall_04 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/plastered_wall_04/plastered_wall_04_nor_gl_1k.jpg | https://polyhaven.com/a/plastered_wall_04 | Rob Tuytel | CC0 | 2026-12-22 |
| sources/polyhaven/plastered_wall_04/plastered_wall_04_arm_1k.jpg | https://polyhaven.com/a/plastered_wall_04 | Rob Tuytel | CC0 | 2026-12-22 |
| tools/assets/masonry_variants.py | Repointed fired clay and KADE tag | KADE and Rob Tuytel | Original / CC0 | 2026-12-22 |

Lower East Side photo references for colour, bond, mortar contrast, painted surfaces and street-scale repetition. These are review references.

- [97 Orchard Street front](https://commons.wikimedia.org/wiki/File:97_Orchard_Street_Front.jpg)
- [97 Orchard Street rear](https://commons.wikimedia.org/wiki/File:97_Orchard_Street_back_exterior.jpg)
- [143 Allen Street](https://commons.wikimedia.org/wiki/File:143_Allen_Street.jpg)

The 3 m facade review compares bed-joint contrast against 143 Allen Street, the soot-darkened rear of 97 Orchard, and the warmer front of 97 Orchard. At 30 m, the dark red keeps the shallow horizontal banding of the rear wall, and the orange-brown approaches the warmer front without the white mortar contrast at Allen Street. The cream preserves the horizontal joints at 3 m and reads as a continuous painted surface at street scale. For a local painted-masonry reference, see the white side wall in the Grand Street survey. The plaster is an even render with separate crack and runoff marks.

- [Grand Street survey, Lower East Side Preservation Initiative, p. 20](https://lespi-nyc.org/wp-content/uploads/2022/12/LES_Historic_District.pdf#page=20)

The review renders use the packed geometry and textures in Blender. The last pass uses a matte review ground and adjusted glass settings to make the material comparisons easier to read. The standalone rust, tag, plaster crack and large masonry marks are available in the asset catalogue for placement. The repointed patch has a matching course pitch. Align its lower edge to a bed joint when placing it on brick.

The first comparison exposed oversaturated orange, weak cream joints and a repair patch that crossed a window. The next pass muted the clay, restored local contrast in the cream and narrowed the patch to fit between openings. It also corrected independent filtering of the normal-map and metalness channels. The next comparison exposed flat plaster, opaque-looking review panes and distracting ground reflections. The final pass restored plaster mottling, added a separate crack and adjusted the review glass and ground.

### Round 5 street, diner and cast sources

The new Rocketbox parts use 12 distinct faces with the existing compatible
outfits. The tyre scan also supplies the sedan’s tread and sidewall texture.
The brewer and cup are isolated pieces from the same Poly Haven coffee cart.

| File | Source | Author | Licence | Date |
| --- | --- | --- | --- | --- |
| sources/rocketbox/Male_Adult_01/Export/Male_Adult_01.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_01/Export/Male_Adult_01.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_01/Textures/m002_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_01/Textures/m002_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_01/Textures/m002_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_01/Textures/m002_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_01/Textures/m002_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_01/Textures/m002_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_01/Textures/m002_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_01/Textures/m002_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_01/Textures/m002_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_01/Textures/m002_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_06/Export/Male_Adult_06.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_06/Export/Male_Adult_06.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_06/Textures/m011_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_06/Textures/m011_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_06/Textures/m011_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_06/Textures/m011_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_06/Textures/m011_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_06/Textures/m011_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_06/Textures/m011_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_06/Textures/m011_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_06/Textures/m011_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_06/Textures/m011_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_07/Export/Male_Adult_07.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_07/Export/Male_Adult_07.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_07/Textures/m013_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_07/Textures/m013_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_07/Textures/m013_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_07/Textures/m013_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_07/Textures/m013_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_07/Textures/m013_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_07/Textures/m013_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_07/Textures/m013_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_07/Textures/m013_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_07/Textures/m013_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_08/Export/Male_Adult_08.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_08/Export/Male_Adult_08.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_08/Textures/m014_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_08/Textures/m014_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_08/Textures/m014_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_08/Textures/m014_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_08/Textures/m014_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_08/Textures/m014_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_08/Textures/m014_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_08/Textures/m014_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_08/Textures/m014_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_08/Textures/m014_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_09/Export/Male_Adult_09.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_09/Export/Male_Adult_09.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_09/Textures/m017_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_09/Textures/m017_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_09/Textures/m017_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_09/Textures/m017_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_09/Textures/m017_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_09/Textures/m017_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_09/Textures/m017_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_09/Textures/m017_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_09/Textures/m017_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_09/Textures/m017_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_11/Export/Male_Adult_11.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_11/Export/Male_Adult_11.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_11/Textures/m001_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_11/Textures/m001_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_11/Textures/m001_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_11/Textures/m001_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_11/Textures/m001_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_11/Textures/m001_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_11/Textures/m001_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_11/Textures/m001_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_01/Export/Female_Adult_01.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_01/Export/Female_Adult_01.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_01/Textures/f001_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_01/Textures/f001_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_01/Textures/f001_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_01/Textures/f001_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_01/Textures/f001_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_01/Textures/f001_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_01/Textures/f001_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_01/Textures/f001_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_01/Textures/f001_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_01/Textures/f001_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_02/Export/Female_Adult_02.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_02/Export/Female_Adult_02.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_02/Textures/f002_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_02/Textures/f002_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_02/Textures/f002_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_02/Textures/f002_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_02/Textures/f002_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_02/Textures/f002_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_02/Textures/f002_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_02/Textures/f002_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_02/Textures/f002_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_02/Textures/f002_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_03/Export/Female_Adult_03.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_03/Export/Female_Adult_03.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_03/Textures/f003_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_03/Textures/f003_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_03/Textures/f003_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_03/Textures/f003_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_03/Textures/f003_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_03/Textures/f003_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_03/Textures/f003_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_03/Textures/f003_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_03/Textures/f003_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_03/Textures/f003_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_05/Export/Female_Adult_05.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_05/Export/Female_Adult_05.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_05/Textures/f005_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_05/Textures/f005_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_05/Textures/f005_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_05/Textures/f005_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_05/Textures/f005_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_05/Textures/f005_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_05/Textures/f005_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_05/Textures/f005_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_05/Textures/f005_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_05/Textures/f005_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_12/Export/Female_Adult_12.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_12/Export/Female_Adult_12.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_12/Textures/f012_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_12/Textures/f012_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_12/Textures/f012_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_12/Textures/f012_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_12/Textures/f012_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_12/Textures/f012_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_12/Textures/f012_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_12/Textures/f012_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_12/Textures/f012_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_12/Textures/f012_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_15/Export/Female_Adult_15.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_15/Export/Female_Adult_15.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_15/Textures/f018_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_15/Textures/f018_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_15/Textures/f018_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_15/Textures/f018_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_15/Textures/f018_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_15/Textures/f018_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_15/Textures/f018_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_15/Textures/f018_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Female_Adult_15/Textures/f018_opacity_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Female_Adult_15/Textures/f018_opacity_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/polyhaven/metal_toolbox/metal_toolbox_1k.gltf | https://polyhaven.com/a/metal_toolbox | Mateusz Sadek | CC0 | 2026-12-22 |
| sources/polyhaven/metal_toolbox/textures/metal_toolbox_nor_gl_1k.jpg | https://polyhaven.com/a/metal_toolbox | Mateusz Sadek | CC0 | 2026-12-22 |
| sources/polyhaven/metal_toolbox/textures/metal_toolbox_diff_1k.jpg | https://polyhaven.com/a/metal_toolbox | Mateusz Sadek | CC0 | 2026-12-22 |
| sources/polyhaven/metal_toolbox/textures/metal_toolbox_arm_1k.jpg | https://polyhaven.com/a/metal_toolbox | Mateusz Sadek | CC0 | 2026-12-22 |
| sources/polyhaven/metal_toolbox/metal_toolbox.bin | https://polyhaven.com/a/metal_toolbox | Mateusz Sadek | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_02/textures/utility_box_02_diff_1k.jpg | https://polyhaven.com/a/utility_box_02 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_02/textures/utility_box_02_arm_1k.jpg | https://polyhaven.com/a/utility_box_02 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_02/textures/utility_box_02_nor_gl_1k.jpg | https://polyhaven.com/a/utility_box_02 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/utility_box_02/utility_box_02.bin | https://polyhaven.com/a/utility_box_02 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_supports_diff_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_armrests_nor_gl_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_timber_arm_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_supports_nor_gl_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_timber_diff_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_connectors_nor_gl_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_armrests_diff_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_supports_arm_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_connectors_diff_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_armrests_arm_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_timber_nor_gl_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/textures/modular_street_seating_connectors_arm_1k.jpg | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/modular_street_seating/modular_street_seating.bin | https://polyhaven.com/a/modular_street_seating | Stuart Attenborrow | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/CoffeeCart_01_1k.gltf | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/textures/CoffeeCart_01_cart_arm_1k.jpg | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/textures/CoffeeCart_01_props_arm_1k.jpg | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/CoffeeCart_01.bin | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/textures/CoffeeCart_01_props_nor_gl_1k.jpg | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/textures/CoffeeCart_01_cart_nor_gl_1k.jpg | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/textures/CoffeeCart_01_cart_diff_1k.jpg | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/polyhaven/CoffeeCart_01/textures/CoffeeCart_01_props_diff_1k.jpg | https://polyhaven.com/a/CoffeeCart_01 | Joe Seabuhr | CC0 | 2026-12-22 |
| sources/grab3d/storm-drain/storm-drain.glb | https://grab3d.com/models/city/storm-drain/ | Grab3D | CC0 | 2026-12-22 |
| sources/rocketbox/Male_Adult_18/Export/Male_Adult_18.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_18/Export/Male_Adult_18.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_18/Textures/m023_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_18/Textures/m023_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_18/Textures/m023_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_18/Textures/m023_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_18/Textures/m023_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_18/Textures/m023_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_18/Textures/m023_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_18/Textures/m023_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Chef_Female_01/Export/Chef_Female_01.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Chef_Female_01/Export/Chef_Female_01.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Chef_Female_01/Textures/f110_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Chef_Female_01/Textures/f110_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Chef_Female_01/Textures/f110_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Chef_Female_01/Textures/f110_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Delivery_Male_01/Export/Delivery_Male_01.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Delivery_Male_01/Export/Delivery_Male_01.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Delivery_Male_01/Textures/m112_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Delivery_Male_01/Textures/m112_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Delivery_Male_01/Textures/m112_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Delivery_Male_01/Textures/m112_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Delivery_Male_01/Textures/m112_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Delivery_Male_01/Textures/m112_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Delivery_Male_01/Textures/m112_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Professions/Delivery_Male_01/Textures/m112_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_14/Export/Male_Adult_14.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_14/Export/Male_Adult_14.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_14/Textures/m012_body_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_14/Textures/m012_body_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_14/Textures/m012_body_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_14/Textures/m012_body_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_14/Textures/m012_head_color.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_14/Textures/m012_head_color.tga | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/Male_Adult_14/Textures/m012_head_normal.tga | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars/Adults/Male_Adult_14/Textures/m012_head_normal.tga | Microsoft | MIT | 2026-12-22 |
| sources/polyhaven/BarberShopChair_01/BarberShopChair_01_1k.gltf | https://polyhaven.com/a/BarberShopChair_01 | Fernando Quinn | CC0 | 2026-12-22 |
| sources/polyhaven/BarberShopChair_01/textures/BarberShopChair_01_arm_1k.jpg | https://polyhaven.com/a/BarberShopChair_01 | Fernando Quinn | CC0 | 2026-12-22 |
| sources/polyhaven/BarberShopChair_01/BarberShopChair_01.bin | https://polyhaven.com/a/BarberShopChair_01 | Fernando Quinn | CC0 | 2026-12-22 |
| sources/polyhaven/BarberShopChair_01/textures/BarberShopChair_01_nor_gl_1k.jpg | https://polyhaven.com/a/BarberShopChair_01 | Fernando Quinn | CC0 | 2026-12-22 |
| sources/polyhaven/BarberShopChair_01/textures/BarberShopChair_01_diff_1k.jpg | https://polyhaven.com/a/BarberShopChair_01 | Fernando Quinn | CC0 | 2026-12-22 |
| sources/polyhaven/Television_01/Television_01_1k.gltf | https://polyhaven.com/a/Television_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/Television_01/Television_01.bin | https://polyhaven.com/a/Television_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/Television_01/textures/Television_01_arm_1k.jpg | https://polyhaven.com/a/Television_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/Television_01/textures/Television_01_diff_1k.jpg | https://polyhaven.com/a/Television_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/Television_01/textures/Television_01_nor_gl_1k.jpg | https://polyhaven.com/a/Television_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/caged_hanging_light/caged_hanging_light_1k.gltf | https://polyhaven.com/a/caged_hanging_light | Ulan Cabanilla | CC0 | 2026-12-22 |
| sources/polyhaven/caged_hanging_light/textures/caged_hanging_light_emissive_1k.jpg | https://polyhaven.com/a/caged_hanging_light | Ulan Cabanilla | CC0 | 2026-12-22 |
| sources/polyhaven/caged_hanging_light/textures/caged_hanging_light_nor_gl_1k.jpg | https://polyhaven.com/a/caged_hanging_light | Ulan Cabanilla | CC0 | 2026-12-22 |
| sources/polyhaven/caged_hanging_light/textures/caged_hanging_light_diff_1k.jpg | https://polyhaven.com/a/caged_hanging_light | Ulan Cabanilla | CC0 | 2026-12-22 |
| sources/polyhaven/caged_hanging_light/textures/caged_hanging_light_arm_1k.jpg | https://polyhaven.com/a/caged_hanging_light | Ulan Cabanilla | CC0 | 2026-12-22 |
| sources/polyhaven/caged_hanging_light/caged_hanging_light.bin | https://polyhaven.com/a/caged_hanging_light | Ulan Cabanilla | CC0 | 2026-12-22 |
| sources/polyhaven/flower_gazania/flower_gazania_1k.gltf | https://polyhaven.com/a/flower_gazania | James Ray Cock, Jenelle van Heerden | CC0 | 2026-12-22 |
| sources/polyhaven/flower_gazania/flower_gazania.bin | https://polyhaven.com/a/flower_gazania | James Ray Cock, Jenelle van Heerden | CC0 | 2026-12-22 |
| sources/polyhaven/flower_gazania/textures/flower_gazania_nor_gl_1k.jpg | https://polyhaven.com/a/flower_gazania | James Ray Cock, Jenelle van Heerden | CC0 | 2026-12-22 |
| sources/polyhaven/flower_gazania/textures/flower_gazania_diff_1k.jpg | https://polyhaven.com/a/flower_gazania | James Ray Cock, Jenelle van Heerden | CC0 | 2026-12-22 |
| sources/polyhaven/flower_gazania/textures/flower_gazania_arm_1k.jpg | https://polyhaven.com/a/flower_gazania | James Ray Cock, Jenelle van Heerden | CC0 | 2026-12-22 |
| sources/polyhaven/food_apple_01/food_apple_01_1k.gltf | https://polyhaven.com/a/food_apple_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_apple_01/textures/food_apple_01_diff_1k.jpg | https://polyhaven.com/a/food_apple_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_apple_01/food_apple_01.bin | https://polyhaven.com/a/food_apple_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_apple_01/textures/food_apple_01_nor_gl_1k.jpg | https://polyhaven.com/a/food_apple_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_apple_01/textures/food_apple_01_rough_1k.jpg | https://polyhaven.com/a/food_apple_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_ginger_01/food_ginger_01_1k.gltf | https://polyhaven.com/a/food_ginger_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_ginger_01/textures/food_ginger_01_diff_1k.jpg | https://polyhaven.com/a/food_ginger_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_ginger_01/food_ginger_01.bin | https://polyhaven.com/a/food_ginger_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_ginger_01/textures/food_ginger_01_rough_1k.jpg | https://polyhaven.com/a/food_ginger_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/food_ginger_01/textures/food_ginger_01_nor_gl_1k.jpg | https://polyhaven.com/a/food_ginger_01 | Oliver Harries | CC0 | 2026-12-22 |
| sources/polyhaven/korean_public_payphone_01/korean_public_payphone_01_1k.gltf | https://polyhaven.com/a/korean_public_payphone_01 | UM JOORIN | CC0 | 2026-12-22 |
| sources/polyhaven/korean_public_payphone_01/textures/korean_public_payphone_01_nor_gl_1k.jpg | https://polyhaven.com/a/korean_public_payphone_01 | UM JOORIN | CC0 | 2026-12-22 |
| sources/polyhaven/korean_public_payphone_01/textures/korean_public_payphone_01_diff_1k.jpg | https://polyhaven.com/a/korean_public_payphone_01 | UM JOORIN | CC0 | 2026-12-22 |
| sources/polyhaven/korean_public_payphone_01/korean_public_payphone_01.bin | https://polyhaven.com/a/korean_public_payphone_01 | UM JOORIN | CC0 | 2026-12-22 |
| sources/polyhaven/korean_public_payphone_01/textures/korean_public_payphone_01_arm_1k.jpg | https://polyhaven.com/a/korean_public_payphone_01 | UM JOORIN | CC0 | 2026-12-22 |
| sources/polyhaven/ornate_mirror_01/ornate_mirror_01_1k.gltf | https://polyhaven.com/a/ornate_mirror_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/ornate_mirror_01/textures/ornate_mirror_01_arm_1k.jpg | https://polyhaven.com/a/ornate_mirror_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/ornate_mirror_01/ornate_mirror_01.bin | https://polyhaven.com/a/ornate_mirror_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/ornate_mirror_01/textures/ornate_mirror_01_diff_1k.jpg | https://polyhaven.com/a/ornate_mirror_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/ornate_mirror_01/textures/ornate_mirror_01_nor_gl_1k.jpg | https://polyhaven.com/a/ornate_mirror_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_bottle_gallon/plastic_bottle_gallon_1k.gltf | https://polyhaven.com/a/plastic_bottle_gallon | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_bottle_gallon/textures/plastic_bottle_gallon_arm_1k.jpg | https://polyhaven.com/a/plastic_bottle_gallon | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_bottle_gallon/textures/plastic_bottle_gallon_diff_1k.jpg | https://polyhaven.com/a/plastic_bottle_gallon | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_bottle_gallon/textures/plastic_bottle_gallon_nor_gl_1k.jpg | https://polyhaven.com/a/plastic_bottle_gallon | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/plastic_bottle_gallon/plastic_bottle_gallon.bin | https://polyhaven.com/a/plastic_bottle_gallon | Rahul Chaudhary | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/standing_chalkboard_01_1k.gltf | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/standing_chalkboard_01.bin | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/textures/standing_chalkboard_01_frame_nor_gl_1k.jpg | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/textures/standing_chalkboard_01_board_arm_1k.jpg | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/textures/standing_chalkboard_01_board_diff_1k.jpg | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/textures/standing_chalkboard_01_frame_arm_1k.jpg | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/textures/standing_chalkboard_01_board_nor_gl_1k.jpg | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/standing_chalkboard_01/textures/standing_chalkboard_01_frame_diff_1k.jpg | https://polyhaven.com/a/standing_chalkboard_01 | ParzivalCG | CC0 | 2026-12-22 |
| sources/polyhaven/strawberry_chocolate_cake/strawberry_chocolate_cake_1k.gltf | https://polyhaven.com/a/strawberry_chocolate_cake | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/strawberry_chocolate_cake/textures/strawberry_chocolate_cake_arm_1k.jpg | https://polyhaven.com/a/strawberry_chocolate_cake | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/strawberry_chocolate_cake/strawberry_chocolate_cake.bin | https://polyhaven.com/a/strawberry_chocolate_cake | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/strawberry_chocolate_cake/textures/strawberry_chocolate_cake_diff_1k.jpg | https://polyhaven.com/a/strawberry_chocolate_cake | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/strawberry_chocolate_cake/textures/strawberry_chocolate_cake_nor_gl_1k.jpg | https://polyhaven.com/a/strawberry_chocolate_cake | Kuutti Siitonen | CC0 | 2026-12-22 |
| sources/polyhaven/television_02/television_02_1k.gltf | https://polyhaven.com/a/television_02 | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/television_02/textures/television_02_nor_gl_1k.jpg | https://polyhaven.com/a/television_02 | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/television_02/textures/television_02_diff_1k.jpg | https://polyhaven.com/a/television_02 | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/television_02/textures/television_02_arm_1k.jpg | https://polyhaven.com/a/television_02 | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/television_02/television_02.bin | https://polyhaven.com/a/television_02 | Benny Weimer | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_bucket_01/wooden_bucket_01_1k.gltf | https://polyhaven.com/a/wooden_bucket_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_bucket_01/textures/wooden_bucket_01_arm_1k.jpg | https://polyhaven.com/a/wooden_bucket_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_bucket_01/wooden_bucket_01.bin | https://polyhaven.com/a/wooden_bucket_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_bucket_01/textures/wooden_bucket_01_diff_1k.jpg | https://polyhaven.com/a/wooden_bucket_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_bucket_01/textures/wooden_bucket_01_nor_gl_1k.jpg | https://polyhaven.com/a/wooden_bucket_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_02/wooden_crate_02_1k.gltf | https://polyhaven.com/a/wooden_crate_02 | James Ray Cock, Jurita Burger | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_02/textures/wooden_crate_02_diff_1k.jpg | https://polyhaven.com/a/wooden_crate_02 | James Ray Cock, Jurita Burger | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_02/textures/wooden_crate_02_arm_1k.jpg | https://polyhaven.com/a/wooden_crate_02 | James Ray Cock, Jurita Burger | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_02/wooden_crate_02.bin | https://polyhaven.com/a/wooden_crate_02 | James Ray Cock, Jurita Burger | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_crate_02/textures/wooden_crate_02_nor_gl_1k.jpg | https://polyhaven.com/a/wooden_crate_02 | James Ray Cock, Jurita Burger | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_display_shelves_01/wooden_display_shelves_01_1k.gltf | https://polyhaven.com/a/wooden_display_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_display_shelves_01/textures/wooden_display_shelves_01_arm_1k.jpg | https://polyhaven.com/a/wooden_display_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_display_shelves_01/textures/wooden_display_shelves_01_nor_gl_1k.jpg | https://polyhaven.com/a/wooden_display_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_display_shelves_01/wooden_display_shelves_01.bin | https://polyhaven.com/a/wooden_display_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/wooden_display_shelves_01/textures/wooden_display_shelves_01_diff_1k.jpg | https://polyhaven.com/a/wooden_display_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/rocketbox/motion/static/m_trolley_idle.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_trolley_idle.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_sit_chair_idle_relaxed_01.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_sit_chair_idle_relaxed_01.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_crouch_gestic.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_crouch_gestic.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_work_table.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_work_table.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/rocketbox/motion/static/m_documents_out.max.fbx | https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Animations/all_animations_max_motextr_static/m_documents_out.max.fbx | Microsoft | MIT | 2026-12-22 |
| sources/round6-outdoor/tree-pit.glb | https://www.innerscene.com/tools/library/3d-parts/segmented-square-tree-grate-aecb1051 | Innerscene | CC0 | 2026-12-22 |
| sources/round6-outdoor/cellar-hatch.glb | https://www.innerscene.com/tools/library/3d-parts/service-hatch-floor-service-hatch-38b01e38 | Innerscene | CC0 | 2026-12-22 |
| sources/round6-outdoor/mailbox.glb | https://mint.gg/free-3d-models/curbside-collection-mailbox | Mint | CC0 | 2026-12-22 |
| sources/round6-outdoor/kettle-grill.glb | https://mint.gg/free-3d-models/charcoal-kettle-grill | Mint | CC0 | 2026-12-22 |
| sources/round6-outdoor/napkin-dispenser.glb | https://grab3d.com/models/food/napkin-dispenser/ | Grab3D | CC0 | 2026-12-22 |
| sources/round6-outdoor/apple-pie.glb | https://mint.gg/free-3d-models/apple-pie | Mint | CC0 | 2026-12-22 |
| sources/ambientcg/3DBread001/3DBread001_LQ-1K-JPG.obj | https://ambientcg.com/view?id=3DBread001 | ambientCG | CC0 | 2026-12-22 |
| sources/ambientcg/3DBread001/3DBread001_LQ-1K-JPG_Color.jpg | https://ambientcg.com/view?id=3DBread001 | ambientCG | CC0 | 2026-12-22 |
| sources/ambientcg/3DBread001/3DBread001_LQ-1K-JPG_NormalGL.jpg | https://ambientcg.com/view?id=3DBread001 | ambientCG | CC0 | 2026-12-22 |
| tools/assets/round6_goods.py | KADE shop menu and grocery-label artwork | KADE | Original | 2026-12-22 |
| sources/polyhaven/CheeseBox_01/CheeseBox_01_1k.gltf | https://polyhaven.com/a/CheeseBox_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/CheeseBox_01/textures/CheeseBox_01_diff_1k.jpg | https://polyhaven.com/a/CheeseBox_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/CheeseBox_01/CheeseBox_01.bin | https://polyhaven.com/a/CheeseBox_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/CheeseBox_01/textures/CheeseBox_01_arm_1k.jpg | https://polyhaven.com/a/CheeseBox_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/CheeseBox_01/textures/CheeseBox_01_nor_gl_1k.jpg | https://polyhaven.com/a/CheeseBox_01 | Gabriel Radić | CC0 | 2026-12-22 |
| sources/polyhaven/steel_frame_shelves_01/steel_frame_shelves_01_1k.gltf | https://polyhaven.com/a/steel_frame_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/steel_frame_shelves_01/textures/steel_frame_shelves_01_diff_1k.jpg | https://polyhaven.com/a/steel_frame_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/steel_frame_shelves_01/textures/steel_frame_shelves_01_nor_gl_1k.jpg | https://polyhaven.com/a/steel_frame_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/steel_frame_shelves_01/textures/steel_frame_shelves_01_arm_1k.jpg | https://polyhaven.com/a/steel_frame_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/polyhaven/steel_frame_shelves_01/steel_frame_shelves_01.bin | https://polyhaven.com/a/steel_frame_shelves_01 | James Ray Cock | CC0 | 2026-12-22 |
| sources/round6-outdoor/cast-iron-tree-grate.glb | https://mint.gg/free-3d-models/cast-iron-tree-grate | Mint | CC0 | 2026-12-22 |
| sources/round6-outdoor/western-barbershop.glb | https://grab3d.com/models/buildings/western-barbershop/ | Grab3D | CC0 | 2026-12-22 |

### Street material audit

The chain-link fence donor's wire diffuse JPEG contains the diamond pattern over black apertures. Its glTF declares the wire as `BLEND`, which the converter mapped to glass. Material 174 now uses the recovered pattern as a cutout. Coverage at the engine's 0.50 cutoff is about 20% from the base through the 64 px mip. The chain thins out in the smaller mips.

The shipped pack scan found one other non-glass material classified as glass. Material 159 is the clean and rusted AC grille, whose Poly Haven base texture is an opacity map. The other entries are apartment and diner glazing (153, 244), the two sedan glazing entries including lamp covers (95, 248), and the lamp or lens covers for the street lamp, diner pendant, camera and watch (156, 251, 172, 149).

The table measures the visible top faces against the dry asphalt texture at mip 0. RGB is linear after instance tint. Roughness includes the shader's normal-variance adjustment and the dry asphalt floor. Normal angle is the detail map's tilt relative to the mesh normal after shader strength.

| Material | Median RGB | Median luminance | Roughness | Metalness | Normal tilt |
| --- | --- | ---: | ---: | ---: | ---: |
| Manhole before | 0.051, 0.049, 0.048 | 0.050 | 0.60 | 0.00 | 3.6° |
| Manhole after | 0.016, 0.014, 0.013 | 0.015 | 0.96 | 0.89 | 3.5° |
| Kerb inlet | 0.067, 0.063, 0.058 | 0.064 | 0.53 | 0.55 | 3.4° |
| Asphalt texture | 0.045, 0.044, 0.040 | 0.044 | 0.83 | 0.00 | 3.0° |

The lid's old 96/255 vertex mask admitted roughly one third of the dark tint. The working lid was also largely dielectric, so its direct specular term was independent of that tint. The patch applies the full tint to the lid, raises the body roughness and gives the brighter wear lower roughness. The inlet has no instance tint and the metallic grate already reduces its diffuse response.

In the 2 m dry capture, the lid's median screen luma was 59/255 beside asphalt at 80/255. At the opening angle it was 155/255 beside dry asphalt at 112/255, so the grazing highlight remains above the road. The near wet capture was 62/255 beside asphalt at 58/255. The inlet reads as dark iron in the shade and the parked car partly obscures it. Dynamic render scale ranged from 0.50 to 0.55 between captures.

To reproduce the two immutable packs, run `bash tools/run.sh street_materials.py <output> <original hardware pack> <original iron pack>` in the asset build directory, using the original `d115e4b1b07eae73` and `fda859f664473030` pack revisions.

## Cars from Sketchfab (public/yard/cars, fetched by tools/yard/sketchfab.py)
Only models their makers built or scanned themselves. Not allowed: uploads whose own notes say they come from Forza, Asphalt, Real Racing or similar.
The models are CC BY; the real makes behind some of them are trademarks, so badges and shapes need changing before any public release.

- `roadjack`: [Roadjack Wagon](https://sketchfab.com/3d-models/roadjack-wagon-2b734bf738dc405998c2074953965cc6) by Martin Trafas, CC Attribution
- `sedan71`: [Oldsmobile Cutlass Supreme Sedan '71](https://sketchfab.com/3d-models/oldsmobile-cutlass-supreme-sedan-71-78f76d386a4341b0b71745bdc50fd5ab) by Barbo, CC Attribution
- `coupe75`: [FREE 1975 Porsche 911 (930) Turbo](https://sketchfab.com/3d-models/free-1975-porsche-911-930-turbo-8568d9d14a994b9cae59499f0dbed21e) by Lionsharp Studios, CC Attribution
- `police`: [Police car](https://sketchfab.com/3d-models/police-car-9166b13b6ae341f4bfc093edb71d74f4) by SpatialNeglect, CC Attribution
- `farmtruck`: [Farm Truck (Free Raw Scan)](https://sketchfab.com/3d-models/farm-truck-free-raw-scan-1cd8895e61bd40409e70330e9807cd12) by Renafox, CC Attribution
- `hover`: [(FREE) Cyberpunk Hovercar](https://sketchfab.com/3d-models/free-cyberpunk-hovercar-3205b1075bb44ffc826bce0c2a04d74c) by Lionsharp Studios, CC Attribution-ShareAlike
- `motorcycle`: [Scifi Motorcycle Project_MX](https://sketchfab.com/3d-models/scifi-motorcycle-project-mx-689d42690adf436fa781aee367d533e3) by JonnyMANSON, CC Attribution
- `polestar`: [[FREE] Polestar 1](https://sketchfab.com/3d-models/free-polestar-1-4a368c71047c4eb0829525d933752828) by Martin Trafas, CC Attribution
- `vette`: [Chevrolet Corvette (C7)](https://sketchfab.com/3d-models/chevrolet-corvette-c7-2b509d1bce104224b147c81757f6f43a) by Martin Trafas, CC Attribution
- `supra`: [Toyota Supra MK IV (1994)](https://sketchfab.com/3d-models/toyota-supra-mk-iv-1994-eb9bb1eb41db431cb078088ae1ce45f8) by Martin Trafas, CC Attribution
- `kenmeri`: [Nissan Skyline GT-R C110 Kenmeri '73](https://sketchfab.com/3d-models/nissan-skyline-gt-r-c110-kenmeri-73-1a950b81ee274a0eb8014bd84ba047f5) by Martin Trafas, CC Attribution
- `lincoln`: [Lincoln Continental Mark V](https://sketchfab.com/3d-models/lincoln-continental-mark-v-09587fee473d4b07ac7f10d2a65b47c4) by Barbo, CC Attribution
- `fiat126`: [Polski Fiat (Fiat 126p)](https://sketchfab.com/3d-models/polski-fiat-fiat-126p-edc1b9d866484e048b4c54d917cca900) by Martin Trafas, CC Attribution
- `zuk`: [(FREE) Żuk 3D model](https://sketchfab.com/3d-models/free-zuk-3d-model-bb4OJb5V4L0hgYjM3vtGvPB7ZMt) by Lionsharp Studios, CC Attribution
- `punto`: [(FREE) 1995 Fiat Punto GT](https://sketchfab.com/3d-models/free-1995-fiat-punto-gt-48db6facb4b64e99b60f36b8c01185e1) by Lionsharp Studios, CC Attribution
- `spitfire`: [Triumph Spitfire MKIII](https://sketchfab.com/3d-models/triumph-spitfire-mkiii-9c5c1a73f65046459051f9d0bf1132a0) by Yakpower, CC Attribution
- `motorhome`: [FREE GMC Motorhome reimagined low poly](https://sketchfab.com/3d-models/free-gmc-motorhome-reimagined-low-poly-6hiH0iyDqXqtdD9wbqSbyLLhKmz) by Lionsharp Studios, CC Attribution
- `bulldog`: [Aston Martin Bulldog](https://sketchfab.com/3d-models/aston-martin-bulldog-3342cc8231434f878aaa7fd49bd37987) by Martin Trafas, CC Attribution
- `mercflyer`: [(FREE) Merc Hovercar](https://sketchfab.com/3d-models/free-merc-hovercar-oFfjKlslHqXgtKdKqEtpffmSv6h) by Lionsharp Studios, CC Attribution-ShareAlike
- `bike`: [Yamaha 500 custom motorbike](https://sketchfab.com/3d-models/yamaha-500-custom-motorbike-48919202c90e4a4096714eaadf6769a3) by Yakpower, CC Attribution
- `wreck`: [Destroyed Car 03 / Backrooms Car (Gameready ver)](https://sketchfab.com/3d-models/destroyed-car-03-backrooms-car-gameready-ver-efc4dfe2c7284a64bc9281eb4f61d402) by Renafox, CC Attribution

## Street interaction fixtures

- [Arms props](../src/world/arms.ts) are original procedural meshes authored for Kade. The grip, blade, bat, bottle, four fictional firearm props and fist stand-in use original primitives and shared finishes. The four firearm props include separate guards, sights and receiver details.
- [Shop counters](../src/world/city.ts) are original instanced fixtures with two shared finishes. Their positions and collision come from [the shop layout](../src/world/shop-layout.ts).
- [Grocery produce stand and Harbor Arms fittings](../src/world/shop-fittings.ts) are original KADE geometry and lettering, authored 23 December 2026. The shops share one box batch and one sign atlas.
- [Character wardrobe](../src/world/wardrobe-geometry.ts) adds original KADE apron and pocket geometry, cloth headwraps, knit hats, brimmed caps, satchels and a canvas work patch, authored 23 December 2026. The [palettes](../src/world/looks.ts) and [fabric shading](../src/world/outfit-shading.ts) are original KADE work. The grocery uses the existing `woman_2` (Rocketbox Female Adult 04), and Harbor Arms uses `man_1` (Rocketbox Male Adult 05) with its source work vest. All source bodies, textures and poses inherit the Rocketbox MIT notices above. The additions are built into each existing rig's near and far batches at load. No new external art or texture requests were added.
- [Arms audio](../src/world/arms.ts) generates its samples from shaped noise and sine waves in WebAudio. The echo uses three delay taps. No sound recordings are used.
- [Interaction effects](../src/world/interaction-fx.ts) use a shared box mesh and generated colors. The [software rendering fixture](../tools/tests/interactions.html) uses original primitives for its car, poles, sidewalk and prop stand.

## Original planted trees and hero details

| Asset | Source | Licence |
| --- | --- | --- |
| Young London plane, mature London plane, honey locust, street pin oak, Callery pear, silver linden, park pin oak, inkberry | [Tree source and atlas credits](../tools/assets/trees/CREDITS.md) | Original KADE work |
| Hero tapered scalp and layered strand cards | [Hero asset source](../tools/assets/hero/README.md) | Original KADE work on Microsoft Rocketbox MIT base |
| Hero face shaping, skin and clothing atlases, and jacket facing | [Hero close-up build](../tools/assets/hero/README.md#close-up-build) | Original KADE edits of Microsoft Rocketbox Male Adult 07 (MIT). |

## Storefront rooms

| Asset | Source | Credits |
|---|---|---|
| `yard/shops/orchard-deli.glb` | Original KADE Blender geometry composed from a refrigerated prepared-food case, stocked grocery shelf, drinks cooler, and ceiling strip light | Geometry and room layout by Qwen3.8 Max |
| `yard/shops/pike-laundry.glb` | Original KADE room with commercial washers, a folding table with towels, a wheeled cart, ceiling strips, and a supply shelf | Geometry and room layout by Qwen3.8 Max |
| `yard/atlas.png` | Original procedural package patterns, tile and wood for the storefront rooms | KADE |
| `yard/fixtures/` | Original refrigerated case, two-door drinks fridge, stocked grocery shelving, commercial washer, stacked dryer, folding table with towels, and ceiling strip fixture. See the pack index for dimensions and LOD budgets. | Geometry by Qwen3.8 Max |
| Weathered steel used by the room fixtures | KADE’s existing color treatment of [rusty_painted_metal](https://polyhaven.com/a/rusty_painted_metal) | Amal Kumar, CC0 |

The atlas contains abstract colors and shapes drawn for the game. Reference photos served as visual studies. The runtime uses the same atlas across the room’s fixtures and lights them with emissive materials.

## Story and Online menu, local map and firearms HUD

The light bank and floor reflection in `index.html` are original procedural SVG artwork. The studio uses the existing licensed player mesh, clothing, and idle motion described above. The street and player paths in `src/ui/map.ts` and the four firearm silhouettes in `src/ui/ui.ts` are original vector drawings. No reference screenshots, logos, or third-party game assets ship with this interface.

The idle weight transfer, arm and gaze offsets, pedestrian response timing, indigo cloth treatment, street planting variation and asphalt repair variation are original procedural edits to the rigs, materials and vegetation already listed here. No additional textures or motion libraries are required.

The arrival, arrest, death and objective camera paths, surrender keyframes, procedural limping and attention cues are original KADE work. They reuse the existing rigs and camera without additional media.

The white K with red cutout in `public/favicon.svg` is original KADE vector artwork. The melee transitions use the existing player rig and motion library.

Vehicle occupants reuse the existing KADE player and street cast with the seated clips from the shipped people library. The smoke, flame and explosion sprites use an original procedural radial falloff in the interaction renderer. No additional image or model downloads are required.

The title reuses KADE's existing load.jpg and live hero. The eight equipment profiles are original SVG paths in src/ui/panels.ts. Door seams are generated on the shipped vehicle bodies and glass, preserving their existing materials and licenses. The engine plume uses procedural opacity and the shared effects pool.

The Long Acre optic uses original procedural geometry with the existing weapon materials. The center marks and scope mask use original CSS shapes.

## Vera and Harbor Police

- `hero/vera.glb` uses the Microsoft Rocketbox Female_Adult_11 rig, outfit and textures listed above (MIT), packed from `raw/people/woman_4.glb`. The seated driver uses that same character.
- `hero/vera.json` combines the existing licensed KADE motion library with Rocketbox walk_confident_f and walk_hurried_f. Generate with `node tools/assets/hero/motion.mjs raw/hero/capture raw/hero/vera.glb raw/people/motions.glb raw/hero --vera` after building the base library.
- The tapered ponytail, wrist bands, restraint poses and Harbor Police sign are original procedural KADE additions. The station reuses the existing ModernOffice_5_B exterior.

## KADE UI demo

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| public/ui/assets/Geist.woff2 | [Geist 1.5.1](https://www.npmjs.com/package/geist/v/1.5.1) | Vercel and basement.studio | [SIL OFL 1.1](../public/ui/assets/OFL.txt) |
| public/ui/assets/hero.webp | /tmp/hero-city.png, cropped to remove the earlier HUD | KADE | Original |
| public/ui/assets/{drive,night,street}.webp | /tmp/kade-street-359c/read-after-{2,3,4}.png | KADE | Original |
| public/ui/assets/{counter,deli}.webp | kade-yard/final/{shops-close,shops-night}.jpg, cropped to the deli | KADE | Original |
| public/ui/atlas.js | Seeded city plan, catalog and bounds of the shipped KADE building assets | KADE | Derived from the game's licensed assets above |
| SVG icons in public/ui/demo.js | Drawn for the prototype | KADE | Original |

## Police encounters and character choice

The selector reuses the original Rocketbox-based Kade and Vera assets and their existing motion libraries. The police aiming poses are computed for each rig at load time. Pistol and shotgun props reuse the KADE weapons. The launcher and projectile in src/world/launcher.ts are original KADE meshes. The short final exhale in src/world/last-breath.ts is synthesized with Web Audio using filtered noise, without voice samples.

### Crowd motion sample library

The generated poses binary reuses the existing KADE crowd motion GLB and motion metadata with the same underlying sources and licenses. The build samples position and quaternion tracks with Three.js. No new external recordings or models were added.

The civilian guard, windup, extended fist and flinch are original KADE poses built at load time on the existing Rocketbox-derived rigs. They reuse the idle sample and the crowd skinning atlas. The player's guard and firearm finger curl reuse the hero rig. Melee impacts use the existing synthesized bump and licensed voice bank.

- docs/harbor.svg — original KADE vector cover artwork for the repository. No third-party imagery. This is an illustration, not a gameplay capture.

- src/world/air-unit.ts — original procedural patrol helicopter built from Three.js primitives. No external model or texture.

## Water Street research study · 23 December 2026

Original planning overlay and local extract generator in `tools/assets/harbor/`. The [location study](HARBOR-STUDY.md) lists the City of New York open datasets, metadata, terms and the coordinate conversion. Source IDs are 5zhs-2jue, i36f-5ih7, 59xk-wagz and inkn-q76z. The generated reference and municipal data stay outside the game bundle and Git. No third-party game content, reference photos or externally sourced 3D models were imported. Confirm current dataset-specific terms before redistributing a game asset made from the geometry.

- `src/world/dog.ts` — original KADE procedural dog made from Three.js primitives; no external model or texture.

## Harbor title intro

The three WebP frames in `public/intro/` are original KADE gameplay captures of Tallow Street by day and at dusk and Vera outside the grocery. They reuse the street, clothing and car assets credited above. The intro loads the captures on demand and adds no audio.

## Harbor roadster

`src/world/roadster-model.ts` generates the original KADE body, interior, wheels and moving panels from measured sections and Three.js geometry. The 3.84 m body and 2.36 m wheelbase use a compact two-seat roadster as a packaging reference. The proportions, body surfacing and cockpit geometry were authored for KADE. The driver uses the credited Kade and Vera rigs and the vehicle uses KADE's existing synthesized audio. [Mazda published reference dimensions](https://www.mazdausa.com/static/manuals/2025/mx-5/contents/70070600.html)

The damage pass adds original procedural fascias and mounting tabs, a chassis-local paint scoring shader and pane impact geometry derived from the roadster's own glazing. Loose panels share the mounted geometry and materials. Glass shards and engine fire reuse the existing interaction renderer. Collision, glass and explosion cues use the existing synthesized noise buffer and new filter envelopes. The Washington Street photograph in the location study was used for review only. [Photograph by Eugene Krasnaok, CC BY 4.0](https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_view_from_Washington_Street_DUMBO_Brooklyn_Morning_2022.jpg)

- [Harbor illustration and wildlife](../src/world/illustrated.ts) uses an original 64 × 64 generated stipple, [procedural birds, insects and promenade asters](../src/world/harbor-wildlife.ts), and the existing character, street and vehicle assets credited above. The supplied portrait and coastal illustrations informed colour and material decisions. Their pixels are absent from the build.
### Harbor residents and bus service

Nora and Eli reuse the shipped clerk characters, overlays and crowd motion atlas. The route reuses `city/melt/garage/bus.glb` and places a second instance of `city/furniture/bus-shelter.glb`. The names, histories and routes are original KADE work.

## Water Street promenade

The Water Street exploration scene adds original cobbled paving along Brooklyn Bridge Park Greenway links 174065 and 174066, loading bays on NYC footprint 521929, lamps and a procedural harbor workboat. The geometry reuses the district's existing stone, window, steel and wood materials. The origin, shoreline and source IDs are recorded with the shipped extract. The reference photographs informed the promenade width, sightlines and warehouse rhythm. [District provenance](../public/harbor/PROVENANCE.md) · [Empire Stores history](https://brooklynbridgepark.org/articles/the-storied-past-of-empire-stores/) · [River Esplanade photograph](https://commons.wikimedia.org/wiki/File:Brooklyn_Bridge_Park_td_(2019-08-23)_043_-_Pier_1.jpg)

## After Kade quay ink lab

- Original built-in ImageGen ink drawings made for this scene. Each prompt used a seamless square sheet of fine black copperplate lines on white, with flat illumination and no text. Paving variants depict diagonal grain and fissures, worn arcs of tool scratches, and fossil curls. Wall variants depict chisel cuts and rain marks. Cliff variants depict vertical strata and branching fractures. The two ornament sheets depict acanthus vines and palmette fans with volutes. The nine WebPs in `lab/public` were converted to greyscale, edge-blended with `lab/prepare-ink.py`, and checked at 1024 × 1024.
- `lab/public/quay-relief.glb` is original procedural geometry generated by `lab/build-quay.mjs`. It contains chipped paving, stair treads, wall masonry, split cliff slabs, breakwater, seam plants, petals, and shoreline foam geometry.
- The quay sandbank, water, reshaped sail, vine branches and standing scale figure are original procedural work in `lab/ink.ts`.

## After Kade hero study

- [MPFB2](https://github.com/makehumancommunity/mpfb2) and the [MakeHuman system assets](https://github.com/makehumancommunity/makehuman-assets), MakeHuman Community, CC0 geometry and targets. Kade uses a male human base, speech and eyelid targets, high-poly eyeballs, base teeth and the jacket from male casual suit 05. The first pass also used boots 03. The credited authors of the MakeHuman component files are Data Collection AB, Joel Palmius and Jonas Hauquier. The base was reshaped, trimmed and weighted. The garment components were separated and reshaped with extra folds, pockets, rolled edges, fittings and a rag.
- The Bip01 hierarchy and bind matrices come from Vera’s existing MIT Rocketbox rig credited above. Kade reuses the existing motion takes packed for that rig. See [the motion licences and credits](../public/credits.html) and the source notices under `raw/hero/` for 100STYLE (Ian Mason, CC BY 4.0) and CMU motion capture where applicable.
- The first-pass face, profile and fabric projection plates were made for this study with OpenAI ImageGen. The Kade concept sheet is original project reference art. Curl geometry, prop meshes, projected key points, iris detail and texture assembly were authored for After Kade. The build inputs stay on the render server under `~/kade-build/after-kade/kade/inputs/`. [Build and review scripts](../tools/assets/kade/).

The CPU build uses Blender 4.5.16 and the MPFB2 extension from the Juneit Athena workspace. In the dedicated render folder, `build.sh` rebuilds the meshes, plates and KTX2 images through the shared memory-capped queue. `build.sh paint` reuses the fitted Blender meshes. The lab reads the three LOD groups by their `extras.lod` labels and activates one group per view.

Second pass of `lab/public/kade.glb`. The base and suit jacket are carried forward from the CC0 MakeHuman geometry above. The original ink atlas adds folds, pocket welts, stubble and engraved strokes. Cloth, skin, hair and the boot maps use linear-light mipmaps in KTX2. The skinned meshes use meshopt and the original Bip01 bind with the same three `extras.lod` groups. The source archives live on the render server under `~/kade-build/after-kade/kade2/`.

| Piece | Author | Source | Licence | Changes so far |
| --- | --- | --- | --- | --- |
| Cargo trousers `cortu_cargo_pants` | Cortu (Cortu Johnstone) | [MakeHuman pants01](https://files.makehumancommunity.org/asset_packs/pants01/pants01_cc0.zip), [asset page](http://www.makehumancommunity.org/node/2798) | CC0 | Subdivided, waist raised, folds added, gathered above the boots |
| Curly hair `o4saken_curly01` | 04saken, repackaged by punkduck | [MakeHuman hair03](https://files.makehumancommunity.org/asset_packs/hair03/hair03_ccby.zip), [asset page](http://www.makehumancommunity.org/node/1466) | CC BY 4.0, credit required | Strand ends replanted as short curls over a textured scalp core |
| Boots `mindfront_shoes_biker_boots_male` | Mindfront (Sweden) | [MakeHuman shoes03](https://files.makehumancommunity.org/asset_packs/shoes03/shoes03_ccby.zip) | CC BY 4.0, credit required | Cut to ankle height, laces added |
| Digital Wrist Watch | Adrian C | [Poly Haven](https://polyhaven.com/a/digital_wrist_watch) | CC0 | Wrapped round the left wrist |
| Denim Fabric, Fabric Leather 02 (downloaded, unused) | Rob Tuytel | [denim](https://polyhaven.com/a/denim_fabric), [leather](https://polyhaven.com/a/fabric_leather_02) | CC0 | None |

Not usable, although they sit in packs named CC BY: `punkduck_alpha7_curly`, `punkduck_alpha7_curly2`, `maciekg_leather_boots` and `scailman_low-heeled_boots` declare AGPL3 in their own files.

The head pass reshapes the MakeHuman brow, cheeks, nose and jaw, opens the resting mouth slightly and bakes a 3584 px skin atlas with original ink contours, short stubble and a separate iris highlight. The shipped curls use original, opaque ringlet geometry over a sculpted scalp core with an original engraved atlas. This pack uses 63,687, 21,724 and 4,508 triangles and 6, 6 and 4 mesh primitives. The packed GLB is 3,622,712 bytes. The CC BY 4.0 hair cards above were used in earlier packs.

## After Kade hound

The hound mesh, 47-bone rig, directional coat engraving, collar and seal are original KADE work. The side and front drawings in [the hound concept sheet](../lab/concepts/hound.jpg) guided proportions and relief placement. The team drew the signed relief strokes in model coordinates and displaced the dense Blender mesh before generating the three game LODs. The concept pixels and outside geometry are absent from the GLB.

The hind-right, hind-left, fore-left, fore-right footfall sequence and the collected and extended aerial phases follow the University of Minnesota's veterinary anatomy gait reference. The build includes original Stand, Walk, Trot, Gallop, Sit, Sniff and Look up clips. [Rotatory gallop reference](https://vanat.ahc.umn.edu/gaits/rotGallop.html)

## After Kade movements

All are retargeted to Kade's Bip01 skeleton by `tools/assets/motion/bake.mjs`, resampled to 30 a second, stripped of
travel and packed into `src/kade/assets/moves.bin`.

| Clips in the game file | Source and author | Licence |
|---|---|---|
| idle, walk, jog, sprint, turnLeft, turnRight | Microsoft Rocketbox motion takes already in `public/city/people/motions.glb` ([repository](https://github.com/microsoft/Microsoft-Rocketbox)) | MIT |
| jumpStart, jumpLoop, jumpLand, crouchIdle, crouchWalk, roll, push, kneel, hit, death | [Universal Animation Library](https://quaternius.itch.io/universal-animation-library), Quaternius, Standard (free) | CC0 1.0 |
| vault, slide, swordA, swordB, swordC, block, swordFinish, swordHeavy, shieldIdle | [Universal Animation Library 2](https://quaternius.itch.io/universal-animation-library-2), Quaternius, Standard (free) | CC0 1.0 |
| climb, turnAround, swordDraw, dodgeBack, dodgeLeft, dodgeRight | [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) `ledge-climb-up`, `turn-left-180`, `weapon-draw` and the three directional dodges (art CC0) | CC0 1.0 |

Walk, jog and sprint were compared from the side with the library's own loops. The recorded takes were kept: the
library jog never puts a foot down and its sprint is hunched. The walk blends the upper body from Rocketbox’s neutral `walk_m` with the footwork from `walk_hurried_m`, using the same heel strike in both takes.

Kade and Halvar use the project's own `lab/public/kade.glb` and `lab/public/halvar.glb`. The harbour guards share
Halvar's far mesh with dyed mail, without his cloak or hair. The hood comes from Quaternius's
[Modular Character Outfits – Fantasy](https://quaternius.itch.io/modular-character-outfits-fantasy) Standard pack
(CC0 1.0), `Male_Ranger_Head_Hood`. `tools/assets/motion/hood.mjs` packs its geometry, and the game fits it to Bip01
and gives it an ink cloth finish. The bell, tool, blood and sparks are original geometry. The combat mix synthesizes
blade, body, shield, voice, stone, dog and bell cues in Web Audio.

## After Kade town kit

- Quaternius, CC0 1.0. [Medieval Village MegaKit](https://quaternius.itch.io/medieval-village-megakit) supplies doors, shutters, balcony rails and chimneys. [Fantasy Props MegaKit](https://quaternius.itch.io/fantasy-props-megakit) supplies the market furniture, crates, jars and dock props. [Stylized Nature MegaKit](https://quaternius.itch.io/stylized-nature-megakit) supplies foliage details and leaf masks. The selection in `tools/assets/town/parts.json` is recoloured, weathered and packed into `src/kade/assets/town.glb` and `leaves.webp`.
- The RGB tone tile combines the project's engraved scans and original ink sheets from the quay lab with [Weathered Planks](https://polyhaven.com/a/weathered_planks), Poly Haven, CC0. `tools/assets/town/tones.mjs` extracts the plank grain and quantizes the surface marks. Linear channels retain the mean tone in mipmaps. The headlands also use the quay lab’s original `cliff-strata.webp` ink sheet.
- The terrace walls, arches, stone and plaster house shells, tiles, paving, cloth, ships, headlands, sea and foam are original procedural work in `src/kade`. The companion uses the original hound asset credited above.

The 1K town ink sheets are derived from these Poly Haven scans (CC0 1.0).
`tools/assets/town/engrave.py` extracts relief and local contrast, thresholds the cuts into flat ink tones
and packs three grain variants per sheet. The game blends them in slow weathering patches.
The cart’s fish, loaves, tray and counter cloth are original geometry packed by `tools/assets/town/stock.mjs`.

| Surface | Source |
|---|---|
| Paving | [Worn Tile Floor](https://polyhaven.com/a/worn_tile_floor), Dimitrios Savva |
| Dressed stone | [Rough Block Wall](https://polyhaven.com/a/rough_block_wall), Rob Tuytel |
| Rubble | [Rustic Stone Wall](https://polyhaven.com/a/rustic_stone_wall), Dimitrios Savva |
| Plaster | [Rough Plaster Broken](https://polyhaven.com/a/rough_plaster_broken), Rob Tuytel |
| Roof | [Clay Roof Tiles 02](https://polyhaven.com/a/clay_roof_tiles_02), Amal Kumar |
| Wood | [Weathered Planks](https://polyhaven.com/a/weathered_planks), Dario Barresi and Dimitrios Savva |
| Pottery | [Planter Pot Clay](https://polyhaven.com/a/planter_pot_clay), Amal Kumar |
| Cloth | [Denim Fabric](https://polyhaven.com/a/denim_fabric), Rob Tuytel |
| Iron | [Rusty Metal Sheet](https://polyhaven.com/a/rusty_metal_sheet), Amal Kumar |

- The sea’s travelling strokes and pale crests are original shader work in `src/kade/render/sea.ts`. The supplied coast illustrations guided the spacing and colour of the wave marks.

## After Kade cliffs

| Asset | Source and licence | Changes |
|---|---|---|
| Headland slabs | Poly Haven [Mountainside](https://polyhaven.com/a/mountainside), [Rock Face 01](https://polyhaven.com/a/rock_face_01), [Rock Face 02](https://polyhaven.com/a/rock_face_02), [Namaqualand Cliff 01](https://polyhaven.com/a/namaqualand_cliff_01), CC0 | Uprighted and decimated scan shells with silhouette levels, staggered and overlapped. The original normals, cavities and undersides become grayscale ink. The game supplies limestone colour and scrub. |
| Talus and quay rocks | Poly Haven [Boulder 01](https://polyhaven.com/a/boulder_01), CC0 | Decimated at two levels, buried at varied angles and scales, with wet stone tones and wave contact. |
| Temple, cypress sprays, deck trestles and planks | Original project geometry | Uses the existing project stone and wood ink tones. Table stock reuses the credited town prop kit. |

To rebuild on the asset server, copy the scripts in `tools/assets/cliff/` to `~/kade-build/after-kade/coast/cliff-work/` and link that directory to the existing build dependencies as `node_modules`. From `cliff-work`, run `../../bin/heavy bash build.sh` and copy only the contents of `game/` to `src/kade/assets/coast/`. The first two scans reuse the original coast bakes when available.

## After Kade Halvar

- The CC0 MakeHuman Community base, facial targets, eyes and Bip01 bind come from the [Kade build](#after-kade-hero-study). Halvar uses the fitted anatomical surface for the chain shirt, with broad shoulders, a fitted waist, an asymmetric nose and an inked cheek scar. The reused trousers are Cortu Johnstone’s cargo trousers, CC0. The boot base is Mindfront’s male biker boots, CC BY 4.0. The boot toes were narrowed and the tall wraps and buckles were made for Halvar.
- Quaternius’s `Shield_Wooden`, `Sword_Bronze` and `Pouch_Large` OBJ files come from [Fantasy Props MegaKit Standard](https://quaternius.itch.io/fantasy-props-megakit). The archive’s `License_Standard.txt` dedicates these files under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The shield was enlarged and dented, with engraved wood and broken shafts. The sword and pouch were refitted to Halvar’s belt. Halvar’s scabbard, crossed harness, studded leather skirt panels, brooch, cloak, beard and ink plates were made for After Kade.
- [Fabric Leather 02](https://polyhaven.com/a/fabric_leather_02), Rob Tuytel, CC0. The original fourth pack used a high-pass treatment of the diffuse scan. The current leather plates use drawn seams and creases.

[The Halvar builder](../tools/assets/halvar/) runs on the shared render host from `~/kade-build/after-kade/halvar`. It reads the existing `../kade2/out/body.npz` and bind inputs, and imports the three props from the read-only free pack. The game loads `lab/public/halvar.glb` for Halvar. Its three LODs share the original rig. The sword and shield have stowed and hand markers for later equip animation. Cape lift is an animated shape driven by a damped spring.

The tailoring pass contained 63,206, 21,954 and 4,946 triangles and 8, 8 and 6 mesh primitives across the three LODs, with a packed size of 3,386,980 bytes. Its custom mip chain averages the drawn rings and creases in linear light. The 80-joint bind, attachment markers and cloak lift match the fourth pack.

The first head pass resculpts the skull and nose on the CC0 MakeHuman base and bakes original brow, cheek scar and forehead ink into a 3584 px skin atlas. Its trousers, wraps, cloak and brass colours use original drawn plates over the sources above. The next pass replaces the flat hair strips with original tapered strands. The beard and moustache use the same named facial morphs as the head, sampled at their roots. The current pack uses 63,665, 21,513 and 4,898 triangles and 8, 8 and 6 mesh primitives. The packed GLB is 4,031,804 bytes.

## After Kade carved face

| Asset | Source and licence | Changes |
|---|---|---|
| Maker relief and ink plate | Kade's project-owned badge concept and the shipped Kade head. MakeHuman base geometry is CC0. The curls in the source head derive from 04saken's hair, repackaged by punkduck under CC BY 4.0 (credited above). The surrounding Rock Face 01 scan is Poly Haven CC0. | Frontal depth projection preserves the head and curl proportions. The projected surface is flattened into the scan, with a closed eyelid, fractured cheek, tool marks and water stains. A single grey plate carries the cuts and transfers roughness from the surrounding scan. |
| Stairs, working platforms, ladder, huts and gulls | Original project geometry | The construction sits against the same shell as the relief. The boats reuse the original Quay hull and sail builder. |

Build the cliff scans and tone maps first. On the asset server, keep the face tools and build dependencies under `~/kade-build/after-kade/face`. Use `../bin/heavy` to run these commands from that directory. Pass the in-game Rock Face 01 mesh and its reduced tone map alongside the face layout from `src/kade/data/maker.json`.

```sh
../bin/heavy node tools/assets/face/project.mjs lab/public/kade.glb rock_face_01.glb source.json
../bin/heavy ../coast/venv/bin/python tools/assets/face/carve.py source.json rock_face_01-tone.webp maker.json game
```

Copy `game/maker.glb` and `game/maker-tone.webp` into `src/kade/assets/coast/`.

## After Kade roof crab

| Asset | Source and licence | Use |
|---|---|---|
| Crab shell, joints and 51-bone rig | Original project geometry, generated by `tools/assets/crab/build.py` | Three meshes of 21,276, 7,092 and 2,466 triangles, packed together into `lab/public/crab.glb` (1,146,152 bytes). Flat limestone pigments, modeled cuts and form-aligned ink shading. Small details drop out in the far mesh so the average tone stays close across levels. |
| Gable and broken rafters | Original Quay masonry and terracotta profiles from `src/kade/town/masonry.ts` | The roof keeps the harbour’s tile size and colours. |
| Chimney and ivy | Quaternius Medieval Village Megakit, CC0, from the existing packed town kit | `Prop_Chimney2` and `Prop_Vine5`. |
| Steps, claw, falling tiles and bubbles | Original Web Audio synthesis | Reuses the fight’s positional sound mix. |

From the server’s `~/kade-build/after-kade/crab` build folder:

```sh
../bin/heavy ../../assets/runtime/blender-4.5.16-linux-x64/blender -b -t 6 --python-exit-code 1 -P tools/assets/crab/build.py -- crab-raw.glb
../bin/heavy node tools/assets/crab/pack.mjs crab-raw.glb lab/public/crab.glb
```

## After Kade harbour life

The resident tunics, hands and shoes come from Quaternius's Modular Character
Outfits – Fantasy (Standard). The head geometry comes from Universal Base
Characters (Standard). Both packs' included licences dedicate these assets to
the public domain under CC0 1.0. The build pares down the meshes, fits the heads
to the outfits, and replaces the source images with vertex tones. Resident
proportions, projected face ink, colours, hats, headscarves, hair, beard, folded hems, basket and tools are original.
The face atlas is drawn at load time over the same donor geometry, and the finger poses use the outfit rigs.

The resident poses use Quaternius's Universal Animation Library 1 and 2
(CC0 1.0) and Mesh2Motion's human Fishing Reel (CC0 1.0 art). The resident
bake targets the two outfit skeletons and stores their poses separately
in `src/kade/assets/life/motion.bin`. The game does not fetch the source packs.

The gulls, swallows, cat and hens use original low-poly geometry, vertex
pigments and procedural joints. Wing, head and leg geometry is instanced
where it is shared. They add no downloaded assets.

The washing line, chimney, smoke, skiff and mooring rope use original geometry
and share the game clock and the Quay wind rhythm.

### After Kade beach and meadow

- The beach surface uses [Damp Beach Sand](https://polyhaven.com/a/damp_beach_sand) from Poly Haven (CC0). The 1K displacement scan is baked into a 512 px engraving map by `tools/assets/beach/sand.py`. Wet sand and wash are coloured in the same surface material.
- `Swim_Idle_Loop` and `Swim_Fwd_Loop` are from [Quaternius Universal Animation Library Standard](https://quaternius.itch.io/universal-animation-library) (CC0), retargeted with `tools/assets/motion/bake.mjs`.
- The pulled-up boat uses the existing harbour clinker kit. The stones along the surf reuse the existing Poly Haven shore scans listed above. The shells, driftwood, nets, kelp and fish are original geometry.
- The dry-stone wall, straw piles, tied sheaves, hay cart and twisted olive are original geometry. The walkable land and entry to the haystack are defined in `src/kade/data/terrace.json`.
- The meadow poppies, thyme and beach squill use original bent petals and stems. Poppies have buds, open cups and spent blooms. The grass uses seeded clumps with original blade and seed-head geometry.

- The drowned landing, amphorae, fractured statue, anchor, wreck and sea life use original geometry. The submerged boulders reuse the existing Poly Haven Boulder 01 scan (CC0). Sand and stone carry a moving caustic pattern drawn in their materials.

- The wheat and meadow cypress adapt the owner’s Juneit film *Kevin*. The owner supplied the reference and source under permission to reuse. The wheat bake in tools/assets/beach/wheat.py projects Kevin’s stalk proportions into cutout cards. The path-side ears, olive and fig forms, hay and insects use original geometry.

- Beach baskets, cork floats, coiled rope, crab tracks and the two shore crabs use original geometry. The wash and wet line share one animated distance function across sea and sand.

- The seaward edge of the meadow uses original stepped rock beds and a straw-fringed lip, drawn in the existing meadow ground batch.

## After Kade sound

- `public/kade-audio/parry-1.m4a`: StarNinjas, `sword_clash.2.ogg`, CC0 1.0. [20 sword sound effects](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes)
- `public/kade-audio/parry-2.m4a`: StarNinjas, `sword_clash.3.ogg`, CC0 1.0. [20 sword sound effects](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes)
- `public/kade-audio/parry-3.m4a`: StarNinjas, `sword_clash.4.ogg`, CC0 1.0. [20 sword sound effects](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes)

- `public/kade-audio/sea-bed-1.m4a` by Thomas Bruderer, CC0 1.0. [Meer_Sand_sanft_Bläschen_Sard.TB.WAV](https://freesound.org/people/Thomas%20Bruderer/sounds/188508/)
- `public/kade-audio/sea-bed-2.m4a` by jackmichaelking, CC0 1.0. [Ocean gentle waves on beach fizzing bubbles.wav](https://freesound.org/people/jackmichaelking/sounds/517945/)
- `public/kade-audio/sea-pier.m4a` by bruno.auzet, CC0 1.0. [Bubble lapping wave on concrete pier](https://freesound.org/people/bruno.auzet/sounds/838025/)
- `public/kade-audio/sea-undertow.m4a` by nicola_ariutti, CC0 1.0. [formicoli_undertow_03.wav](https://freesound.org/people/nicola_ariutti/sounds/648495/)
- `public/kade-audio/wave-1.m4a` by jasinski, CC0 1.0. [Beach Ocean Waves, wave 01](https://opengameart.org/content/beach-ocean-waves)
- `public/kade-audio/wave-2.m4a` by jasinski, CC0 1.0. [Beach Ocean Waves, wave 02](https://opengameart.org/content/beach-ocean-waves)
- `public/kade-audio/wave-3.m4a` by jasinski, CC0 1.0. [Beach Ocean Waves, wave 03](https://opengameart.org/content/beach-ocean-waves)
- `public/kade-audio/wind.m4a` by szelestamas, CC0 1.0. [Field ambience 01.wav](https://freesound.org/people/szelestamas/sounds/620099/)
- `public/kade-audio/wheat.m4a` by Sadiquecat, CC0 1.0. [Walking though grassy field (15cm high grass ish)](https://freesound.org/people/Sadiquecat/sounds/802068/)
- `public/kade-audio/gull.m4a` by henner1964, CC0 1.0. [Seagull](https://freesound.org/people/henner1964/sounds/699979/)
- `public/kade-audio/swallow.m4a` by emanuele.caro, CC0 1.0. [Swallow](https://freesound.org/people/emanuele.caro/sounds/393804/)
- `public/kade-audio/rope.m4a` by Rmutt, CC0 1.0. [Mooring Rope.wav](https://freesound.org/people/Rmutt/sounds/145721/)
- `public/kade-audio/wood.m4a` by nicotep, CC0 1.0. [Venice_CloseUp_Boat_squeaks](https://freesound.org/people/nicotep/sounds/843241/)
- `public/kade-audio/market.m4a` by Oscar de Ávila, CC0 1.0. [Market environment.wav](https://freesound.org/people/Oscar%20de%20%C3%81vila/sounds/139981/)
- `public/kade-audio/underwater.m4a` by avreference, CC0 1.0. [Noise underwater](https://freesound.org/people/avreference/sounds/647349/)
- `public/kade-audio/bubble.m4a` by bruno.auzet, CC0 1.0. [aquatic photosynthesis](https://freesound.org/people/bruno.auzet/sounds/718565/)

- `public/kade-audio/step-stone-1.m4a` by HyperFoley, 6.62–7.02 s, CC0 1.0. [walking on stone](https://freesound.org/people/HyperFoley/sounds/792077/)
- `public/kade-audio/step-stone-2.m4a` by HyperFoley, 8.44–8.84 s, CC0 1.0. [walking on stone](https://freesound.org/people/HyperFoley/sounds/792077/)
- `public/kade-audio/step-stone-3.m4a` by HyperFoley, 23.69–24.09 s, CC0 1.0. [walking on stone](https://freesound.org/people/HyperFoley/sounds/792077/)
- `public/kade-audio/step-stone-4.m4a` by HyperFoley, 25.01–25.41 s, CC0 1.0. [walking on stone](https://freesound.org/people/HyperFoley/sounds/792077/)
- `public/kade-audio/step-stone-5.m4a` by HyperFoley, 26.26–26.66 s, CC0 1.0. [walking on stone](https://freesound.org/people/HyperFoley/sounds/792077/)
- `public/kade-audio/step-stone-6.m4a` by HyperFoley, 27.50–27.90 s, CC0 1.0. [walking on stone](https://freesound.org/people/HyperFoley/sounds/792077/)
- `public/kade-audio/step-sand-1.m4a` by audioninja001, 3.13–3.55 s, CC0 1.0. [footsteps-wet-sand.wav](https://freesound.org/people/audioninja001/sounds/455062/)
- `public/kade-audio/step-sand-2.m4a` by audioninja001, 5.60–6.02 s, CC0 1.0. [footsteps-wet-sand.wav](https://freesound.org/people/audioninja001/sounds/455062/)
- `public/kade-audio/step-sand-3.m4a` by audioninja001, 18.78–19.20 s, CC0 1.0. [footsteps-wet-sand.wav](https://freesound.org/people/audioninja001/sounds/455062/)
- `public/kade-audio/step-sand-4.m4a` by audioninja001, 23.47–23.89 s, CC0 1.0. [footsteps-wet-sand.wav](https://freesound.org/people/audioninja001/sounds/455062/)
- `public/kade-audio/step-sand-5.m4a` by audioninja001, 29.57–29.99 s, CC0 1.0. [footsteps-wet-sand.wav](https://freesound.org/people/audioninja001/sounds/455062/)
- `public/kade-audio/step-sand-6.m4a` by audioninja001, 31.98–32.40 s, CC0 1.0. [footsteps-wet-sand.wav](https://freesound.org/people/audioninja001/sounds/455062/)
- `public/kade-audio/step-earth-1.m4a` by AgnesLenz, 3.11–3.51 s, CC0 1.0. [passos grama.wav](https://freesound.org/people/AgnesLenz/sounds/580699/)
- `public/kade-audio/step-earth-2.m4a` by AgnesLenz, 9.90–10.30 s, CC0 1.0. [passos grama.wav](https://freesound.org/people/AgnesLenz/sounds/580699/)
- `public/kade-audio/step-earth-3.m4a` by AgnesLenz, 11.24–11.64 s, CC0 1.0. [passos grama.wav](https://freesound.org/people/AgnesLenz/sounds/580699/)
- `public/kade-audio/step-earth-4.m4a` by AgnesLenz, 13.25–13.65 s, CC0 1.0. [passos grama.wav](https://freesound.org/people/AgnesLenz/sounds/580699/)
- `public/kade-audio/step-earth-5.m4a` by AgnesLenz, 13.85–14.25 s, CC0 1.0. [passos grama.wav](https://freesound.org/people/AgnesLenz/sounds/580699/)
- `public/kade-audio/step-earth-6.m4a` by AgnesLenz, 16.40–16.80 s, CC0 1.0. [passos grama.wav](https://freesound.org/people/AgnesLenz/sounds/580699/)
- `public/kade-audio/step-wood-1.m4a` by Stefan021, 4.29–4.66 s, CC0 1.0. [Work boots on wood floor](https://freesound.org/people/Stefan021/sounds/798870/)
- `public/kade-audio/step-wood-2.m4a` by Stefan021, 5.08–5.45 s, CC0 1.0. [Work boots on wood floor](https://freesound.org/people/Stefan021/sounds/798870/)
- `public/kade-audio/step-wood-3.m4a` by Stefan021, 5.99–6.36 s, CC0 1.0. [Work boots on wood floor](https://freesound.org/people/Stefan021/sounds/798870/)
- `public/kade-audio/step-wood-4.m4a` by Stefan021, 11.10–11.47 s, CC0 1.0. [Work boots on wood floor](https://freesound.org/people/Stefan021/sounds/798870/)
- `public/kade-audio/step-wood-5.m4a` by Stefan021, 13.44–13.81 s, CC0 1.0. [Work boots on wood floor](https://freesound.org/people/Stefan021/sounds/798870/)
- `public/kade-audio/step-wood-6.m4a` by Stefan021, 17.70–18.07 s, CC0 1.0. [Work boots on wood floor](https://freesound.org/people/Stefan021/sounds/798870/)
- `public/kade-audio/step-water-1.m4a` by ryansitz, 0.64–1.10 s, CC0 1.0. [Wading in Shallow Water.wav](https://freesound.org/people/ryansitz/sounds/342932/)
- `public/kade-audio/step-water-2.m4a` by ryansitz, 4.85–5.31 s, CC0 1.0. [Wading in Shallow Water.wav](https://freesound.org/people/ryansitz/sounds/342932/)
- `public/kade-audio/step-water-3.m4a` by ryansitz, 9.16–9.62 s, CC0 1.0. [Wading in Shallow Water.wav](https://freesound.org/people/ryansitz/sounds/342932/)
- `public/kade-audio/step-water-4.m4a` by ryansitz, 10.51–10.97 s, CC0 1.0. [Wading in Shallow Water.wav](https://freesound.org/people/ryansitz/sounds/342932/)
- `public/kade-audio/step-water-5.m4a` by ryansitz, 12.43–12.89 s, CC0 1.0. [Wading in Shallow Water.wav](https://freesound.org/people/ryansitz/sounds/342932/)
- `public/kade-audio/step-water-6.m4a` by ryansitz, 24.26–24.72 s, CC0 1.0. [Wading in Shallow Water.wav](https://freesound.org/people/ryansitz/sounds/342932/)
- `public/kade-audio/step-tool-1.m4a` by xkeril, 35.12–35.47 s, CC0 1.0. [Clothes movements (walking foley)](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/step-tool-2.m4a` by xkeril, 38.47–38.82 s, CC0 1.0. [Clothes movements (walking foley)](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/step-tool-3.m4a` by xkeril, 39.12–39.47 s, CC0 1.0. [Clothes movements (walking foley)](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/step-mail-1.m4a` by kermite607, 5.36–5.72 s, CC0 1.0. [Bag of chainmail chunks](https://freesound.org/people/kermite607/sounds/361798/)
- `public/kade-audio/step-mail-2.m4a` by kermite607, 16.77–17.13 s, CC0 1.0. [Bag of chainmail chunks](https://freesound.org/people/kermite607/sounds/361798/)
- `public/kade-audio/step-mail-3.m4a` by kermite607, 18.96–19.32 s, CC0 1.0. [Bag of chainmail chunks](https://freesound.org/people/kermite607/sounds/361798/)
- `public/kade-audio/step-leather-1.m4a` by craigsmith, 8.80–9.16 s, CC0 1.0. [R26-20-Foley Saddle Leather and Chains.wav](https://freesound.org/people/craigsmith/sounds/481925/)
- `public/kade-audio/step-leather-2.m4a` by craigsmith, 11.41–11.77 s, CC0 1.0. [R26-20-Foley Saddle Leather and Chains.wav](https://freesound.org/people/craigsmith/sounds/481925/)
- `public/kade-audio/step-leather-3.m4a` by craigsmith, 30.27–30.63 s, CC0 1.0. [R26-20-Foley Saddle Leather and Chains.wav](https://freesound.org/people/craigsmith/sounds/481925/)

- `public/kade-audio/step-cloth-1.m4a` by xkeril, 2.37–2.69 s, CC0 1.0. [Clothes movements (walking foley)](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/step-cloth-2.m4a` by xkeril, 11.36–11.68 s, CC0 1.0. [Clothes movements (walking foley)](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/step-cloth-3.m4a` by xkeril, 13.79–14.11 s, CC0 1.0. [Clothes movements (walking foley)](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/step-claw-1.m4a` by forhred, 35.56–35.78 s, CC0 1.0. [footstep Dog concreto](https://freesound.org/people/forhred/sounds/719668/)
- `public/kade-audio/step-claw-2.m4a` by forhred, 37.98–38.20 s, CC0 1.0. [footstep Dog concreto](https://freesound.org/people/forhred/sounds/719668/)
- `public/kade-audio/step-claw-3.m4a` by forhred, 38.35–38.57 s, CC0 1.0. [footstep Dog concreto](https://freesound.org/people/forhred/sounds/719668/)

- `public/kade-audio/draw-1.m4a`, 0.185–0.745 s, CC0 1.0. [Sword Unsheathe by SecureSubset](https://freesound.org/people/SecureSubset/sounds/788532/)
- `public/kade-audio/draw-2.m4a`, 0.025–0.585 s, CC0 1.0. [Sword Unsheath by hushless](https://freesound.org/people/hushless/sounds/772113/)
- `public/kade-audio/draw-3.m4a`, 0.310–0.870 s, CC0 1.0. [Unsheathing a Katana Sword Blade SFX by Soup_UnderScore](https://freesound.org/people/Soup_UnderScore/sounds/708027/)
- `public/kade-audio/swing-1.m4a`, 0.145–0.565 s, CC0 1.0. [sword.1.ogg](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes)
- `public/kade-audio/swing-2.m4a`, 0.250–0.670 s, CC0 1.0. [sword.2.ogg](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes)
- `public/kade-audio/swing-3.m4a`, 0.045–0.465 s, CC0 1.0. [sword.4.ogg](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes)
- `public/kade-audio/guard-1.m4a`, 0.160–0.670 s, CC0 1.0. [Shield / sword hits.wav by PixelsphereStudios](https://freesound.org/people/PixelsphereStudios/sounds/182112/)
- `public/kade-audio/guard-2.m4a`, 1.425–1.935 s, CC0 1.0. [Shield / sword hits.wav by PixelsphereStudios](https://freesound.org/people/PixelsphereStudios/sounds/182112/)
- `public/kade-audio/guard-3.m4a`, 3.155–3.665 s, CC0 1.0. [Shield / sword hits.wav by PixelsphereStudios](https://freesound.org/people/PixelsphereStudios/sounds/182112/)
- `public/kade-audio/heavy-1.m4a`, 23.610–24.070 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/heavy-2.m4a`, 7.215–7.675 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/heavy-3.m4a`, 22.145–22.605 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/fall-1.m4a`, 0.845–1.305 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/fall-2.m4a`, 3.880–4.340 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/fall-3.m4a`, 17.180–17.640 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/body-1.m4a`, 47.690–48.150 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/body-2.m4a`, 31.220–31.680 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/body-3.m4a`, 25.385–25.845 s, CC0 1.0. [CLARKS Punch Hits body blows around the room.wav by cryanrautha](https://freesound.org/people/cryanrautha/sounds/369324/)
- `public/kade-audio/stone-1.m4a`, 0.025–0.380 s, CC0 1.0. [Sword drawn by colorsCrimsonTears](https://freesound.org/people/colorsCrimsonTears/sounds/545695/)
- `public/kade-audio/stone-2.m4a`, 18.700–19.170 s, CC0 1.0. [kettlebell on concrete rock stone metal drag impact.wav by rsellick](https://freesound.org/people/rsellick/sounds/545544/)
- `public/kade-audio/stone-3.m4a`, 32.080–32.550 s, CC0 1.0. [kettlebell concrete drag metal rock stone earth.wav by rsellick](https://freesound.org/people/rsellick/sounds/545562/)
- `public/kade-audio/warn-1.m4a`, 0.165–0.625 s, CC0 1.0. [Soft Male Vocal, Short Pained/Exhertion Groans - Vocal Efforts by salemaudio](https://freesound.org/people/salemaudio/sounds/803168/)
- `public/kade-audio/warn-2.m4a`, 3.020–3.480 s, CC0 1.0. [Soft Male Vocal, Short Pained/Exhertion Groans - Vocal Efforts by salemaudio](https://freesound.org/people/salemaudio/sounds/803168/)
- `public/kade-audio/warn-3.m4a`, 4.270–4.730 s, CC0 1.0. [Soft Male Vocal, Short Pained/Exhertion Groans - Vocal Efforts by salemaudio](https://freesound.org/people/salemaudio/sounds/803168/)
- `public/kade-audio/dodge-1.m4a`, 2.370–2.690 s, CC0 1.0. [Clothes movements (walking foley) by xkeril](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/dodge-2.m4a`, 11.360–11.680 s, CC0 1.0. [Clothes movements (walking foley) by xkeril](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/dodge-3.m4a`, 13.790–14.110 s, CC0 1.0. [Clothes movements (walking foley) by xkeril](https://freesound.org/people/xkeril/sounds/788342/)
- `public/kade-audio/bark-1.m4a`, 11.280–11.800 s, CC0 1.0. [Dog barks and growls in the garden sound effect by Garuda1982](https://freesound.org/people/Garuda1982/sounds/575434/)
- `public/kade-audio/bark-2.m4a`, 28.555–29.075 s, CC0 1.0. [Dog barks and growls in the garden sound effect by Garuda1982](https://freesound.org/people/Garuda1982/sounds/575434/)
- `public/kade-audio/bark-3.m4a`, 13.940–14.460 s, CC0 1.0. [Dog barks and growls in the garden sound effect by Garuda1982](https://freesound.org/people/Garuda1982/sounds/575434/)
- `public/kade-audio/bell-1.m4a`, 0.125–4.496 s, CC0 1.0. [BELL.wav by kgeshev](https://freesound.org/people/kgeshev/sounds/378799/)
- `public/kade-audio/crab-tile-1.m4a`, 0.015–0.585 s, CC0 1.0. [stones_01.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/crab-claw-1.m4a`, 0.020–0.371 s, CC0 1.0. [wood_slam_01.ogg](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- `public/kade-audio/crab-bubble-1.m4a`, 0.050–0.691 s, CC0 1.0. [bubble_01.ogg](https://opengameart.org/content/40-cc0-water-splash-slime-sfx)
- `public/kade-audio/notebook-1.m4a`, 0.040–0.530 s, CC0 1.0. [book_01.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/pickup-1.m4a`, 0.005–0.305 s, CC0 1.0. [item_misc_01.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/repair-1.m4a`, 0.000–0.308 s, CC0 1.0. [wood_hammer_01.ogg](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- `public/kade-audio/crab-tile-2.m4a`, 0.240–0.772 s, CC0 1.0. [stones_02.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/crab-claw-2.m4a`, 0.000–0.400 s, CC0 1.0. [wood_slam_02.ogg](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- `public/kade-audio/crab-bubble-2.m4a`, 0.040–0.355 s, CC0 1.0. [bubble_02.ogg](https://opengameart.org/content/40-cc0-water-splash-slime-sfx)
- `public/kade-audio/notebook-2.m4a`, 0.345–0.835 s, CC0 1.0. [book_02.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/pickup-2.m4a`, 0.000–0.300 s, CC0 1.0. [item_misc_02.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/repair-2.m4a`, 0.000–0.227 s, CC0 1.0. [wood_hammer_02.ogg](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- `public/kade-audio/crab-tile-3.m4a`, 0.110–0.680 s, CC0 1.0. [stones_03.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/crab-claw-3.m4a`, 0.010–0.410 s, CC0 1.0. [wood_slam_03.ogg](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- `public/kade-audio/crab-bubble-3.m4a`, 0.050–0.542 s, CC0 1.0. [bubble_03.ogg](https://opengameart.org/content/40-cc0-water-splash-slime-sfx)
- `public/kade-audio/notebook-3.m4a`, 0.040–0.530 s, CC0 1.0. [book_03.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/pickup-3.m4a`, 0.010–0.310 s, CC0 1.0. [item_misc_03.ogg](https://opengameart.org/content/80-cc0-rpg-sfx)
- `public/kade-audio/repair-3.m4a`, 0.015–0.368 s, CC0 1.0. [metal_hit_04.ogg](https://opengameart.org/content/100-cc0-metal-and-wood-sfx)
- `public/kade-audio/crab-step-1.m4a`, 0.260–1.190 s, CC0 1.0. [Stone heavy - Scraping concrete by Vrymaa](https://freesound.org/people/Vrymaa/sounds/802691/)
- `public/kade-audio/crab-step-2.m4a`, 0.045–0.975 s, CC0 1.0. [Low Stone Rubbing – Deep Rock Scrape by NikoletB](https://freesound.org/people/NikoletB/sounds/846434/)
- `public/kade-audio/crab-step-3.m4a`, 1.980–2.910 s, CC0 1.0. [Heavy Stone Scraping, Being Dragged by CheatinSloth](https://freesound.org/people/CheatinSloth/sounds/738784/)

- `public/kade-audio/music-explore-1.m4a`: original single-oud phrase using MG_NYC's edit of hammondman's oud A2 sample, CC0 1.0. [Oud_A2a.wav](https://freesound.org/people/MG_NYC/sounds/328871/)
- `public/kade-audio/music-explore-2.m4a`: original single-oud phrase using the same CC0 1.0 sample. [Oud_A2a.wav](https://freesound.org/people/MG_NYC/sounds/328871/)
- `public/kade-audio/music-explore-3.m4a`: original single-oud phrase using the same CC0 1.0 sample. [Oud_A2a.wav](https://freesound.org/people/MG_NYC/sounds/328871/)
- `public/kade-audio/music-ending.m4a`: original single-oud coda using the same CC0 1.0 sample. [Oud_A2a.wav](https://freesound.org/people/MG_NYC/sounds/328871/)
- `public/kade-audio/music-fight-1.m4a`: opening eight bars of Troubadeck 20 Long Lonely Road by Abstraction with a new rhythm played from cabled_mess’s CC0 frame drum sample. Both sources are CC0 1.0. [Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) · [Frame drum_oneshot_RAW_13.wav](https://freesound.org/people/cabled_mess/sounds/345636/)
- `public/kade-audio/music-fight-2.m4a`: opening eight bars of Troubadeck 23 Soldier's Lament by Abstraction with a new rhythm played from cabled_mess’s CC0 frame drum sample. Both sources are CC0 1.0. [Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) · [Frame drum_oneshot_RAW_13.wav](https://freesound.org/people/cabled_mess/sounds/345636/)
- `public/kade-audio/music-fight-3.m4a`: opening eight bars of Troubadeck 30 Bandit's Ballad by Abstraction with a new rhythm played from cabled_mess’s CC0 frame drum sample. Both sources are CC0 1.0. [Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) · [Frame drum_oneshot_RAW_13.wav](https://freesound.org/people/cabled_mess/sounds/345636/)
- `public/kade-audio/music-boss-1.m4a`: opening eight bars of Troubadeck 16 Cloak of Darkness by Abstraction with a new rhythm played from cabled_mess’s CC0 frame drum sample. Both sources are CC0 1.0. [Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) · [Frame drum_oneshot_RAW_13.wav](https://freesound.org/people/cabled_mess/sounds/345636/)
- `public/kade-audio/music-boss-2.m4a`: opening eight bars of Troubadeck 25 Deep Dark Sea by Abstraction with a new rhythm played from cabled_mess’s CC0 frame drum sample. Both sources are CC0 1.0. [Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) · [Frame drum_oneshot_RAW_13.wav](https://freesound.org/people/cabled_mess/sounds/345636/)
- `public/kade-audio/music-boss-3.m4a`: opening eight bars of Troubadeck 37 Weight of the Crown by Abstraction with a new rhythm played from cabled_mess’s CC0 frame drum sample. Both sources are CC0 1.0. [Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) · [Frame drum_oneshot_RAW_13.wav](https://freesound.org/people/cabled_mess/sounds/345636/)

To rebuild on the server, make an input directory with links to the read-only `fs-*` and `oga-*` folders in `~/kade-build/after-kade/free/sounds`. Place the CC0 Freesound previews for Swallow, Wading in Shallow Water, Clothes movements, and footstep Dog concreto in that directory as `supplement/393804.mp3`, `supplement/342932.mp3`, `supplement/788342.mp3`, `supplement/719668.mp3`, and the three action previews as `supplement/378799.mp3`, `supplement/369324.mp3`, and `supplement/545695.mp3`. Link the Music Loop Bundle’s `files` directory as `music` and run `~/kade-build/after-kade/bin/heavy python3 tools/assets/sound/score.py <input-dir>`. Then run `~/kade-build/after-kade/bin/heavy python3 tools/assets/sound/pack.py <input-dir> public/kade-audio` from the isolated build directory.

The packer trims, fades and normalizes the selected clips by group, measures AAC true peak after encoding, and enforces the 6 MB budget. Positional effects are mono and background beds are stereo. Raw inputs stay on the server.

### After Kade title image

- `public/after-kade/title.webp` is an original player-height capture of the game’s harbour, used until the live title renders. It uses the shipped assets credited above.
