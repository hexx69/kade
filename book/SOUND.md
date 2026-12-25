# Sound: the work plan

Owner, 25 December 2026: "the audio also needs to be worked upon heavily". At the start of this plan, `src/kade/fight/sound.ts` produced every sound from beeps and hiss. There were no recordings, footsteps, sea sounds or music. This plan is written so that any worker can stop after any step and another can go on from the last commit.

## How to go on after a stop

1. Read the table below. The first step that is not `done` is yours. `git log --grep "Sound step"` shows what is committed.
2. One step = one commit, subject `Sound step N: ...`, with its row changed to `done` in the same commit. Half a step stays on the branch as `Sound step N, unfinished: what is missing`.
3. Never start step N+1 with step N unfinished. The game must build, pass its tests and be playable after every commit.
4. Out of credits is not a reason to skip the checks: a step without its check is not done, it waits.

| Step | What | State | Commit |
|---|---|---|---|
| 1 | Choose and pack recordings, sound engine | done | Sound step 1: ship the mixer and first recordings |
| 2 | Places: sea, wind, gulls, harbour, meadow, under water | done | Sound step 2: verify the eight place mixes |
| 3 | Footsteps and cloth | done | Sound step 3: play recorded footsteps from animation contacts |
| 4 | Fights, bell, crab, dog | done | Sound step 4: verify recorded fight and story cues |
| 5 | Music | done | Sound step 5: verify the adaptive score |
| 6 | Listening page for the owner, final check | unfinished | Listening page and independent mission verified on the server. Owner listening and target Mac performance pending. |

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

The server recorded 59.94 seconds of game audio in WebGPU. The fixture places the hero at each waypoint, then walks or swims locally for 7.5 seconds. The file is `~/kade-build/runs/after-kade-sound-7eb49c24/out/ambience.webm`. Its eight segments measured −47.3 to −34.8 dBFS RMS. The table gives layer gains in dB before filtering and master volume, sampled just after each waypoint. Bird gains use the starting flock positions as a reference; they change as the birds move. The filter column is in Hz. A dash means below −60 dB.

| Location | Sea 1 | Sea 2 | Wave | Wind | Wheat | Market | Rope / wood | Underwater | Bubbles | Gull | Swallow | Filter |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Terrace | -53.8 | -56.5 | — | -12.6 | — | — | — | — | — | — | -31.9 | 22000 |
| Stairs | -32.4 | -35.1 | — | -15.9 | — | — | — | — | — | -25.9 | -19.6 | 22000 |
| Market | -27.7 | -30.4 | — | -21.9 | — | -17.2 | — | — | — | -12.3 | -9.5 | 22000 |
| Quay | -15.1 | -17.8 | -32.3 | -21.9 | — | — | — | — | — | -7.6 | -20.6 | 22000 |
| Beach | -15.1 | -17.7 | -10.0 | -21.9 | — | — | -17.7 | — | — | -11.5 | -20.5 | 22000 |
| Meadow | -42.4 | -45.1 | — | -11.6 | -14.7 | — | — | — | — | — | -17.3 | 22000 |
| Sea surface | -13.9 | -16.6 | -17.6 | -21.9 | — | — | -37.7 | — | — | -16.2 | — | 22000 |
| Sea floor | -16.2 | -18.8 | — | -21.9 | — | — | -39.3 | -9.1 | -14.3 | -36.4 | — | 380 |

FFmpeg checked duration, loudness, true peak, spectral centroid and silence for all 17 clips. The two sea beds run for 43.4 and 59.1 seconds, with independent random start offsets and waves on a separate random schedule. A person still needs to listen for recognisable loops, background intrusions and intelligible words in the filtered market bed.

## Step 3: footsteps and cloth

- Stone, sand, wheat and earth, wood, shallow water. At least six recordings of each. The ground comes from the same data the game already uses for the place.
- Played from the foot touching the ground in the animation, not from a timer. Walk, run, landing (by fall speed), stairs.
- Halvar is heavier: lower, plus mail and leather. Kade is lighter: cloth and tool belt. The dog has claws on stone. The other hero, guards and people are heard too, by distance.
- Check: a test that counts steps against foot contacts over 10 s of walking and running, with none doubled or missing.

The hero test compared each emitted step with the shipped clip's foot contacts for ten seconds of walking and ten seconds of sprinting. Both traces matched without extra or missing steps. The terrain test sampled the fixed colliders beneath the hero. Server Chrome decoded all 62 files and played the expected variants on paving, beach, meadow, wood decking and in shallow water. The runtime uses the baked hero contact masks and the resident and hound stance intervals generated by `tools/assets/sound/contact-phases.mjs`. The mix still awaits listening.

## Step 4: fights

