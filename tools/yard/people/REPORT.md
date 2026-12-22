# Rocketbox people, round two

Eight adults and 23 additional in-place clips are in the [people asset folder](/Users/zex/.t3/scratch/2026-12-21-https-chatgpt-com-share-6b2997be-393c0bd9/public/yard/people). The 12 original animation tracks and their existing metadata values matched the previous delivery exactly. All 35 clips now have tags. The new crowd has two mesh levels, 80 skin joints, +Z forward, and textures capped at 512 × 512. The replacement player uses textures up to 1024 × 1024.

Only individual files from the pinned Microsoft Rocketbox revision were used. The included MIT notice attributes Microsoft, copyright 2020. [Source revision and license](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md)

## Files

| File | Rocketbox source | Appearance | Near triangles | Far triangles | Bytes |
| --- | --- | --- | ---: | ---: | ---: |
| `woman_8.glb` | Female_Adult_13 | Older, short blond hair and a dark vest | 8,708 | 2,997 | 1,227,704 |
| `woman_9.glb` | Female_Adult_03 | Purple sleeveless summer top | 9,208 | 2,997 | 1,295,044 |
| `woman_10.glb` | Sports_Female_02 | Athletic tank and track trousers | 8,580 | 2,997 | 1,140,832 |
| `woman_11.glb` | Business_Female_02 | Glasses and a burgundy business jacket | 8,640 | 2,988 | 1,396,212 |
| `man_7.glb` | Male_Adult_03 | Older, grey hair and a sport coat | 7,200 | 2,994 | 1,107,236 |
| `man_8.glb` | Male_Adult_01 | Polo and khaki shorts | 7,440 | 2,997 | 1,180,368 |
| `man_9.glb` | Male_Adult_20 | Broad build and a brown hoodie | 7,120 | 2,996 | 841,300 |
| `man_10.glb` | Business_Male_02 | Navy suit and tie | 7,448 | 2,995 | 1,040,244 |
| `player.glb` | Male_Adult_07 | Short tapered hair, casual jacket and open shirt | 7,588 | 2,991 | 2,465,500 |
| `motions.glb` | — | Shared skeleton and 35 clips | — | — | 14,618,156 |
| `motions.json` | — | Clip timing, speeds and tags | — | — | 7,246 |
| `people.json` | — | Avatar catalog | — | — | 3,695 |
| `ROCKETBOX-LICENSE.md` | — | MIT license notice | — | — | 1,066 |

## Clips

All clips have 30 keys per second and zero horizontal root translation. A dash indicates that ground speed is inapplicable. Walking speeds are measured from low toe markers during backward contact on the reference rig, with the contact sample count and median absolute deviation in the metadata.

| Clip | Seconds | Loops | Speed (m/s) | Tags |
| --- | ---: | --- | ---: | --- |
| `idle_1` | 2.733 | Yes | — | idle |
| `idle_2` | 10.000 | Yes | — | idle |
| `walk_f` | 1.200 | Yes | 1.196 | walk, woman |
| `walk_m` | 1.200 | Yes | 1.031 | walk, man |
| `run` | 0.733 | Yes | 3.189 | run |
| `sprint` | 0.600 | Yes | 5.025 | run, sprint |
| `talk_1` | 35.567 | Yes | — | talk |
| `talk_2` | 27.500 | Yes | — | talk |
| `phone` | 37.600 | Yes | — | idle, phone |
| `sit` | 12.700 | Yes | — | sit |
| `turn_l` | 2.333 | No | — | turn |
| `turn_r` | 2.167 | No | — | turn |
| `walk_relaxed_f` | 1.400 | Yes | 0.874 | walk, woman, relaxed |
| `walk_hurried_f` | 1.033 | Yes | 1.595 | walk, woman, hurried |
| `walk_confident_f` | 1.200 | Yes | 1.101 | walk, woman, confident |
| `walk_relaxed_m` | 1.567 | Yes | 0.685 | walk, man, relaxed |
| `walk_hurried_m` | 1.067 | Yes | 1.486 | walk, man, hurried |
| `walk_slow_m` | 1.467 | Yes | 0.804 | walk, man, slow |
| `idle_look_around` | 4.467 | No | — | idle, look |
| `idle_watch` | 4.400 | No | — | idle, watch |
| `idle_shift_weight` | 6.667 | No | — | idle, shift |
| `idle_stretch` | 6.633 | No | — | idle, stretch |
| `idle_hands_on_hips` | 2.400 | Yes | — | idle, hands-on-hips |
| `talk_excited` | 9.400 | Yes | — | talk, excited |
| `talk_arguing` | 6.900 | Yes | — | talk, angry |
| `talk_listen` | 3.700 | No | — | talk, listen, nod |
| `talk_laugh` | 3.400 | No | — | talk, laugh |
| `react_wave` | 3.400 | No | — | react, greeting |
| `react_point` | 7.900 | No | — | react, point |
| `react_angry` | 4.900 | No | — | react, angry |
| `react_shrug` | 3.433 | No | — | react, shrug |
| `sit_relaxed` | 36.400 | Yes | — | sit, relaxed |
| `sit_look_around` | 7.167 | Yes | — | sit, look |
| `sit_down` | 2.900 | No | — | sit, transition |
| `sit_stand_up` | 2.500 | No | — | sit, transition |

