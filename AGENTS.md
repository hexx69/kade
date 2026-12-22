# Project Kade (working title): rules for every agent

**Current goal: `docs/BLOCK.md`. It overrides everything else. Read it first.**
Then read this file, `docs/VISION.md` (the target, and how work is judged), `docs/REVIEW.md` (what counts as proof), `docs/ENGINE.md` and `docs/ART.md`, before writing code. Read `docs/PLAN.md` for the game itself. `docs/SYSTEMS.md` maps every system and its phase; phase A comes first; the lead opens the next phase. `docs/KITS.md`, `docs/BODY.md` and `docs/AUDIO.md` say how variety, bodies and sound work.

**What this is:** an original, cinematic open-world action game that runs in a browser tab, on our own engine. One city,
two eras (2026 and 2226), one story. The bar is "runs smoothly on a 16 GB M4 Mac" first, "looks stunning" second, and
both are required.

## Hard rules
1. **Contract first.** `src/shared/contract.ts` is the only definition of shared memory, ids and message shapes. Rust gets
   it through `pnpm gen` (writes `crates/sim/src/contract.rs`). Never copy a number by hand; never edit generated files.
   Contract changes are made by the lead only. If you need one, say so in your report.
2. **Stay in your directories.** Your brief lists them. Do not edit anything else.
3. **No work on the main thread** beyond input, DOM UI and starting workers.
4. **No allocation in per-frame code**, in JS or Rust: no object/array literals, closures, string keys or `subarray` per
   draw or per entity. Preallocate and reuse.
5. **No synchronous pipeline creation after loading.** Use `create*PipelineAsync`, and warm everything up on the load screen.
6. **Never build Rust on the Mac** (disk is nearly full). Use `pnpm sim`, which builds on the server.
   On the server touch only `~/kade-build`. It is a shared machine: no sudo, no docker, nothing outside that folder.
7. **Few dependencies.** Runtime npm dependencies: none. Rust: `rapier3d`, `glam` and tiny helpers only.
8. **Original work only.** No Rockstar code, assets, names or data, and nothing from leaked or decompiled sources.
   No third-party asset without a licence allowing commercial use, recorded in `docs/ASSETS.md`.
10. **Never leave the shared checkout broken.** Others run it all the time. Build new things beside the working path and connect them only
    when `pnpm check` passes and "/" still starts. Optional parts that fail are skipped with a warning.
9. **Report honestly.** Say what you ran and what it printed. "Typechecks" is not "works". List what is unfinished.

## Commands
- `pnpm gen`: contract.ts -> contract.rs
- `pnpm sim`: sync the crate to the server, test, build wasm, copy it to `public/sim.wasm`
- `pnpm check`: TypeScript check
- `pnpm dev` / `pnpm build`

## Conventions
Metres, seconds, radians. Right-handed, +Y up; yaw 0 looks down -Z, positive yaw turns left. Quaternions are xyzw.
Depth is reversed-Z (near = 1, far = 0). Colours are linear until the final pass. Matrices are column-major.
Comments explain why, not what.

## Checking your work in a browser
Run `pnpm dev --port <your port>` in the background, then
`node scripts/shot.mjs http://localhost:<port>/<page> /tmp/kade-<name>.png --wait 8000 --eval '<js>'`
It prints page and worker errors and saves a screenshot from this Mac's real GPU. Read the PNG and look at it critically.
**One GPU user at a time:** start every browser run as `scripts/gpu.sh <your name> node scripts/shot.mjs ...`. It waits until the GPU is free. Keep runs short and grouped;
the queue is first come, first served. A series of long runs takes the lock **once per run**, never for the whole series, so that others get their turn in between.
Stop your server when done, and delete your screenshots.