- Three or more recordings each: sword drawn, swing, blade on blade, blade on shield, blade on body, heavy hit, sword on stone, dodge, guard's warning, falling body.
- The harbour bell: one large bronze strike with a long tail. It is the most important sound of the first mission.
- Crab: tile clatter, stone scrape, claw snap, deep body. It must sound heavy: layer and pitch down.
- Real bark for the dog. The mission: picking up, the table repair, notebook page.
- Sound falls in the same frame as the hit. Music and places go down 4 dB under a parry or a heavy hit, for .4 s.
- Check: every name in `Sound` has a recording; measured delay between hit and sound under 30 ms.

The cue-bank test checks every name in `Sound`. Server Chrome decoded all 114 packed recordings. Six light and heavy impacts used a fixed blade trace through the real hit and cue logic. The longest measured time from hit cue to decoded sample onset was 9.194 ms, including scheduling and the sample attack. Chrome reported 10 ms of base output latency. The measurement ends at the sample and does not include a physical speaker. FFmpeg checked loudness, true peak, spectral centroid and silence for the 52 new clips.

## Step 5: music

- Quiet by default, silence is allowed: one plucked instrument (lute, oud or close to it) every two to four minutes while exploring.
- Fight layer enters within one bar and leaves within four seconds of the end. A stronger one for the crab. A short ending under "The Quay, part one".
- Work with three candidates for each of the three moods, switched by `?music=1..3`, until the owner has chosen.
- Check: enter, leave, pause, hero switch and death leave no music hanging.

The three candidate sets use original single-oud exploration phrases and eight-bar battle loops at 95 BPM. After Play, the game requests the selected set and the coda. On server Chrome, `?music=2` decoded exactly those four files. The fight and crab tracks started on entry, the crab track scheduled its release at 1.18 seconds, and the hero switch, death and pause stopped their old tracks. Resume started a new track, and the 4.95-second coda played once. A person still needs to choose the candidate set.

## Step 6: listening page and final check

- One HTML page with play buttons, grouped as above: the chosen sound, up to two others, and three music candidates per mood. No download from the game's page. The lead shows it to the owner.
- Final check by a model that did not build it: play the mission from the first talk to the end card with sound on, type check, all tests, build, sizes, licence list complete, 60 frames on the MacBook. Fix what it finds.
- Board items `steps`, `ambience`, `fightsound`, `music` go to `look`, never to `done`, before the owner has listened.

The private listening page is `tools/assets/sound/listen.html`. It compares up to three takes per group, includes all nine music candidates, and has a single player. Server Chrome verified that all 109 buttons resolve to packed clips, that the bell and the third crab music candidate play, and that changing selections or stopping leaves only the intended clip playing.

The independent server playthrough reached the visible “The Quay, part one” card from a fresh start with all 12 mission flags set. Its 130.788-second stereo recording had signal in every mission segment and logged zero decode errors. It contains the two bell cues, fighting, crab, underwater and mission effects, with distinct fight and crab tracks and a single coda onset. The browser music test separately verified that the coda finishes. The complete take, live card evidence and summary are in `~/kade-build/runs/after-kade-sound-7eb49c24/out/final-independent.webm`, `final-independent-endcard.jsonl`, and `final-independent-summary.json` on the server.

The final build’s eight-place pass recorded 60.059 seconds (967,978 bytes) in `~/kade-build/runs/after-kade-sound-7eb49c24/out/final-ambience.webm`, with both the sea surface and submerged stops confirmed.

There are 124 packed AAC files and 124 source entries in `docs/ASSETS.md`. The game requests zero audio before Play and the full three-candidate bundle is 5,704,076 bytes. The highest encoded true peak is −1.99 dBTP. No human listening or MacBook Air frame-rate run has been performed. The lead can move `steps`, `ambience`, `fightsound`, and `music` to `look` from the server evidence.

## Integrated harbour and swim check

Server Chrome ran the merged WebGPU game with candidate 2. It requested zero audio files before Play and decoded all 118 selected files after Play. The 12-second stereo swim take recorded wind, three swimmer splashes and the underwater bed. The low-pass cutoff went from 22 kHz at the surface to 380 Hz on the dive and back to 22 kHz after Space surfaced the camera. The same route checked Detail distance and Depth of field. The take and trace are in `~/kade-build/runs/after-kade-audio-1d55683/out/swim-final.webm` and `swim-final.txt`.

Six light and heavy impact trials measured up to 8.989 ms from cue to decoded sample onset. The score test verified the saved Music volume, mute and restore, a 1.18-second crab release, the single coda and cleanup across hero switch, death and pause. The traces are `action-proof.txt` and `music-proof.txt` in the same run. Type check, all 276 tests and the production build passed. The audio bundle is 5,704,076 bytes and the largest JavaScript chunk is 821,681 bytes. Owner listening and MacBook Air M4 performance remain pending.

The integrated eight-place check also passed, with the player camera above water at the sea-surface stop and below water at the sea-floor stop. The minute of stereo audio and all eight waypoints are in `places-proof.webm` and `places-proof.txt`.