## Review

- I viewed each of the 23 new clips in Chrome WebGPU through `view.html`, with `woman_3` and `man_3` from front and side at the start, midpoint and end. For loops the last view was one sample before the wrap. Limbs held their shape in those samples. Every loop's final pose exactly matches its first across the exported tracks. Continuous foot locking in gameplay remains unverified.
- At 30 Hz the closest sole on the two review actors was within 7 mm below to 11 mm above the floor across the six walks. In `sit_relaxed`, the woman's shoes lift by up to 35 mm during the leg extension. The seated transitions need a seat aligned to the pose and can slide horizontally because the exported root stays in place.
- I compared the new cast against the Rocketbox reference renders, then inspected front views of the near meshes and side walking views of the far meshes. The eight look distinct in dress and silhouette. The far meshes simplify shoe, hair and accessory contours.
- I chose `Male_Adult_07` after comparing it with `Male_Adult_06`, whose layered hair showed bands at the front and rear. At 2.9 m from behind, the short hair and nape read cleanly and the jacket collar stays against the neck. At 1 m from the front, the ears and open collar remain readable. Individual tips at the top of the hair are jagged and the face has a fixed expression.

## Dropped or missing

- Dropped the arms-crossed candidates. The sampled neutral take kept its arms at its sides and the second candidate's apparent crossover came from turning. The shrug, watch, pointing, and angry-gesture candidates were replaced by clearer takes. The crouch candidates read as deliberate squats.
- The pinned FBX index and the reviewed alternatives yielded no suitable smoking, supported leaning, startle or flinch, cower, fall or lying down, ground recovery, stumble, push reaction, or jump. There was no confirmed sad or phone walk. The six walks cover relaxed, hurried, confident and slow.
- The pack is ready for the crowd to select these new names. `src/world/people.ts` currently chooses from fixed clip and cast lists. The new clips and eight crowd looks are visible in the review page. The player replacement uses the existing asset path. Entries for the new sources are recorded in `sources.json`. The project-wide register and signed-off performance and integration gates are pending outside this asset pass.

## Checks run

- `pnpm check` exited 0 and printed `$ tsc --noEmit`. The asset check matched all 12 original animation sample streams and metadata fields, validated the 23 additions and confirmed shared skins, texture caps, 30 Hz sampling, zero horizontal root travel and matching pose endpoints for loops.
- Three final locked viewer runs reported `{"ready":true,"backend":"WebGPU"}`. I inspected 276 clip poses across both actors and angles, two cast views and the two specified player views.
- The temporary Vite production build included `index.html` and `world.html` and reported `✓ built` with the large-chunk advisory. Production `/` rendered the title screen. The production daylight `world.html?few` smoke rendered the replacement player and reported `{"ready":true,"webgpu":true,"clips":35,"player":"player"}`. Its console reported a missing favicon and a Three.js shadow-mode fallback. The default block uses its own streamed pack path. The production check covered startup and the direct people loader.
- Temporary sources, staging files and captures were removed after review. The development server is still running on port 5190.

---

# Round one delivery (historical)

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
