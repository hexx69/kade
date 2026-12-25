# Sound: the work plan

Owner, 25 December 2026: "the audio also needs to be worked upon heavily". Today every sound is made by code in `src/kade/fight/sound.ts`: beeps and hiss, no recordings, no steps, no sea, no music. This plan is written so that any worker can stop after any step and another can go on from the last commit.

## How to go on after a stop

1. Read the table below. The first step that is not `done` is yours. `git log --grep "Sound step"` shows what is committed.
2. One step = one commit, subject `Sound step N: ...`, with its row changed to `done` in the same commit. Half a step stays on the branch as `Sound step N, unfinished: what is missing`.
3. Never start step N+1 with step N unfinished. The game must build, pass its tests and be playable after every commit.
4. Out of credits is not a reason to skip the checks: a step without its check is not done, it waits.

| Step | What | State | Commit |
|---|---|---|---|
| 1 | Choose and pack recordings, sound engine | done | Sound step 1: ship the mixer and first recordings |
| 2 | Places: sea, wind, gulls, harbour, meadow, under water | unfinished | Mixer and recordings built. Capture and eight-place level check pending. |
| 3 | Footsteps and cloth | todo | |
| 4 | Fights, bell, crab, dog | todo | |
| 5 | Music | todo | |
| 6 | Listening page for the owner, final check | todo | |

## Material

On the build server, read only: `~/kade-build/after-kade/free/sounds/` (OpenGameArt packs `oga-*`, Freesound `fs-*`) and `~/kade-build/after-kade/free/music-loop-bundle/files` (360 loops). `sources.json` in `sounds/` lists page, title and licence of each file; `fetch_audio.log` lists what failed. All CC0. If a sound is missing, look for it on Freesound with the CC0 filter or OpenGameArt and add it to the list.

Not allowed: Sonniss GDC bundles (the raw files may not be passed on, and this repository is public), anything "no copyright" without a real licence, AI-made packs, non-commercial or share-alike licences, sounds from games or films.

A title is not proof. Freesound search returns wrong matches: check length, loudness, spectrum and silence of each file, and drop recordings with speech, cars, aircraft or music in them. You cannot hear: say so, and give the owner the choice where it matters (step 6).

## Step 1: engine and files

- New folder `src/kade/sound/`. Move the job out of `fight/sound.ts`; keep its cue list (`cue()` in `fight/state.ts`) as the way the game asks for a sound.
- Buses: places, steps, action, music, one master with the compressor that exists. One volume slider stays; add a second one for music in the menu, next to it, saved the same way.
- Files: mono for things with a place, stereo for places and music. Trimmed, no clicks at the ends, loudness set per group with ffmpeg `loudnorm`, true peak under -1 dB. Format that plays in Chrome and Safari: AAC in m4a, or Opus with an m4a second choice.
- Total at most 6 MB, of which at most 1.5 MB before Play. The rest loads after the game has started. A missing file is silent, never an error.
- At most 32 voices at once; the quietest is dropped first. Stop everything on pause and when the tab is hidden, start again on resume.
- Build script in `tools/assets/sound/`, sources in `docs/ASSETS.md`, one line each.
- Check: unit tests for choosing a variant (never the same twice in a row), for the voice limit and for missing files; type check, all tests, build.

## Step 2: places

- Sea: a bed plus single waves at the beach, louder near the water, from the direction of the water. Wind: more on the upper terrace, dry stalk rustle in the wheat. Gulls and swallows from where the drawn birds are (`life-birds.ts`). Rope and wood at the boats, low murmur at the market.
- Under water: everything above through a low-pass filter within .3 s, plus a quiet water bed and bubbles. Back above: open again.
- No loop may be recognised within five minutes: two beds of different length, single sounds at random times.
- Check: a table with the level of each layer at eight fixed places (terrace, stairs, market, quay, beach, meadow, sea surface, sea floor), and a 60 s recording walking through them.

## Step 3: footsteps and cloth

- Stone, sand, wheat and earth, wood, shallow water. At least six recordings of each. The ground comes from the same data the game already uses for the place.
- Played from the foot touching the ground in the animation, not from a timer. Walk, run, landing (by fall speed), stairs.
- Halvar is heavier: lower, plus mail and leather. Kade is lighter: cloth and tool belt. The dog has claws on stone. The other hero, guards and people are heard too, by distance.
- Check: a test that counts steps against foot contacts over 10 s of walking and running, with none doubled or missing.

## Step 4: fights

- Three or more recordings each: sword drawn, swing, blade on blade, blade on shield, blade on body, heavy hit, sword on stone, dodge, guard's warning, falling body.
- The harbour bell: one large bronze strike with a long tail. It is the most important sound of the first mission.
- Crab: tile clatter, stone scrape, claw snap, deep body. It must sound heavy: layer and pitch down.
- Real bark for the dog. The mission: picking up, the table repair, notebook page.
- Sound falls in the same frame as the hit. Music and places go down 4 dB under a parry or a heavy hit, for .4 s.
- Check: every name in `Sound` has a recording; measured delay between hit and sound under 30 ms.

## Step 5: music

- Quiet by default, silence is allowed: one plucked instrument (lute, oud or close to it) every two to four minutes while exploring.
- Fight layer enters within one bar and leaves within four seconds of the end. A stronger one for the crab. A short ending under "The Quay, part one".
- Work with three candidates for each of the three moods, switched by `?music=1..3`, until the owner has chosen.
- Check: enter, leave, pause, hero switch and death leave no music hanging.

## Step 6: listening page and final check

- One HTML page with play buttons, grouped as above: the chosen sound, up to two others, and three music candidates per mood. No download from the game's page. The lead shows it to the owner.
- Final check by a model that did not build it: play the mission from the first talk to the end card with sound on, type check, all tests, build, sizes, licence list complete, 60 frames on the MacBook. Fix what it finds.
- Board items `steps`, `ambience`, `fightsound`, `music` go to `look`, never to `done`, before the owner has listened.
