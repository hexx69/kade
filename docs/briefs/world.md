# Brief: world

You own the world generator, streaming worker and game shell of KADE, an original cinematic browser open-world game. Project root: /Users/zex/.t3/scratch/2026-12-21-https-chatgpt-com-share-6b2997be-393c0bd9
Read AGENTS.md, docs/ENGINE.md, docs/PLAN.md, src/shared/contract.ts and src/shared/assets.ts first. The current goal is a free-roam SANDBOX: the user will walk around, look closely and say what is off. Story mode comes later. Three other agents work at the same time in the same checkout: sim (crates/sim, src/sim), renderer (src/render), assets (tools/assets, public/packs). You connect to them only through the contract.

YOUR FILES ONLY: index.html, src/main.ts, src/ui/**, src/stream/**, world-test.html, and public/ except sim.wasm and packs/. Do the work yourself, no subagents. No runtime dependencies. Port 5182. Do not commit; the lead commits.

An earlier agent wrote about 2,300 lines in src/stream (city layout, 2026 and 2226 dressing, diner, spawn, checks, debug view). Review critically, keep what is good, fix the type errors, finish. src/main.ts, index.html and src/ui do not exist yet. Contract version is now 2.

A. World (src/stream/gen), deterministic per seed and chunk, same streets and footprints in both eras, dressing by era mask.
- 2026: run-down rainy night city; 4-12 storey buildings with real architectural structure (bases, bays, recessed windows, cornices, ledges, fire escapes, awnings, parapets, roof clutter), shopfronts, neon, lamps, parked cars, street furniture, cables, alleys, and the diner landmark at spawn.
- 2226: the same footprints grown into 40-150 m stepped, asymmetrical towers, walkways, pipes, holograms, hovering traffic, the diner surviving as a shrine squeezed between towers.
- Compose for street-level cinematography: silhouettes, depth, focal points, pools of light and darkness, believable real-world dimensions. Avoid the look of plain boxes: break up every large surface, vary plots and heights, no visible repetition along a street. No coplanar overlaps.
- Place asset-pack models by name from the public/packs/index.json catalogue when available (props, vehicles, street furniture), each with a built-in-mesh fallback, so the city improves as packs arrive. See assets.ts.
- Colliders for everything a person can bump into, era-correct; pavement walk graph aligned across chunk borders; 10-25 lights per chunk per era in physically sensible places, tied to visible sources; 600-2,000 instances per chunk.
B. src/stream/worker.ts: nearest-first loading, hysteresis, time slicing, ChunkSource interface so chunks can later come from packs, safe spawn on the pavement facing a strong view.
C. src/main.ts: feature checks with friendly messages, shared buffers, workers, routing with transferables, focus updates, pack loading by manifest after the first view (never blocking start), resize with a capped output of about 1080p-equivalent on high, pausing on hidden tabs, fatal errors. Expose `globalThis.kade` { stats(), snapshot(), press(name), look(dx, dy), move(x, y, ms), teleport is not needed } for automated tests.
D. Input per contract: pointer lock, WASD, Shift, C, Space, right mouse aim, left mouse shoot, F shove, R ragdoll, Q or Tab era switch, V free fly camera, Esc pause; gamepad; basic touch.
E. UI in plain DOM/CSS, cinematic and restrained: loading screen with real progress that goes straight into SANDBOX (story mode listed as "later"), era caption on switching, crosshair only when aiming, pause menu with controls and quality, F3 performance overlay. Sandbox panel (backquote key): sliders for crowd, rain, fog, bounce, exposure; debug view picker; era; and "Mark a problem" (key M): saves a note with position, camera, era, settings and stats to a list the user can copy as text, so they can tell us exactly what looks off. No external fonts.
F. Synthesised WebAudio layer from first click: rain, city rumble, per-era tone, footsteps, impacts, shots, era switch, from snapshot events.

Keep a Node check script in src/stream/gen: 9x9 chunks for several seeds; determinism, no NaN, valid ids, unit quaternions, connected walk graph with aligned borders, spawn clear of colliders, counts in range, ms per chunk.

Once src/render/worker.ts and src/sim/worker.ts with public/sim.wasm exist, run the full game with scripts/shot.mjs in both eras from several viewpoints, judge it like an art director and improve the composition. If they are not ready, test alone and say so. `pnpm check` must pass for your files. The Mac has about 6 GB of disk; stop your servers and clean up.

Finish with a report under 350 words: what works and how you tested it, counts and timings, what is unfinished or looks weak, any contract problem.
