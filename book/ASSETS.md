# Making things look right

## The road of every asset

1. **Sheet.** Astra draws front, side, back and a detail in the style of `lab/concepts/`. Check anatomy, function, no real writing.
2. **Form.** Blender. Start from something true: a scan, a measured body, a skeleton with real proportions. Match the sheet's silhouette from three sides; overlay at half strength.
3. **Detail model.** Folds, cracks, carving, muscles, in real geometry. Millions of triangles are fine here.
4. **Game model.** Budget below, three levels, clean bending at joints.
5. **Drawing.** Bake from the detail model: edges, hollows and folds become ink lines. Add Astra's drawn sheet by projection. Tone goes to one grey channel, colour stays flat.
6. **Life.** Skeleton, weights, cloth, hair, blinking.
7. **In the game**, in the region's light, from 3 m and 15 m, moving. Score it as in START.md.

A shape straight from a script (sphere, tube, smooth box) ends at step 2.

| Kind | Triangles near / middle / far | Drawn texture |
|---|---|---|
| Hero | 60k / 20k / 4k | 2048 body, 2048 head, 1024 cloth |
| Named enemy, villain | 50k / 15k / 3k | 2048 ×2 |
| Common enemy, person | 18k / 6k / 1k | 1024 ×2, shared |
| Hound, horse | 25k / 8k / 1.5k | 2048 |
| Building piece | 4k / 800 / 100 | Shared sheet |
| Small object | 1.5k / 300 / - | Shared sheet |
| Tree | 12k / 2k / flat card | Shared leaves |

Textures as KTX2, models with meshopt. The hero may be 6 MB, a region 60 MB.

## Ready-made first (owner's rule, 25 December 2026)

Before you model anything, look at what already exists, decide where each piece can serve, then change it: proportions, parts, wear, and always our ink tone map. Build from zero only what cannot be found: Kade's and Halvar's faces, the time machine, the monsters, the carved face.

Order: 1. Poly Haven (CC0, no account). 2. MakeHuman packs (CC0 or CC BY, fit our body). 3. Sketchfab, CC0 or CC BY only (download needs the owner's login). 4. Envato (needs the owner's login and plan).

A name is not proof. Look at the picture, the file types and the licence. Skip branded goods, characters from other games and films, and anything that looks ripped, whatever its licence label says.

Envato items by PixelSquid360 are pictures, not models. TurboSquid, KitBash3D and BITGEM items there are real models. The Envato licence does not allow passing on the source files, and this repository is public. So Envato files, also changed ones, never enter git: they stay on the server under `~/kade-build/after-kade/licensed/` and only go into the built game. Read the licence text in the owner's account before the first use; it has not been read in full yet.

