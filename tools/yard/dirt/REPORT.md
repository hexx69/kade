# Street dirt report

## Inventory

| Atlas | Size | Contents |
| --- | --- | --- |
| Paint | 1536 × 1024 | 14 tags, 8 throw-ups, 4 large pieces, 6 stencils and 4 council-grey overpaint patches |
| Paper | 1536 × 1536 | 14 original poster designs, 14 torn and 14 layered variants, 24 stickers and 5 shop notices |
| Wear | 1536 × 1536 | 4 oil, 4 tyre, 12 gum, 3 spilled drink, 3 damp, 5 leaf, 3 drain, 2 manhole surround, 2 strip repair, 3 square repair, 5 crack seal, 5 water streak, 4 rust, 4 salt, 3 soot and 3 brick repair marks. Three utility colours, four road symbols and the faded Wickwell Soap wall ad. |

The manifest records pixel rectangles, aspect-preserving widths and heights in metres, roughness and opacity. Each graphic family is reserved within 86 m of placement, including both component images in a layered poster. Wear variation reuses textures over a shorter span. The atlas check decoded each file, verified 180 rectangles, checked image size and transparent gutters, and rejected overlap and empty alpha. The final yard has 48 steam cards above two grates, nine windblown scraps, a 24-bird flock split across two pavement regions, one clothesline and two overhead cables. Wall and floor marks are lit and shadow-receiving. The tint multiplier and roughness apply to the decal material. Exact multiplication against the already rendered facade and guide normals from relief geometry would need a receiver material pass.

## Reference photographs

All 12 Commons thumbnails were downloaded and compared on a contact sheet. They serve as study material.

| Study | What the photograph showed |
| --- | --- |
| [Cortlandt Alley at night](https://commons.wikimedia.org/wiki/File:Cortlandt_Alley%2C_New_York-L1002108.jpg) | Very dense secondary stickers and paper around access points, with strong variation within the same bay |
| [Avenue A graffiti wall](https://commons.wikimedia.org/wiki/File:Avenue_A_graffiti_wall.jpg) | Wide throws occupy the lower masonry and follow its texture, with light handstyles above |
| [TriBeCa storefront graffiti](https://commons.wikimedia.org/wiki/File:NY_grafitti.JPG) | Thin, high-contrast paint across relatively clean storefront planes and sporadic old specks close to grade |
| [97 Orchard Street rear](https://commons.wikimedia.org/wiki/File:97_Orchard_Street_back_exterior.jpg) | Relatively clean brick fields between water paths, with stronger changes around the escape structure |
| [Lower East Side in October](https://commons.wikimedia.org/wiki/File:Lower_East_Side_October_2022_004.jpg) | Weathering breaks along ledges and wall hardware, with long clean sections |
| [Lower East Side in May](https://commons.wikimedia.org/wiki/File:Lower_East_Side_May_2022_101.jpg) | Local shadows and runoff darken narrow vertical seams |
| [Mott Street escapes](https://commons.wikimedia.org/wiki/File:Mott_street_fire_escapes.jpg) | Distinct dark bands under rails and irregular dry brick between |
| [The Corner Deli](https://commons.wikimedia.org/wiki/File:The_Corner_Deli_%2812669791534%29.jpg) | Small kerb and doorway accumulations, relatively clean wall above |
| [Manhattan pavement](https://commons.wikimedia.org/wiki/File:Pavement_%2826096648911%29.jpg) | Tar joins wander and locally thicken, and marking wear varies sharply across the join |
| [Bronx manhole](https://commons.wikimedia.org/wiki/File:NYC%26HRRR_Manhole_Cover.jpg) | Thin rust follows the rim, with a ragged pavement boundary |
| [Queens resurfacing](https://commons.wikimedia.org/wiki/File:169th_St_81st_Av_td_%282019-07-09%29_08.jpg) | Long cuts follow the work area and surface change appears across a broader band |
| [Lower Manhattan cracked asphalt](https://commons.wikimedia.org/wiki/File:Cracked_Asphalt_Street_Pavement_in_Lower_Manhattan%2C_New_York_City_%28MV-NYC-0009%29.jpg) | Old cuts, broken marking paint and pavement shade share space at different scales |

## Comparison rounds

1. On the first low-sun wall, fence and road captures, the shutter was nearly black because one base-texture upload failed. The fence posters read like arranged flyers, one room notice appeared in nearby variations, and the runoff art had evenly periodic stripes. The street sample repeated its large crack tile. The paintings, road arrow and notices faced the expected direction. I replaced the bad shutter test texture input, recut the four grey patches, added broken variable-length runoff, branched the crack seal, and gave repairs irregular edges.
2. In the second capture the shutter ribs and paint were readable. The road arrow had no obvious quad edge at the sampled angles, and the poster typography read upright. The room notices could still recur through composite variants, and the plain proxy birds were conspicuous, especially when one passed immediately in front of the near camera. I added cross-variant identity tracking, lowered and staggered the paper cluster, eased the steam billboards, rebuilt the fixture with a less regular road surface, added shadowing and replaced the birds and washing with reduced CC0 models. The flight path now initially moves away from the nearest position and settles beyond the launch point.

At playing distance the ghost ad is legible, and pasted paper sits slightly too proud of rough backing when viewed edge-on. The reference images still show finer residue around repaired seams, more buildup on rails and gutters, and more variation in residue directly above the kerb. The sample's night mode approximates wet roughness and blue fill. The approval-block rainy shot needs the project's weather, contact shadows, practical lights and final composition. Gutter litter repeats along a short interval. The flock has procedural wing and head motion without collision or a rigged walk cycle. Still captures do not establish absence of flicker.

## Runtime evidence

`pnpm check` passed. The production yard bundle built with `vite.yard.config.ts`. The recorded remote shots were 1280 × 800. Chrome identified `ANGLE (NVIDIA, Vulkan 1.4.312 (NVIDIA NVIDIA GeForce RTX 4070 SUPER (0x00002783)), NVIDIA)`. It emitted `A valid external Instance reference no longer exists` and selected Three's WebGL2 backend. No graphics work ran on the Mac. These are hardware-rendered photo comparisons and script measurements. The WebGPU shader and integrated approval scene remain separate gates.

| Production fixture | Draws added | Triangles added | Graphics payload estimate | Update mean | Update p95 | Update max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Round 1, 528 samples | 8 | 11,626 | 33.61 MB | 0.022 ms | 0.030 ms | 3.315 ms |
| Round 2, 382 samples | 8 | 11,626 | 33.61 MB | 0.024 ms | 0.045 ms | 1.465 ms |

Draw and triangle deltas were taken from Three's counters with the dressing visible and hidden. The graphics figure is the uploaded geometry, instance buffers and estimated RGBA mip allocation. The mean and p95 cover the dirt update only. The observed maxima exceed 0.5 ms, so the per-frame ceiling has not been demonstrated. The final capture retry stopped at the build-host SSH tunnel with `websocket: bad handshake`. The final prop and material revision is built and has no fresh GPU measurement. The final asset reductions contain 1,100 triangles per pigeon and 1,750 per clothesline. The final yard's estimated submission for all meshes and model textures is under 30,000 triangles and 40 MB before shadow passes and driver overhead.

For placement and publication, see [README.md](README.md). The lead needs to expose the authored surface and attachment anchors before integration. The assembly stays beside the working game path.
