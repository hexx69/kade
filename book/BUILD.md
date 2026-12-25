# Engine and maps

## Target

A 16 GB MacBook Air M4, no fan, in Chrome or Safari, for an hour. 60 frames a second. Quality adapts by lowering render size first, never by dropping frames.

The machine slows itself when it gets warm, so the budget is for a warm Mac, not for the first minute.

| Limit | Value |
|---|---|
| Frame | 16.6 ms: graphics 11, game code 4, reserve 1.6 |
| Longest single hitch while playing | 25 ms |
| Draw calls, shadows included | 250 |
| Triangles, shadows included | 1.5 million |
| Materials in one region | 14 |
| Shadow map | One sun. 2048 near, redrawn each frame; 2048 far, redrawn when the player has moved 10 m |
| Render size | 1.0 to 1.5 × screen points, moves in steps of .1, no more than once every 2 s |
| Graphics memory | 700 MB |
| First playable moment | 35 MB downloaded, 12 s on a 25 Mbit line |
| Next area | 15 MB, starts 60 m before it is needed |
| Characters near the player | 12 full, 30 simple |

These are our own limits, set before measuring on the Mac. The first job of stage 1 is to measure and correct them. The first proof used 46 to 72 draws and 0.9 to 1.6 million triangles, already at the edge for triangles: rock and leaves must get cheaper far away.

The browser must have WebGPU. Safari has it from version 26. WebGL is only a fallback with a notice; the test server sometimes falls back, so check the log line before trusting a measurement.

## Rules for code

- New game in `src/kade/`, new page `kade.html`. Import from `src/world` only what the reuse table lists. Copy it over and clean it; do not drag the city along.
- Fixed simulation step of 1/60 s, drawing in between is interpolated. Input is read once per frame and turned into commands (`move`, `light`, `dodge`...). The game only reads commands. This keeps recording, tests and later multiplayer possible.
- Order per step: input, AI decisions (spread over 6 frames), movement, physics, hits, reactions, world events, camera, sound.
- No memory allocated per frame. All materials compile behind the loading screen. The number of lights never changes: dim them.
- Everything a designer would tune sits in `src/kade/data/*.json`: attacks, enemies, recipes, scenes, colours.
- Many copies of one thing: `InstancedMesh`. On WebGPU `BatchedMesh` does not cut draws, so do not rely on it. Merge still things per 32 m tile and material.
- One file, one job, under 400 lines.
- Tests cover rules (damage, parry windows, recipes, saves). They never stand in for looking.

## Keep from the city

| Keep, cleaned | Why |
|---|---|
| Rapier setup, capsule movement, vaulting (`physics.ts`, parts of `player.ts`) | Works, tested |
| Save slots, key binding, controller, settings (`src/ui`) | Works |
| Streaming idea, packing, loaders (`streaming.ts`, `tools/ship.mjs`) | Works |
| Witness, search and chase logic (`police.ts`, `incidents.ts`) | Becomes how guards notice and hunt |
| Daily life of residents (`residents.ts`) | Becomes the people of the Quay |
| Remote test scripts | Needed |

Drop: city, cars, traffic, shops, sky, all materials, both hero models, the dog, generated footsteps.

## How a map is built

Never start with detail. Each step is a separate board item and must be played before the next begins.

1. **One sentence.** What does the player feel and do here?
2. **Paper plan.** Top view with sizes in metres: start, goal, landmark, two routes, one secret, fight spaces, rest place. `book/maps/<area>.svg`
3. **Grey boxes.** Real sizes, real collision, no art. Walk it. Time it.
4. **Views.** Fix five camera spots that must look like a picture. Everything else serves them.
5. **Big shapes.** Cliff, buildings, sea, sky, sun direction. Compare with the goal picture as silhouettes.
6. **Kit.** Pieces that snap to a 0.5 m grid: steps, walls, arches, columns, edges, paving. At least three versions of anything seen more than ten times.
7. **Dressing.** Things people used: rope, jars, nets, chairs. Every object has a reason to be there.
8. **Life.** Two people with a routine, one ground animal, birds, insects, wind in everything that hangs or grows.
9. **Speed.** Measure at the five views and on the fastest route through.

Spacing: a landmark always in sight. Something to notice every 15 m, to do every 40 m, to fight or solve every 90 m. A fight space is 12 to 18 m wide with two exits and one height change. After every fight, a quiet view.

Sizes for a 1.75 m hero:

| Thing | Metres |
|---|---|
| Step | .16 high, .32 deep |
| Doorway | 1.2 × 2.3 |
| Path for two | 2.4 |
| Vault / climb / too high | 1.1 / 2.4 / over 3.2 |
| Jump across, running | 4.0 |
| Camera | 3.2 behind, 1.7 high, .45 to the right |
| Ceiling where the camera must work | 3.4 |

Area sizes: the Quay terrace of stage 1 is 40 × 60 m, the whole Quay of stage 3 is 160 × 200 m, later regions about 500 × 500 m. Grow only when the smaller one is approved.

An area is one JSON file: `pieces` (kit name, place, turn, variant), `collision`, `views`, `spawns`, `triggers`, `sounds`. Cut into 32 m tiles. Three levels: full to 40 m, simple to 140 m, silhouette beyond.
