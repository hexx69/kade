# Rules for everyone who works on this game, people and agents

This branch holds the new game, **After Kade** (working title): a third-person action adventure in a browser tab, drawn like a printed ink illustration. three.js (WebGPU, TSL) and Rapier. Target machine: a 16 GB MacBook Air M4.

**Read [book/START.md](book/START.md) first.** It says how to take the next piece, how to prove it and when to stop. The checklist is `board/board.json`; nothing else says what is done.

1. Judge by looking, from the player's camera, next to the goal picture.
2. Never test on a machine somebody is working on. Use the server (`lab/shoot.sh`, `scripts/remote.sh`, with `KADE_BUILD_HOST`).
3. Own or properly licensed work only. Record every source in `docs/ASSETS.md`.
4. Say what you ran, what it showed and what is unfinished. Never "done" without a picture.
5. Commit on `after-kade`. Only the lead pushes, after playing the build (when the lead is away, the acting lead: see "Without the lead" in book/NOW.md): `main` publishes https://kade-one.vercel.app at once. `/` opens the new game (`/kade.html`), the city is `/?city=1`. No script may pass 1 MB: the build stops (`CHUNK_LIMIT` in vite.config.ts); put data into files.

Units are metres, seconds, radians. Y is up. Comments explain why, not what.

The old city game (`src/world`, `docs/`, `.agents/skills/`) stays as it is and is only a source of parts listed in [book/BUILD.md](book/BUILD.md).

Commands: `pnpm dev`, `pnpm check`, `pnpm build`, `node board/build.mjs`.
