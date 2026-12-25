# The look

A printed ink illustration you can walk around in. Goal pictures: `lab/concepts/`. First real-time proof: `lab/ink.ts`, pictures on the board.

## Rules

1. **Two lights.** The sun, hard. Everything it misses is ink. Shadows are shapes, nearly black, with a few scratched lines inside. No soft grey.
2. **Detail is drawn, not noisy.** Cracks, joints, folds and grooves are ink lines that follow the form. No photo textures, no speckle, no glossy surfaces.
3. **Few colours.** Each region has one sky colour, one ground colour, ink, and one accent. The hero's red works against all of them.
4. **Big quiet areas.** Sky, sea, sand and lit walls stay calm so that carving, faces and enemies can be busy. Two thirds quiet, one third rich.
5. **Lines have a job.** Thick around silhouettes (2 px at 1080p), thinner inside, none on the sky. They fade with distance and never shimmer.
6. **Scale.** Every view has something enormous far away and something small and living nearby.
7. **Red leads the eye.** Halvar's cloak, Kade's shop rag, the strokes of an attack, flowers. Used on at most 3 % of a picture.
8. **Machine light** is flat cold white with a hard edge, not a glowing haze. Seen rarely.

9. **Contrast first.** Squint at the picture: one light shape against dark, or one dark against light, must carry it. Hero and enemy always stand against the opposite tone.
10. **Not the drawings' colours.** The owner finds the concept sheets' colour artificial: too saturated, too even, everything equally sharp. Use them for shape. In the game: sky and red about 15 % less saturated than the sheets, warm and cool stone mixed, dirt, faded paint, far things paler. Saturation, contrast and grain are three sliders in one file, so they can be tuned late.

## Detail: why the first proof looked generic

Every surface near the player needs four sizes of detail at once. The first proof had one.

| Size | Stone floor | Sand | Water | Wall |
|---|---|---|---|---|
| 5-20 m | Worn path to the door, sunken corner | Dunes with sharp crests and slip faces | Swell, wind lanes, dark over deep water | Leaning, patched, buttress, stairs |
| 1-3 m | Slabs of different sizes, broken, replaced | Ripples that split and join, tracks | Waves with a lit back and an ink front | Blocks, missing block, arch, bench |
| 10-50 cm | Cracks, chipped edges, grass and thyme in the joints | Shells, bones, dry tufts, half-buried rope | Foam lines round every rock and hull | Chips, iron clamp, moss, stain under a drain |
| 1-5 cm | Drawn strokes along the stone's grain, ants, petals | Grains drawn on the crest | Short strokes, glints | Tool marks, scratches |

Test: cut any 300 × 300 px piece out of the lower half of a 1080p picture. It must show at least three sizes, and it must be clear what it is. Quiet areas keep the small strokes, only lighter.

- Big and medium sizes are **real shapes** that throw ink shadows, not texture.
- Small sizes are **drawn sheets** from Astra, three different ones per material, mixed by a slow mask so that no repeat shows within 20 m.
- Where two things meet (wall and floor, rock and sea, sand and ship) there is always something: grass, sand drift, foam, pebbles, a shadow line.

## Regions

| Region | Sky | Lit ground | Shadow | Accent | Sun |
|---|---|---|---|---|---|
| Quay | `#1c58b2` to `#0b3596`, sea `#0d3296` / `#04103f` | `#f0e4d8` | `#141713` | bougainvillea `#e8261f` | High, from the left |
| Dry Sea | `#23467f` to `#0f2348` | `#f1e4cb` | `#101a30` | rust `#b5532e` on ships and cloth | Low, long shadows |
| Low Bell | `#1b2c38` to `#0b1119` | slate `#5b7386` | `#0a0d12` | sun disc `#a94646`, brass `#a98450` | Behind the player |
| The Oath | `#26222a`, stars | snow `#e9d9cc`, rock `#8b8378` | `#1a1414` | bronze `#c9a05c` | Low, warm, from one side |
| Below | `#0b2a2c` to `#041012` | `#b9c4b4` | `#041012` | brass `#c9a05c`, lamp light | Shafts from above |
| Workshop | rain on dark windows `#1a2430` | concrete `#8f949a` | `#0c0f14` | warm lamp `#f0b45c`, warning red | One lamp, one window |

Hours: each region has day, evening and night. Same rules, own colour rows. Change colour tables, never add lights.

## How it is made in real time

Per object, two extra outputs besides light: `albedo` (flat colour, and a drawn tone in alpha) and `shape` (view normal, and hatching in alpha). One final pass then does the printing:

1. Light under .10-.17 becomes ink; the rest becomes lit colour times the drawn tone.
2. Half light gets engraver's lines. They sit on the surface, and their spacing doubles with distance, so they keep their width on screen.
3. Outlines come from bends in depth and in the normals. Farther means thinner.
4. Paper grain, stronger on the sky.
5. Edges smoothed last.

Not used: ambient occlusion, reflections, bloom, volumetric fog, temporal smoothing. They cost the most on the Mac and fight the style. This is why the style should run faster than the city did.

Drawn tone textures are made two ways: `lab/bake.py` turns scanned relief into engraving (rock, stone, sand); anything with a design (carving, faces, cloth borders, doors) is drawn by Astra as a flat sheet and projected onto the model in Blender.

## Known faults of the first proof (25 December 2026)

- Shadow areas are too even; they need larger pure black shapes and fewer regular scratches.
- Hatching on small props looks machine-made. Follow the form: along a column's grooves, across a cloth fold.
- Floor stains repeat. Needs drawn paving with cracks and grass in the joints.
- Rock is lumpy. Needs vertical cliff structure.
- Outlines are the same width everywhere.
- The figure is the old city model with a placeholder cloak.