| Where | Envato, https://app.envato.com/search/3d/ + id | Else |
|---|---|---|
| Kade's jacket | 80ba2646-0c27-4c0d-8543-aebb7183a3ec (fbx, gltf, 20k) | Sketchfab 588fedde7a0a4c5e8a9c6986fb110947 |
| Kade's trousers | 653c1df6-fa3b-44c5-b271-6aa44bba2de1 (fbx, gltf, 40k) | Sketchfab 3b54687837684dfea0552291c0ab88bc |
| Kade's boots | 09bc1646-2d00-4ab1-8e8a-3d9099966433 (fbx, gltf, 51k) | |
| Halvar's body clothes | 4ed21e22-3cf3-40cd-869b-729dd6aef7a2 (fbx, 12k), 013e29c7-ec67-46da-b9f9-ddff2aa7ba3b (obj, 12k) | |
| Halvar's shield | 92106850-e220-4cf9-8b89-18f8ec8f2229 (fbx, gltf, 4.5k) | Sketchfab b6aeee50315a437fa261d20ad0e39aae |
| Guards, townspeople | 85f59c9b-e872-4842-bcee-a324d9b621f2 (fbx), 95f41c83-d596-49b4-8e70-12a8ff1aca2d (obj) | |
| Hound, third pass: body shape | a709a3d5-c8d0-47fd-af1d-d1f933d50d77, 0b937c92-4c21-4c48-9c83-027b16e474b5 (obj, 11k), our skeleton | |
| Horse, goat, gull | ad6a989f-4672-4045-82be-bfc604dbb8a5 (obj, no skeleton), 801b9b0b-396b-4c90-b466-5013230319e3 (obj), ae486e1a-44e4-4b0d-8f6a-5ea7af61916f (fbx) | Quaternius (CC0, simple shapes, animated) for the movement |
| Cliffs | d92cfbf1-317d-4ba1-9f7d-3ee70ccf2924, 0f050a77-c05d-4466-809c-331e777a2fde, 42531eaa-99e5-4fa1-a7b9-bb154d7f7557 (scans, over 1M) | Poly Haven coastal_cliff_*, coast_rocks_* (in use) |
| Stairs, arch | 5e8cbf9a-7d7a-4275-b11f-c40cffce8ffc, b2195821-ce7a-4f60-bb64-6fb5f959c8aa, d7844239-c153-42c6-abcb-52f6d908c442 (obj) | Sketchfab 0c2cf3f7048343368d14e2c798721abd |
| Town wall, castle parts | 2b4db8c2-552a-4da2-b06b-34b2d557f1fd, 0d260454-3dd8-4d6c-b632-7f3211d8296b (fbx) | Poly Haven modular_fort_01, large_castle_door, large_iron_gate |
| Boats | a94fe801-296d-4e6e-8cb0-fda3fb20fa38 (obj), 3adc33ba-f878-49b3-b566-75c469693b5d (fbx) | Poly Haven dutch_ship_*, ship_pinnace |
| Market, harbour | f90a8f9e-971d-44e0-8803-aa4e0b9f4d00, fb296010-347b-4a58-8897-bae774271b6b (fbx) | Poly Haven barrels, crates, baskets, vases, modular_wooden_pier |
| Workshop today | 517da1a8-77dc-434d-a06a-0f971644dc89 (fbx) | Poly Haven bench_vice_01, drill_press_01, metal_tool_chest, desk_lamp_arm_01, vintage_oil_lamp |
| Olive, cypress, pine | | Sketchfab 6328df8a0f214143a880a72b86db2ab4, 249d8cb553a8469e9d645713f8e96ed1; Poly Haven pine_tree_01, island_tree_*, shrub_*, grass_* |
| Hand cannon, cannon | 5e165eed-a3f4-4116-9654-314dacc1a762 (obj, 6k; flintlock, too modern as it is) | Poly Haven cannon_01 |
| Crossbow | | Sketchfab 0368b8111f5e4731beb025cd625b48a2 |

## People

- Body from a real human base (MPFB2, CC0), then changed: 7.5 heads tall, asymmetry, real shoulders, weight on one leg.
- Faces: from a real head, never from an invented pretty one. Start from a photographed or scanned person with a free licence, or a detailed anatomical base changed by measured photographs. Uneven eyes and brows, real nose, pores, lines, a scar with a reason. The owner rejected a drawn woman because the face looked artificial: smooth skin, perfect symmetry and a model's stare are faults. Drawn sheet from Astra projected from front and both sides, blended by hand in the texture. Eyes are separate, wet highlight as one white dot, lids with thickness. At least 20 face shapes for speech and feeling.
- Hair as groups of strands (cards with drawn strokes) with a solid core under them. Braids get bones.
- Clothes are separate layers with thickness and seams. The body under them is removed.
- Kade: thin, stooped, tired eyes, stubble, creased work jacket, no sword. Halvar: broad, 1.86 m, broken nose, grey-blond beard with strands, mail with drawn rings, leather, worn russet cloak, dented round shield. His silhouette must be told from Kade's at 60 m.
- The cloak: 14 × 20 points simulated on the hero, cheap bones on others. It must never pass through legs.
- Test poses before accepting: run, crouch, arms up, turned head, sitting. No cracks at shoulders, hips, elbows.

