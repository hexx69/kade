# Start here

AFTER KADE (working title) is a third-person action adventure that runs in a browser tab. It replaces the city game. The city stays untouched on `main` and on the live site until the owner approves the new first area.

This book lets one worker, with no lead, pick up the next piece and finish it properly.

| File | Answers |
|---|---|
| [STORY.md](STORY.md) | What the world is, who lives in it, villains, chapters, tone |
| [LOOK.md](LOOK.md) | How every picture must look, and how that is done in real time |
| [BUILD.md](BUILD.md) | Engine, speed limits, how a map is built |
| [FIGHT.md](FIGHT.md) | Fighting, enemies, bosses, dying |
| [SYSTEMS.md](SYSTEMS.md) | Growth, making things, boats, water, dragons, cutscenes, animals, saves, screens, sound |
| [SOUND.md](SOUND.md) | The six steps for sound, how to go on after a stop, allowed sources |
| [NOW.md](NOW.md) | The running work list: what comes next, who accepts it, how to go on after a stop |
| [COMBAT-PLAN.md](COMBAT-PLAN.md) | How fights are built from paths and physics, sword strokes, deaths, how enemies are introduced |
| [VERSUS.md](VERSUS.md) | Fighting styles, 1 v 1, 1 v 2 and 2 v 2, on one machine and far away |
| [ASSETS.md](ASSETS.md) | How models, faces, animals, movement and textures are made and accepted |
| `../board/board.json` | The checklist. The only place that says what is done |

## The loop

1. Open `board/board.json`. Take the first item in the lowest open stage with `status: "todo"` whose `needs` are all `done`. An item in `look` counts as open.
2. Claim it: set `status: "doing"` and `by` to your exact model name; the owner reads it on the page to see which limit is being used. One item per worker. Never touch files another `doing` item lists.
3. Read the book chapter named in `book`, then the item's `done` line. That line is the contract. If it cannot be met, write why in `note`, set `todo` again and take the next item. Never lower the bar quietly.
4. Look at the goal picture in `goal` before starting and again before finishing.
5. Build it. Smallest version that meets the line, in the real game, reachable by a player.
6. Prove it (below). Put the picture in `board/img/<id>.jpg`, 760 px wide, under 120 KB.
7. Score it with the table below. Under 8: keep working. Two tries without a better score: stop, write what blocks it, ask for a different worker.
8. Set `status: "look"`, `now` to the score, `note` to one plain sentence. Run `node board/build.mjs`. Commit on branch `after-kade`.
9. Only the owner sets `done`. A stage opens when every item of the stage before it is `done`. Work inside the open stage may continue while items wait.

## Score

Start at 0 and add up. No picture or recording means no score.

| Points | Question |
|---|---|
| 0-3 | Next to the goal picture at the same size: same shapes, same light, same amount of detail? |
| 0-2 | Does it read instantly as what it is, at 3 m, at 15 m, and as a black silhouette? |
| 0-2 | In motion for 10 s in the real game: no sliding, popping, flicker, holes or stretched skin? |
| 0-2 | Does it work when interrupted, hit, reloaded, and at every hour of its region? |
| 0-1 | Within its speed limit from BUILD.md, measured? |

The maker's own score counts for nothing until a different model has looked at the same pictures and agreed within one point. The lower score wins.

## Proof

- Pictures from the player's camera, at 1920 × 1080, on the server: `KADE_BUILD_HOST=<server> lab/shoot.sh build <view>`. Never test on the owner's Mac. Close-ups alone do not count.
- Movement and fighting: a recording of at least 10 s, and six frames from it viewed as pictures.
- Sound: someone who can hear must listen. A model that cannot hear says so and leaves the item in `look`.
- Speed: the server's card is far stronger than the target. Only a reading from the MacBook Air counts as proof of speed. Until then write "not measured on the Mac".
- Say what failed. A passing test does not make something look good.

## Who does what

