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

**Free sources only. The owner does not pay for assets (no Envato, no paid versions of packs).** Licence CC0, or CC BY with credit. A name is not proof: look at the picture, the file and the licence. Skip characters from other games and films and anything that looks ripped.

1. Already on the server, read only: `~/kade-build/after-kade/free/`, picture sheets in `_sheets/`. All CC0 on the pack page or in the licence file, except the monsters kit, whose free version states no clear licence: do not use it.
2. Poly Haven (CC0, no account): scans and detailed props.
3. MakeHuman packs (CC0 or CC BY): clothes and hair that fit our body.
4. More from itch.io: `python3 -I itch.py author:pack-name:Standard` in `~/kade-build/after-kade/` (source: `tools/assets/itch.py`). It takes only files offered free.
5. Sketchfab, CC0 or CC BY: needs a free login, so ask the lead.

| Where | Use |
|---|---|
| Hero and guard actions | universal-animation-library, -2 (Quaternius): sword A, B, C, combos, heavy, dash, block, shield, knockback, roll, slide, 1 m climb, swim, crouch, push, chop wood, carry, throw, kneel and fix, open chest, sit, lean on a rail, death. 65 bones, retarget to ours |
| Plain walk and run of the heroes | Recorded people (100STYLE, CMU) stay first choice; the library walk is a game walk |
| More people, horse, fox, bird movements | free/mesh2motion (CC0 art): about 200 human clips (turns, ladder, ledge, dodge, bow, spear, fishing, rope), 14 horse, 21 fox (a start for the dog), 9 bird |
| Recorded people | ACCAD Open Motion Project (CC BY 3.0, credit): walks, runs, turns, martial arts. CMU as ready FBX: itch.io rancidmilk (may ship in a game, not be sold as data). Not allowed: Mixamo raw files, LaFAN1, Bandai Namco |
| Quay town | medieval-village-megakit: 176 parts (walls, arches, doors, windows, tiled roofs, stairs, balconies, ivy). Leave out timber framing: our town is stone and plaster |
| Workshop, market, houses | fantasy-props-megakit: 94 props (anvil, grindstone, barrels, crates, cart stall, rope, chain, books, scrolls, bags, candles, chandelier, bucket, keys) |
| Plants | stylized-nature-megakit: petals, flowers, grass, dead trees, stepping stones. Its trees and rocks are too toy-like next to our scans: use Poly Haven for those |
| Townspeople, guards | modular-character-outfits-fantasy, universal-base-characters: clothes and hair for people seen from 5 m or more. Heroes need finer work |
| Farm animals | lowpoly-animated-animals: very simple, use for movement and far away only |
| Music | music-loop-bundle (Tallbeard, CC0): 360 files. "Troubadeck" is the medieval-sounding part. Somebody must listen before one is chosen |
| Cliffs, rocks | Poly Haven coastal_cliff_*, coast_rocks_*, rock_face_* |
| Boats, castle | Poly Haven dutch_ship_*, ship_pinnace, modular_fort_01, large_castle_door, large_iron_gate, modular_wooden_pier, cannon_01 |
| Workshop today | Poly Haven bench_vice_01, drill_press_01, metal_tool_chest, desk_lamp_arm_01, vintage_oil_lamp |
| Olive, cypress, crossbow, shield (login) | Sketchfab 6328df8a0f214143a880a72b86db2ab4, 249d8cb553a8469e9d645713f8e96ed1, 0368b8111f5e4731beb025cd625b48a2, b6aeee50315a437fa261d20ad0e39aae |

The packs are smooth and simple. Straight from the box they look like a toy town. Each piece gets broken edges, uneven stones, dirt and our ink before it counts.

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
| **Goal for tall grass** | The owner's film "Kevin" (Juneit, his own work): a closed field, about 300 stalks per m², nearly one colour, dark depths, light tips, no outline per blade. Script: `~/kade-build/after-kade/beach/kevin/` on the server | Baked clumps near, cards further, painted ground far away. If it is too slow: a smaller field, never a thinner one | |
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
