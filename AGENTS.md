# Rules for everyone who works on this game, people and agents

An original open-world city game that runs in a browser tab: three.js (WebGPU, TSL) and Rapier physics. Aim: it looks like a real street, and it runs smoothly on a 16 GB MacBook Air M4.

## Where things are
- `index.html`, `src/world/world.ts`: the page and the part that puts everything together
- `src/world/city.ts`: the map (a small plan) and the rules that fill it. Add a block by changing `plan`
- `src/world/kit.ts`, `catalog.ts`: every reusable piece, its size, weight and levels of detail
- `src/world/surfaces.ts`, `melt.ts`: materials. Few materials, shared by many things: each one costs loading time
- `src/world/sky.ts`, `air/`: sun, sky, haze, shadows, lamps, signs. One track of numbers per hour drives all of it
- `src/world/physics.ts`, `cars.ts`, `traffic.ts`, `player.ts`, `people.ts`, `shed.ts`, `voices.ts`, `sound.ts`: what moves and speaks
- `tools/assets/`: how the houses, cars, people, furniture and dirt are made. `tools/ship.mjs` collects what the game loads into `public/city/`
- `raw/`: source assets, on the maker's machine only, not in git

## Rules
1. Judge by looking: at eye level, from places a player can reach, by day, in the evening and at night, next to photographs of real streets.
2. Never test on a machine somebody is working on. Use `scripts/remote.sh` with `KADE_BUILD_HOST`.
3. Original work or properly licensed work only. No code, assets, names or maps from other games. Record every asset in `docs/ASSETS.md`.
4. Nothing is allocated per frame. No new material without need. Loading must show what it is doing.
5. Say what you ran and what it showed. List what is unfinished.

## Commands
`pnpm dev`, `pnpm check`, `pnpm build`, `pnpm ship` (after changing raw assets)

Units are metres, seconds, radians. Y is up, x runs east, z runs south. Comments explain why, not what.

Use the [KADE cinematics skill](.agents/skills/kade-cinematics/SKILL.md) for engine integration, world state, character, motion, street asset and visual design work. Check its connected gameplay requirements when implementing or reviewing delegated work.

## Coordination and interface work

The lead coordinates implementation through Qwen3.8 Max on the free route, gives each worker a narrow task, reviews the actual diff and integrates and verifies the result. Keep at most two Qwen requests in flight across the account. Report capacity or provider failures and any work the lead had to complete directly. A child completion without the requested files does not count as delivery.

Use the [KADE UI skill](.agents/skills/kade-ui/SKILL.md) for interface changes. The [screen gallery](public/ui/index.html) contains review fixtures. Wire changes into the live game under src/ui and check the player input path separately before calling a screen shipped.
