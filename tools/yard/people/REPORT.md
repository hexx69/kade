# Rocketbox people delivery

The 14 avatar GLBs and the motion library are in `public/yard/people/`. Use the [WebGPU daylight review page](http://localhost:5190/tools/yard/people/view.html) to reproduce the poses below.

> MIT License  
> Copyright (c) 2020 Microsoft

The license and copyright notice are included in the output folder. The cast and clip paths are recorded in `sources.json` at the pinned revision. [Rocketbox license](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md)

## Avatar files

| File | Rocketbox avatar | Near triangles | Far triangles | MB |
| --- | --- | ---: | ---: | ---: |
| woman_1.glb | Female_Adult_01 | 8,732 | 2,989 | 2.71 |
| woman_2.glb | Female_Adult_04 | 9,284 | 2,984 | 2.78 |
| woman_3.glb | Female_Adult_08 | 8,276 | 2,996 | 2.84 |
| woman_4.glb | Female_Adult_11 | 8,896 | 2,975 | 2.80 |
| woman_5.glb | Female_Adult_14 | 8,724 | 2,991 | 3.67 |
| woman_6.glb | Business_Female_04 | 8,270 | 2,987 | 2.13 |
| woman_7.glb | Construction_Female_01 | 8,662 | 2,996 | 1.92 |
| man_1.glb | Male_Adult_05 | 7,836 | 2,984 | 3.32 |
| man_2.glb | Male_Adult_08 | 7,364 | 2,990 | 2.77 |
| man_3.glb | Male_Adult_12 | 6,722 | 2,995 | 1.85 |
| man_4.glb | Male_Adult_18 | 6,434 | 2,997 | 1.55 |
| man_5.glb | Business_Male_04 | 7,326 | 2,990 | 1.68 |
| man_6.glb | Construction_Male_02 | 8,152 | 2,992 | 1.88 |
| player.glb | Male_Adult_04 | 8,684 | 2,983 | 2.95 |
| motions.glb | Shared skeleton and clips | 0 | 0 | 7.34 |

All avatars share 80 named skin joints and stand 1.73–1.84 m tall. The near mesh and the far mesh bind to the same skin. The GLBs include JPEG color, normal and roughness textures up to 1024 × 1024, with double-sided PNG cutouts for the opacity materials.

## Clips

| Clip | Seconds | Loops | Nominal m/s | Median contact speed error (m/s) |
| --- | ---: | --- | ---: | ---: |
| idle_1 | 2.733 | Yes | — | — |
| idle_2 | 10.000 | Yes | — | — |
| walk_f | 1.200 | Yes | 1.196 | 0.040 |
| walk_m | 1.200 | Yes | 1.031 | 0.086 |
| run | 0.733 | Yes | 3.189 | 0.044 |
| sprint | 0.600 | Yes | 5.025 | 0.346 |
| talk_1 | 35.567 | Yes | — | — |
| talk_2 | 27.500 | Yes | — | — |
| phone | 37.600 | Yes | — | — |
| sit | 12.700 | Yes | — | — |
| turn_l | 2.333 | One shot | — | — |
| turn_r | 2.167 | One shot | — | — |

Speeds come from the median backward speed of the player rig’s toe markers during low contact. The contact speed varies during each stance, especially in `sprint`. Vertical root samples retain airborne phases and lift poses whose soles would intersect the floor. Across the 14 near meshes at 30 Hz, the largest remaining penetration was 0.8 mm in idle, 1.1 cm in `walk_f`, 0.8 cm in `walk_m`, 1.2 cm in `run`, and 1.6 cm in `sprint`.

## Picture review

| Capture | Pose | What I saw |
| --- | --- | --- |
| 1–3 | Idle at 0.30 s, front, side, back | Front view confirmed +Z facing. Boots met the pads. The back and side views showed intact ponytails, jackets, and helmets. |
| 4–6 | Walk at 0.43 s, front, side, back | A support shoe stayed close to the pad while the other lifted. Hands kept their shape. Trouser cuffs and boot heels deformed with the stride. |
| 7–9 | Run at 0.27 s, front, side, back | Bent elbows and the lifted rear foot read correctly from all three directions. The forward shoes approached contact. No exploded skinning, missing materials, or blank eyes were apparent in these views. |
| 10–11 | Side views of `walk_f` at 0.76 s and run at 0.12 s | Both gait phases had readable weight transfer. The fitted skirt on `woman_4` still bends stiffly on the lead leg. |
| 12–13 | Close front views of `woman_3` in idle and the player in run | Iris and skin detail remained readable with subdued highlights. The player’s curl cards still show hard bands on close inspection. |
| 14 | Far mesh, side walk | All 14 far meshes articulated. Replacing `woman_5` with the cardigan and trousers removed the skirt tear from the earlier far capture. Fine hair and shoe contours are softer at this level. |
| 15–17 | Side sit, front phone, front left turn | The seated pose held and both hands kept their shape. The phone gesture and turn read correctly. The props are separate from the motion library. |

The first capture round had the floor edge-on, so I tilted the review camera and added single-person views. I compared the cast with the Rocketbox reference renders, changed the cast to broaden the age and skin-tone range, and softened the player’s hair normals. The floor correction cut the worst run penetration from about 3.2 cm to 1.2 cm. The project requires temporary captures to be deleted after visual inspection.

## Open items

- Rocketbox’s published FBX motion index had no jump clip. The two turns are one-shots. Loop endpoints match at 30 Hz, while the talk and phone seam transitions have only been checked at the data level.
- The player’s close-up hair still shows overlapping card bands. The remaining fitted skirt has no cloth simulation. Small ground-contact offsets remain on the shared rig, and the sprint has measurable stance speed variation.
- This pass exercised the standalone development viewer in Chrome WebGPU and ran `pnpm check`. The integrated game, production build, and performance budgets remain unverified.
- The project-wide asset register needs entries for the newly used professions and clips. The pinned source manifest and the complete MIT notice accompany the delivery within the assigned directories.