| Work | Worker | Why |
|---|---|---|
| All heavy work: rendering, fighting, movement, people, animals, places, bosses | Codex, GPT-6.2 Sol, medium or high | Owner's decision, 25 December 2026 |
| A single added detail or a small, clear addition | Claude Sonnet, medium | Owner's decision, 25 December 2026 |
| Small: data files, small props, tests, clean-up | Claude Haiku, low | Cheap and quick |
| Concept sheets, drawn textures, faces, ornament | Codex, GPT-6.3 Astra, low, built-in image tool | Draws the ink style; ten sheets on 25 December 2026 |
| Drafts of lines and signs; simple props with the tested helpers and its own error messages in a loop | Gemma 4 12B on the server | Free. Never in one shot: 0 of 8 scripts ran that way on 25 December 2026. A second trial with self-correction hung for 12 minutes and blocked the card, so give every request a 120 s limit and hold the lock per request only |
| Rendering, baking, packing | Blender on the server, processor only, up to four jobs, `nice`, 8 threads each | 32 threads, 31 GB memory, shared with other people |
| Second look | A different model from the maker | See score |

The graphics card does one thing at a time: game pictures, or Gemma (8.7 of 12.3 GB), or voices. Take `~/kade-build/audio/studio/gpu.lock` with `flock` first. Write only inside `~/kade-build`.

Pictures go to workers as file paths, never pasted. A long thread full of pasted pictures broke Codex once. One item, one fresh session.

**Nobody gives up quietly.** A worker keeps going until the `done` line is met: it looks at its own picture, names the three worst faults, fixes them, looks again. After six rounds without a better score the item moves one row up in this table, with the pictures and the list of what was tried. From Sol it goes to the owner.

Workers in a separate checkout do not edit `board/board.json`: they report id, score, note and picture path, and whoever merges writes the line. `PLAN.html` is built from it and is not in git.

`raw/` (source textures, old models, sounds) is not in git either. It lies in the main checkout: `/Users/zex/.t3/scratch/2026-12-21-https-chatgpt-com-share-6b2997be-393c0bd9/raw`. Read only.

The Mac's disk filled up completely on 25 December 2026. Each worker keeps under 300 MB on it, works on the server, and removes its own test copies when done.

## Shared packages

A linked `node_modules` belongs to the main checkout. `pnpm check` and `pnpm build` may silently reinstall through the link and break it for everybody. Use `npm_config_verify_deps_before_run=false pnpm check`, or call `node_modules/.bin/tsc --noEmit` and `node_modules/.bin/vite build` directly.

## Server rule: memory

The account on the server has 3 GB of memory for everything, and the tunnel that carries our connection lives in it. On 25 December 2026 six of our jobs at once filled it, the tunnel froze and nobody could log in for two hours. So:

- Start every Blender, bake or browser job with `~/kade-build/after-kade/bin/heavy <command>`. It runs one job at a time for all workers, caps memory at 2 GB and stops the job after 40 minutes (`HEAVY_SECONDS=…` to change).
- Never start heavy jobs in parallel, never without `heavy`. Lower texture and mesh sizes until a job fits.
- Before you end or when a command is cut off: check that no job of yours still runs. Stop only your own.

## Stop and ask the owner

Anything that costs money, publishing over the live city, changing the story's main idea, the public name, making the repository public, uploading the owner's pictures to a new service, or deleting source files.

## Never

- Characters, names, maps, logos, story or assets from another game, film or comic. Learn how something works, then make our own.
- Real scripts or religious text as decoration. Text in the sky appears only in an entrance (SYSTEMS.md), never as wallpaper. Signs are worn copies of Kade's labels in an invented alphabet.
- Rebuilding an owner's reference picture. Ask why it is good (light, detail, mood, scale), then use that for our own story.
- A smooth default 3D shape as a finished asset. A toy where the book says animal or person.
- "Done" without a picture. A score for something nobody looked at.
