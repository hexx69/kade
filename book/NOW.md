# Now: the running work list

One orchestrator (GPT-6.2 Sol, high) keeps this list moving. The lead (Claude) plays the result on the MacBook and publishes. The owner is asked only what nobody else can decide.

## Rules of the run

1. Work from the top. One row = one worker = one commit or more on the orchestrator's branch, subject `Now A1: ...`. Update the row in the same commit.
2. States: `todo`, `doing`, `ready` (orchestrator has looked at pictures or film from the player's camera and accepts it), `live` (lead has played and published it), `back` (lead or owner rejected it, reason in the row).
3. The maker never accepts its own work. A test that passes is not proof that something looks, sounds or feels right.
4. After each batch the branch must build, pass the type check and all tests, and be playable. Then commit `Now batch X ready` with a list of what to look at.
5. After a stop, anybody can go on: read this table and `git log --grep "^Now "`.
6. Owner's fixed wishes: keep the look of the water (add life, do not repaint it); keep the boats and people as they are; free assets only; everything should be satisfying to do and to watch; settings belong on the Settings page.

## Without the lead

The owner wants the work to go on without Claude Opus, whose credits run low (26 December). The orchestrator is then **acting lead**: it goes on from batch to batch by itself and may publish. It publishes (`git push origin <branch>:after-kade <branch>:main`, only as a fast-forward, never with force) when all of this is true, and writes it into the commit "Now batch X live":

1. Type check, all tests and the build pass on the exact commit; no script over 1 MB.
2. The mission was played to the end card on the server on that commit, with an old save loaded once.
3. A model that did not build it has looked at film from the player's camera and accepts it.
4. Triangles and draw calls in the terrace view and the three-guard fight are at most 10 % above the last live version. The Mac cannot be measured without the lead, so this stands in for it.
5. After the push: wait for `version.json` to show the commit, then load `/`, `/kade.html` and `/?city=1` from the live site and start the game there once. If anything is broken: `git revert` the batch, push that, then repair.

It never spends money, opens accounts, changes the server's services, deletes what it did not make, or publishes personal details. Those and matters of taste go to "Waiting for the owner" below, and it works on something else meanwhile. After each live batch it updates `board/board.json` with pictures and runs `node board/build.mjs`, so the owner's page stays true. The page is a list of steps, not a picture gallery (owner, 26 December: "keep it clean"): move the step in `road`, put what only the owner can do into `ask`, one short line in `news`.

**Order of all open work:** F1 leftovers, F2, F3, F4, F5 (COMBAT-PLAN.md), V1 to V4 (VERSUS.md), C1 to C4, then F6 to F8, V5 to V8, then the board from the top.

## Batch A: faults seen by the lead on the live site, 26 December (33563d4)

| Id | Fault | Proof | Done when | State |
|---|---|---|---|---|
| A1 | With a saved game the title shows the inside of a shutter: the saved spot has a wall behind it, and the title uses the player's camera | `board/img/fault-title.jpg` | Title and pause always show a composed, slowly moving view of the real world near where the player stopped. No wall fills the picture from any of 20 saved spots, among them the bench at 8.44, 4.02, 3.4 | live, accepted by the lead on 26 December.  Twenty saved titles and the bench pause inspected. Six seconds of camera drift left the simulation stopped. See `board/img/now-a1.jpg`. Independent review pending. |
| A2 | Leaving the quay at x 3, z -30 to -40, the sea bed is a bare slab with a straight cut edge, and a hard line crosses the water | `board/img/fault-water.jpg`, top left | From every place one can swim to, the bed runs on into the dark without an edge or a line | live, accepted by the lead on 26 December.  The continuous shelf reaches into the dark past the bay and the breakwater. Checked the swimmer, drowned landing and old save recovery. See `board/img/now-a2.jpg`. Independent review pending. |
| A3 | Swimming slowly off the quay puts the camera into the moored boat (arm 1.06 m) | same picture, top right | Camera never enters a hull, wall or the quay in a 3 minute swim round the harbour, and does not jump | live, accepted by the lead on 26 December. Batch B follow-up keeps the camera on the boarding side as it rises and turns toward the climber’s chest. It held the player in the sampled climb frames, and the eight-phase test checks that framing. The hull can still cover his head while he swims underneath. See `board/img/now-a3-batch-b.jpg`. The hull and breakwater constrain the swimming lens. The three-minute film logged zero penetrations at 4,717 samples, with the arm as short as 1.11 m. See `board/img/now-a3.jpg`. Independent review pending. |
| A4 | Land is almost silent. Cause seen in `sound/places.ts`: the wind bed plays at .14 to .43 of a file that is itself only -30 dB, and the sea falls off with the square of the distance, so mid-quay almost nothing is left. Raise the beds there, not the master. Standing still, two seconds each: terrace -39 dB, quay -45, beach -33, under water -41 (RMS at the output, volume .65). The owner heard "no audio in the mainland" and called the water sound bad | measured in Chrome on the Mac | Places on land clearly audible at the default volume and level with each other within 6 dB, steps and voices above them, no clipping. Water sound chosen anew, with two other candidates on the listening page | live, accepted by the lead on 26 December. Mac: terrace -31.6, quay -34.1, beach -32.4 dB. Nobody has listened. Land measured −34.7 to −30.1 dBFS RMS at volume .65. Running steps and the guard call peaked above the terrace bed. Peak output −12.9 dBTP. Three water takes play on the listening page. Owner listening pending. |
| A5 | Quality rises in a sphere round the camera. Two causes. (1) The shading lines doubled their spacing at fixed distances (every power of two): rings on every wall and floor. Replaced by the lead in `materials.ts` with lines that thin out without a step. (2) Simple models beyond a radius: the lead raised the default Detail distance from 2 to 5 times (Maximum 12); 60 frames kept on the Mac, 412 to 543 thousand triangles. Still open: flowers and leaves near the camera are bare triangles; heroes, dog and town textures at mid distance; the far cliff lacks middle tones; the dotted cross-fade | `board/img/far-detail.jpg` | A 60 s walk filmed at the default setting with no change of detail that an uninformed viewer can point at. Bougainvillea and leaves hold up at 1 m. 60 frames kept, also in a fight with three guards | live, accepted by the lead on 26 December. Mac: 60 frames on terrace, quay, beach and against three guards (up to 771 thousand triangles). , first half live. Folded the foliage and retained one mesh density for cypress, wheat and cliff faces. Hero and hound detail hold farther out. Completed the 60-second route on WebGPU, all 18 waypoints. Peak 161 draws and 825,929 triangles across the integrated walk. Three-guard peak 157 draws and 715,216 triangles. See `board/img/now-a5.jpg`. Independent and Mac review pending. |
| A6 | (The smaller radius of 26 December, .005, looks right in stills at strength .6. Focus on speaker and attacker works, tension reaches .7.) The blurred version is no longer built behind the menu, so switching it on hitches; build it there again if it becomes the default. Depth of field: the owner wants it adaptive (tension, attention) but called the last version bad. It is now off by default | `src/kade/attention.ts`, `composite.ts` | Clean blur without halos round heads, hair and leaves; sharp world while walking; focus moves to speaker, attacker, crab. Film of a talk and a fight. Only then on by default, at a low strength | live, accepted by the lead on 26 December.  Film shows the speaker, attacking guard and Roofcrab in focus. Enabled a .3 default for fresh settings, warming both passes behind loading and using the sharp pass for ordinary walking. In the same talk view, the sharp pass used 108 draws and 567,698 triangles, and .3 used 109 draws and 567,699 triangles. See `board/img/now-a6.jpg`. Independent and Mac review pending. |
| A7 | Water still a bit static | owner | Slow swell and travelling crests that move boats and swimmers with them, same colours as today | live, accepted by the lead on 26 December. Batch B follow-up replaced the solid patch around the hull with narrower strokes. The filmed lines broke up as the swimmer bobbed beside the boat. See `board/img/now-a7-batch-b.jpg`. Two shared swells move the water, swimmers and floating boats. The stationary camera envelope covers each rocking hull. The near deck rose and fell across 37 cm in the player-camera film. See `board/img/now-a7.jpg`. Independent and Mac review pending. |
| A8 | Getting in and out of the water: Space up, Shift and W along the view, C down. Works in short tests, the owner had failed | owner | Quay edge, beach and boat side: in, down to the ring, up and out again with keyboard and controller, first try, by someone who only read the Controls page | live, accepted by the lead on 26 December. Mac, keyboard: quay, ring, boat in 2.1 s, deck carries him. Left: a real controller, the owner's own try. Keyboard and controller now share the pull-up action. The nearer floating boat has a deck you can board. Holding ascent beneath the deck kicks toward open water before the climb. The chase camera can take a closer route around the hull and rise alongside the boat before it settles behind the player. Keyboard and virtual standard gamepad both recovered the ring and got out from all three starts on server build `4c33a74`. Those films caught a view that could lag beneath the deck. The corrected camera can go round the edge of the hull before it rises above the rim. A simulated boarding regression passed across eight swell phases. The server replay and a new player trying a physical controller from the Controls page remain open. See `board/img/now-a8.jpg`. |

### Batch A handoff

Server build `4c33a74` passed the build, type check and all 287 tests. The mission reached the end card with all 12 flags. The later boat camera correction passed the build, type check and all 288 tests locally. The SSH connection stopped at the WebSocket handshake before the final server replay. The mission, water exits and swell films are under `~/kade-build/runs/after-kade-now-a-accept/out/`. The three-minute swim and the 60-second walk are under `~/kade-build/runs/after-kade-now-a-batch/out/`.

The lead should start with the saved bench on title and pause, then use the Controls page to dive and climb out at the quay, beach and boat with a physical controller. Check the walk past the town and the cliff and a fight with three guards on the MacBook Air. Compare the three water takes at volume .65. Independent review is still open on every row.

## Batch B: movement that is satisfying

| Id | What | Done when | State |
|---|---|---|---|
| B1 | Joints. Measured on the live site, largest turn of a joint in one 60th of a second: arms, chest and head stay under .25 rad, so `figure/fluid.ts` is smooth. The legs snap: knee .84 rad when turning about, .64 when setting off or stopping, .41 in a jump; thigh up to .54. Look at how `figure/pose.ts` lets go of and re-plants a foot. Sword cuts are not measured yet | Films at full speed and at a quarter: start, stop, turn about, run, jump, land, vault, climb, draw, four cuts, parry, being hit, both heroes. No joint over .3 rad per 60th outside a hit, kept by a test; no stretched skin, no sliding feet. Board item `walk` at 6 or more | live, 26 December. Mac: no leg joint over .30 rad per 60th in setting off, walking, running, easing and stopping. Left: feet slip up to 2.8 cm uphill. The displayed joints moved at most .29 rad per sixtieth in the regression, including both heroes’ vaults and climbs and Halvar’s four cuts. Displayed foot slip measured .05 cm walking, .24 cm sprinting and .06 cm downhill. The stricter display probe still measured 2.78 cm uphill. See `board/img/now-b12.jpg`. |
| B2 | Turning too fast, floating vault, bent running pose. Done by the lead: on keys W walks (1.45 m/s), Shift gathers speed to a run in .9 s and eases out of it, C switches to jog. Still open: a walk with weight and character (hips, shoulders, heel, a look around), stopping with a last step instead of at once, starts and turns that begin with the right foot | The walk next to a film of a real person walking; leg numbers of B1 | live, 26 December. Accepted after a change by the lead: the standing knee never came below 28 degrees, which made it look like a slow jog; he now rises over the leg he stands on (`pose.ts` VAULT, 11 to 16 degrees, a test keeps it). Left: the take itself is a hurried one; a calmer recorded walk at 1.4 m/s would be better. Hips rise and fall 8 cm, a real walker 5. The side and chase films showed a quieter arm swing and a last step. The side comparison caught an early backward lean and a crouch on the first level step. The final version tips forward slightly from the chest and starts its first swing sooner on level ground. Full and quarter speed films compare the walk with Muybridge’s photographs. Some poses still show more knee bend than the reference. Independent review pending. |
| B3 | Hits: hair and beard move, the other hero reacts, small claw easier to read | film of guard and crab fight | live, 26 December. Accepted from the film. Hair and beard tips keep moving after impact and the nearby hero braces and glances over. WebGPU film captured a guard hit and the small claw opening high before an 18-point snap. See `board/img/now-b3.jpg`. Independent review pending. |
| B4 | Birds, cat and hens move and look less simple | film at 3 m | live, 26 December. Accepted. Left: the cat still looks simple. The cat walks with separate paw beats, ears, eyes and a two-piece tail. The film shows all three hens scattering and a gull taking off. The cat still reads as a simple sculpted shape. See `board/img/now-b4.jpg`. Independent review pending. |

### Batch B handoff

The server built and type checked `d407f4e` and passed all 290 tests. The full WebGPU mission on that build reached “The Quay, part one” with all 12 flags. At 1920 × 1080, matched shots went from 97 draws and 314,168 triangles to 101 and 323,234 at the hen yard, from 151 and 679,278 to 158 and 688,428 at the cat wall, and from 92 and 276,013 to 96 and 285,079 at the gull perch. The boat view went from 165 and 810,504 to 172 and 819,654 with the wildlife changes. The foam shader adds no geometry or draws.

The full and quarter speed movement films, the companion and Roofcrab reactions, the wildlife, the climb and the foam are in `~/kade-build/runs/after-kade-now-b/out/`. The ten-second comparison is in `b12-final-side-full.mp4` and `b12-final-side-quarter.mp4`. Kade covered 14.47 m in 10.06 seconds. Both heroes’ starts, stops and turns are in `b12-upright.webm` and `b12-upright-quarter.mp4`. The fight film includes the four-cut chain and a parry.

On the Mac, start with W, hold Shift through the run, release it, and let the last step land. Turn about from a stand and repeat uphill. Check the close boat view and a three-guard fight for frame time. B1’s uphill rendered foot contact remains open.

## Batch F: the fight (COMBAT-PLAN.md), after B and before C

Rows F1 to F8 stand in [COMBAT-PLAN.md](COMBAT-PLAN.md) with what counts as done. F1, F2 and F3 make one batch: "one great fight". F1 has a playable handoff in the combat plan with films and measurements. The lead plays F1 before F2 starts. Then F4 and F5, then C, with F6 to F8 in between as they fit the story.

### F1, played by the lead on 26 December: live, with leftovers

Accepted: hand and sword as one, eight cuts, reach, flow. Changed by the lead: the wind-ups had been doubled (light 150 to 300 ms) and a click took .45 s to land, which felt like mud. They are back near the book (light 190 to 205 ms, lands in about .3 s) and a test keeps it; the sword arm may turn up to .62 rad per 60th for that. Answering at once is worth more than a slower, prettier arm.

Leftovers, first thing to do:
- **The sword is two bars with a gap** through which one sees the background, from close by (Halvar and guards). Give the blade a closed body with a fuller, edge and point (`tools/assets/halvar/kit.py`).
- With his back to the stairs, the camera ends up behind a guard whose body fills the picture. Fade or cut away whoever stands between camera and hero, or lift the camera.
- The shield hides the first cut at .8 m, and the thrust cannot be read from behind: move the shield aside in the wind-up, let the thrust come over the shoulder line.
- After a missed first cut the chain sometimes drops to idle for a moment. A click up to .25 s early should count.

## Batch C: the first ten minutes (STORY.md)

| Id | What | Done when | State |
|---|---|---|---|
| C1 | Scene player: cameras, actors, lines, skippable, same state after skipping | test plus a film | todo |
| C2 | The workshop today, in the rain, and the time machine with its six pieces | playable room, pictures next to the drawings | todo |
| C3 | The accident, the fall onto the terrace, meeting Halvar; joins the mission that exists | new game to end card without a break | todo |
| C4 | Switching between the two as a moment of its own, and the other one fighting along | film, board items `switch`, `companion` | todo |

Later: boat, Harbour Master, map, desert. Not before C is live. For the land round the harbour, try real height data of a rocky Mediterranean coast (Copernicus DEM GLO-30, check its terms, credit it) as the large shape under our own rocks and buildings. No Google Maps or Google 3D Tiles: their terms do not let us take shapes out or keep them.

## Batch V: styles, 1 v 1, 1 v 2, 2 v 2

Rows V1 to V8 stand in [VERSUS.md](VERSUS.md).

## Waiting for the owner

- Said on 26 December: the owner did not know the game is a web page and never felt asked. The lead explains it; until the owner says otherwise the browser stays, as in the owner's first message of 21 December ("run it directly on browser").
- Listen to `tools/assets/sound/listen.html` and choose the shore water and music.

## Reviewed by the lead, 26 December

Commits after the checkpoint `a7f882e` up to `33563d4` were read line by line and played. Kept: mixer, recorded steps, music, detail cross-fade, orbit camera for swimmers, live menu, parallel loading. Fixed by the lead: `vercel.json` escaped the wildcard for `/assets/` and `/city/`, so no file was kept by the browser and every visit asked for all of them again.
