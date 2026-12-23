# Hero implementation report

The hero package adds a single skinned WebGPU character, a reusable stride clock and a street-strip viewer. Game code outside `src/world/hero.ts` was left to the lead. [Integration and crowd instructions](README.md)

## Source and licences

- **Model and most motion** — Microsoft Rocketbox `Male_Adult_07` at revision `0943055db6ec570bcef9f2c8b41c9e5467c808f9`. “MIT License”, “Copyright (c) 2020 Microsoft”. The full notice travels with the output. [Rocketbox licence](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md)
- **Backward lower-body motion** — 100STYLE Neutral BW trimmed, retargeted, phase aligned and resampled. “The 100STYLE Dataset - Ian Mason”. Licensed under the “Creative Commons Attribution 4.0 International License”. The output includes attribution and a description of the edits. Neutral FW, FR, SW, ID and TR1 were downloaded and evaluated. [Author and licence](https://www.ianxmason.com/100style/) · [Archive](https://doi.org/10.5281/zenodo.8127870)
- **Other animation candidates reviewed** — CMU permits including its motion in commercially sold products and prohibits direct data resale. Quaternius Universal Animation Library lists “CC0 License”. The delivered action pack uses CMU. Quaternius was a licence and fit check. [CMU terms](https://mocap.cs.cmu.edu/) · [Quaternius terms](https://quaternius.com/packs/universalanimationlibrary.html)

The action capture notice credits the Carnegie Mellon University Motion Capture Database and NSF EIA-0196217. The action compiler uses skeletal excerpts from `02_05` for punches, `127_24` for the legs during the roll, and `125_06` for freestyle arm and leg motion. The authored pose tracks retain control of phase timing, world-space constraints and transition endpoints. [CMU conversion input](https://huggingface.co/datasets/codepawl/cmu-mocap-glb)

The near level is 7,588 triangles and the mid level is 2,991. Both share one skin and four TSL material instances. The four opaque head and body maps and the hair cutout are 2048 × 2048. Blender amplified fine detail already present in the normal maps. The glTF build separates eye triangles by skeletal weight and gives them their own highlight. Head and eye gaze, existing eyelid joints, breathing, skin highlights, warm grazing fill, hair anisotropy and textile sheen are implemented. The finished GLB is approximately 10 MiB.

## Motion

| Runtime gait | Target m/s | Source | Clip nominal m/s |
| --- | ---: | --- | ---: |
| Idle | 0 | Rocketbox `idle_2` | — |
| Walk | 1.45 | Rocketbox `walk_m` | 1.031 |
| Fast walk | 2.0 | Rocketbox `walk_hurried_m` | 1.486 |
| Jog | 3.2 | Rocketbox `run` | 3.189 |
| Run | 4.8 | Rocketbox `sprint` | 5.025 |
| Sprint | 6.8 | Rocketbox `sprint`, with a shorter stance and altered placement and lean | 5.025 |
| Backward | — | Neutral BW legs, Rocketbox walk upper body | 0.742 |
| Lateral | — | Walk cycle with lateral foot placement | — |

The blend samples adjacent gaits at a shared heel-strike phase, advances from actual ground speed, and clamps rate to 0.9–1.12. Stride adjustment moves the ankle touchdown and the swing trajectory. The solver applies two-bone correction and a pelvis reach adjustment. Brake-to-idle and alternating start feet use the phase and pose blend. Turning adds step phase at low speed and a delayed body lean when moving. The jump, landing, kerb and stumble states are procedural. Car transitions are based on the Rocketbox `sit_down` and `sit_stand_up` tracks.

## Named actions

| Action | Contact s | Playback |
| --- | ---: | --- |
| `punch_left`, `punch_right`, `punch_heavy` | 0.23 / 0.27 / 0.43 | One-shot, CMU body-relative limb motion mixed with authored poses |
| `kick`, `hit_front`, `hit_back` | 0.43 / 0.09 / 0.09 | One-shot |
| `knocked_down`, `get_up` | 0.72 / 0.43 | One-shot |
| `block`, `fight_idle` | 0.16 / 0.00 | Loop |
| `vault_low`, `climb_high` | 0.33 / 0.49 | One-shot, two-hand targets |
| `fall` | 0.00 | Loop |
| `land_hard`, `roll` | 0.12 / 0.28 | One-shot, roll legs use CMU |
| `car_open_door`, `car_get_in`, `car_close_door`, `car_get_out` | 0.36 / 0.79 / 0.63 / 0.81 | One-shot, left hand target |
| `car_drive` | 0.00 | Loop, seated steering IK |
| `pull_driver_out`, `being_pulled_out` | 0.42 / 0.43 | One-shot |
| `swim_idle`, `swim_forward`, `swim_fast` | 0.00 / 0.22 / 0.16 | Loop, both moving strokes use CMU |
| `climb_out_of_water` | 0.34 | One-shot, two-hand target |

The controller provides elapsed time, hand target and steering. Action root travel, combat outcomes, obstacle heights, seat placement and water depth depend on scene integration. High climb and water exit use authored poses. Door actions need validation against a car mesh.

## Visual review

I ran the WebGPU strip on the build server on port 5394. Initial render passes submitted draw calls, but headless Chromium did not composite the canvas. Reading back the WebGPU render target exposed a flipped source-texture convention and incorrect cloth colour. I corrected the UV image orientation and normal-map green channel. The first visible daylight review showed a readable coat, nape, face and boot contours. The normal map now keeps the jacket folds visible in evening side light.

I compared the side step poses to Muybridge's photographic animation for heel-first contact, knee extension and opposite arm swing. The first solver let the ankles travel with the moving root. Anchored touchdown, swing release, a shorter support window and pelvis reach correction materially reduced the measured drift. The gallop-like launch seen in the first side samples acquires clearer support intervals, though the faster gaits still visibly overshoot the planted foot. [Muybridge photographic sequence, public domain](https://commons.wikimedia.org/wiki/File:Muybridge_human_male_walking_animated.gif)

I used Trolle's daylight street photograph for cloth contours, relaxed shoulder position and hair silhouette. At 1 m the game character's hair clumps remain wider and smoother than the broken edge in the photograph. The wrinkles remain visibly shallower and some front frames turn the head further down than intended. I changed the upper-body source on the retargeted motion where shoulder axes produced misplaced hands. The photograph and animation are review references only. [Kristoffer Trolle photograph, CC BY 4.0](https://commons.wikimedia.org/wiki/File:Worker_walking_in_traffic,_Nanjing,_China.jpg)

## Server measurements

Flat-ground sequences ran at 120 simulation updates per second. For each complete stance, the measure records the greatest horizontal movement of the animated ankle from its touchdown position. This includes reach-limit error and excludes swing.

| Target m/s | Complete steps | Median mm per step | Worst mm per step | Mean script time |
| ---: | ---: | ---: | ---: | ---: |
| 1.45 | 12 | 0.0 | 0.0 | 0.0356 ms |
| 2.00 | 13 | 30.0 | 34.8 | 0.0234 ms |
| 3.20 | 19 | 0.0 | 1.9 | 0.0232 ms |
| 4.80 | 24 | 4.6 | 11.1 | 0.0228 ms |
| 6.80 | 24 | 28.9 | 32.5 | 0.0223 ms |

The final slow-strip server run reported WebGPU, an average of 0.0255 ms for gait updates and 0.0364 ms for the slowest action. It exercised each of the 26 named actions over 121 samples and checked contact times and finite ankle positions. The action review caught the inverted roll clipping below the floor. Increasing its pelvis height kept the body above the surface in the final mid-roll sample. Foot drift remains visible at fast walk and sprint. Measurements include the review loop overhead and exclude rendering and game simulation.

The asset build verified both triangle counts, four material slots and five 2048 px textures. TypeScript checks passed in the staged server project and the local workspace. During the tunnel outage, the lead authorized the local SwiftShader WebGPU check. Server tests resumed after reconnection.

## Remaining work

- Run and sprint share capture. A distinct sprint, captured fast lateral movement, authored left/right starts and stops, discrete 90° and 180° turns, and captured jump, kerb, stumble and tailored left-door recordings remain outstanding. Car door alignment, hand contact and timing need the live car rig.
- The existing hair cards, beard and eye geometry remain stylized. The eye highlight uses clearcoat and existing eyeballs. Separate cornea shells, tear lines and a new hair, collar, hand and boot geometry pass remain outstanding.
- The three-angle quarter-speed review and the night portrait were captured. Some headless readbacks showed only the street, so selected views were rerun. Continuous review across the full action library remains outstanding.
- On-machine M4 timing, the integrated controller, production shipping and project-wide asset registration remain unverified in this isolated implementation. The temporary CPU-only walk test averaged 0.0207 ms on the M4. It preceded the final CMU action mix and is a viewer sample without integrated world or physics cost.

## Close-up pass

The baseline at 0.8 m had a hard hairline and solid crown, broad eye highlights, and a uniform face sheen. At 2 m the shirt and jacket moved together. From the third-person camera at 4 m the coat hem and sleeves followed the skinned torso rigidly.

The packed revision has 22,758 near triangles and 5,099 far triangles with four primitives in each tier. It uses five atlases with a 2048 px maximum, and the shipping payload is 7,051,832 bytes. The joint order, names and inverse bind matrices matched the input on both tiers. The original motion library drives the same rig.

A staged city build reached gameplay with the packed hero in SwiftShader WebGPU. The review captures cover walk, run, jump, punch, climb, driving and swimming. An additional 15 Hz sequence covers a teleport, car-entry pose, visibility reset and LOD switch. All 26 named actions returned finite samples in the viewer. The MacBook Air M4 measured 0.024 ms mean per gait update on the baseline and 0.041 ms on the packed revision. The slowest gait and action means were 0.064 ms and 0.052 ms. These figures cover the hero update and exclude drawing and game simulation.

The author rates the result 6.5/10 against the supplied 4/10 baseline. Hair tips can still alias at the silhouette, the close-up expression range is narrow, and the gait retains its existing foot slip. The jacket uses pose-derived capsule bounds and small displacements, so the review checks representative poses and can miss intermittent intersections. SwiftShader captures leave hardware frame rate unmeasured.