Start from `Athena` (owner's Juneit work, MPFB2 body on our skeleton) for the method, not for the look: her skirt cuts through the legs when running and her face loses its drawing in the game.

## The hound

Goal: `lab/concepts/hound.jpg`. Shoulder height 66 cm, body as long as tall, chest reaches the elbow, muzzle half of the head, hock clearly visible. Real dog skeleton, about 45 bones: spine 7, neck 4, tail 8, each leg 5, ears 2 each, jaw. Reference for form: photographs of sighthounds and the greyhound statue scans on threedscans.com (check the terms of each scan before using any geometry). Fur is drawn strokes in the texture, short fringe cards only at tail and ears.

Gaits are different movements, not one played faster: walk (four beats, 1.2 m/s), trot (diagonal pairs, 3 m/s), gallop (with a moment in the air, 11 m/s). Also sit, lie, shake, sniff, point, bark, look up at the hero. The head and ears act at all times.

No usable free animated hound was found on 25 December 2026. Build it. A second look must answer "what animal is this?" from a picture without being told.

## How people move

Why the city walk looked wrong: the recorded walk was made for 1.10 m/s with 1.32 m per two steps. The game moved at 1.5 m/s and stretched the step to 1.57 m. Legs reached for ground they were never recorded reaching.

- Speed follows the recording, never the other way round. Walk 1.35-1.45, jog 3.0, run 5.2 m/s, each from a take recorded near that speed; at most 8 % faster or slower.
- Real takes for start (left and right foot), stop, turn 90 and 180 on the spot, turning while walking, stairs up and down, slopes. These matter more than the walk itself.
- Sources: 100STYLE (CC BY 4.0, credit Ian Mason), CMU, already used in the project. Choose by looking: natural shoulders, arms that swing from the shoulder, head steady.
- Feet: planted foot may slip 1 cm at most. Knees never fully straight. Hips move sideways 3-4 cm over the standing leg.
- On top: breathing, looking at interesting things, leaning into turns, hand on wall or rail.
- Judge from the side at walking speed, 10 s, next to a video of a person. The owner has the last word.

Fight moves: hand-keyed in Blender from a pose sheet, three strong poses per attack (wind-up, contact, end), weapon tip path drawn and checked as a clean arc.

## Stone and sea

- Cut stone: blocks with own edges, 3 versions, chips at corners. Joints are ink. See the detail table in LOOK.md.
- Cliffs: vertical slabs, overhangs, deep black cracks, ledges with plants. From five hand-shaped rocks turned and scaled, not noise.
- Carving: Astra's flat ornament sheets turned into relief. Rich at gates, capitals, armour; bare walls between.
- Sea: moving height for the swell, drawn sheets for the small waves, foam lines where the depth is small, a wake behind hulls.

## Things that live and grow

The world must move when nobody touches it. Everything below shares one wind: a direction and gusts that travel across the land, so grass, trees, cloaks, sails and birds agree.

| What | How it looks | How it is made | Limit in view |
|---|---|---|---|
| **Grass** | Clumps with a lit side and an ink root, 4 kinds per region: short, tall seed heads, dry, reed | Real curved blades near (3 to 7 points), in clumps, thinner with distance, one drawn colour on the ground beyond 60 m. Bends away from feet, lies down where someone fought | 60k blades, 1 draw per kind |
| **Flowers** | Recognisable species: bougainvillea, poppy, thyme, sea squill, white lily, asphodel | Petals as bent shapes, 3 stages from bud to faded; petals fall and drift into corners | 4k |
| **Trees** | Olive with twisted trunk, cypress, pine leaning with the wind, fig, plane tree; 3 of each | Trunk and main branches sculpted; leaves as drawn clusters in layers; crown moves slowly, twigs quickly | 60 near |
| **Birds** | Gulls, swallows, pigeons, crows, heron, hawk | Real wing beat, glide, land, fold. Gulls ride the wind at the cliff, swallows hunt low at dusk, all rise after a loud noise and return | 80 |
| **Ground animals** | Goats, cats, hens, lizards, donkeys, crabs, horses, hounds | Skeleton, own gaits, a day: graze, shade, sleep. Goats climb where players would like to | 12 full |
| **Insects** | Bees at flowers, butterflies, dragonflies, moths at lamps | Tiny instanced shapes | 200 |
| **Sea life** | Shoals from the quay, dolphins far out, octopus in shallow water | Instanced shoal | 300 |
| **Small motion** | Washing, nets, ropes, smoke, dust in light, falling leaves, water dripping | One shader for all hanging things | |

Each kind is made with the same road as above: sheet, form, detail, game model. First one perfect kind, then the next. A cypress that is a cone of leaves, as in the first proof, is a 4.

## Rights

Every source gets a line in `docs/ASSETS.md` before it enters the repository: what, who, link, licence, changed how. Allowed: own work, CC0, CC BY with credit, MIT. Not allowed: non-commercial, no-derivatives, unclear, ripped from games. The owner's reference pictures are for looking only and never enter the repository.
