# Now: the running work list

One orchestrator (GPT-6.2 Sol, high) keeps this list moving. The lead (Claude) plays the result on the MacBook and publishes. The owner is asked only what nobody else can decide.

## Rules of the run

1. Work from the top. One row = one worker = one commit or more on the orchestrator's branch, subject `Now A1: ...`. Update the row in the same commit.
2. States: `todo`, `doing`, `ready` (orchestrator has looked at pictures or film from the player's camera and accepts it), `live` (lead has played and published it), `back` (lead or owner rejected it, reason in the row).
3. The maker never accepts its own work. A test that passes is not proof that something looks, sounds or feels right.
4. After each batch the branch must build, pass the type check and all tests, and be playable. Then commit `Now batch X ready` with a list of what to look at.
5. After a stop, anybody can go on: read this table and `git log --grep "^Now "`.
6. Owner's fixed wishes: keep the look of the water (add life, do not repaint it); keep the boats and people as they are; free assets only; everything should be satisfying to do and to watch; settings belong on the Settings page.

## Batch A: faults seen by the lead on the live site, 26 December (33563d4)

| Id | Fault | Proof | Done when | State |
|---|---|---|---|---|
| A1 | With a saved game the title shows the inside of a shutter: the saved spot has a wall behind it, and the title uses the player's camera | `board/img/fault-title.jpg` | Title and pause always show a composed, slowly moving view of the real world near where the player stopped. No wall fills the picture from any of 20 saved spots, among them the bench at 8.44, 4.02, 3.4 | doing. Twenty saved titles inspected, including the bench. Pause motion and independent review pending. See `board/img/now-a1.jpg`. |
| A2 | Leaving the quay at x 3, z -30 to -40, the sea bed is a bare slab with a straight cut edge, and a hard line crosses the water | `board/img/fault-water.jpg`, top left | From every place one can swim to, the bed runs on into the dark without an edge or a line | doing. Continuous sand shelf in the camera and in collision, with a fade into deeper water and recovery for old saves beneath the new slope. Player-camera proof in progress. |
| A3 | Swimming slowly off the quay puts the camera into the moored boat (arm 1.06 m) | same picture, top right | Camera never enters a hull, wall or the quay in a 3 minute swim round the harbour, and does not jump | doing. Hull and breakwater constrain the swimming lens. A three-minute fixed-step route checks for penetration between steps. Browser film pending. |
| A4 | Land is almost silent. Cause seen in `sound/places.ts`: the wind bed plays at .14 to .43 of a file that is itself only -30 dB, and the sea falls off with the square of the distance, so mid-quay almost nothing is left. Raise the beds there, not the master. Standing still, two seconds each: terrace -39 dB, quay -45, beach -33, under water -41 (RMS at the output, volume .65). The owner heard "no audio in the mainland" and called the water sound bad | measured in Chrome on the Mac | Places on land clearly audible at the default volume and level with each other within 6 dB, steps and voices above them, no clipping. Water sound chosen anew, with two other candidates on the listening page | doing. Raised the wind bed on land, extended sea falloff and packed a gentle surf bed with pier and undertow alternates. Initial meter pass found the market too loud and steps too close to the bed. Tuned both and queued a second pass. Owner listening pending. |
| A5 | Quality rises in a sphere round the camera. Two causes. (1) The shading lines doubled their spacing at fixed distances (every power of two): rings on every wall and floor. Replaced by the lead in `materials.ts` with lines that thin out without a step. (2) Simple models beyond a radius: the lead raised the default Detail distance from 2 to 5 times (Maximum 12); 60 frames kept on the Mac, 412 to 543 thousand triangles. Still open: flowers and leaves near the camera are bare triangles; heroes, dog and town textures at mid distance; the far cliff lacks middle tones; the dotted cross-fade | `board/img/far-detail.jpg` | A 60 s walk filmed at the default setting with no change of detail that an uninformed viewer can point at. Bougainvillea and leaves hold up at 1 m. 60 frames kept, also in a fight with three guards | doing, first half live. Folded the foliage and retained one mesh density for cypress, wheat and cliff faces. Hero and hound detail hold farther out. Film and Mac checks pending. |
| A6 | (The smaller radius of 26 December, .005, looks right in stills at strength .6. Focus on speaker and attacker works, tension reaches .7.) The blurred version is no longer built behind the menu, so switching it on hitches; build it there again if it becomes the default. Depth of field: the owner wants it adaptive (tension, attention) but called the last version bad. It is now off by default | `src/kade/attention.ts`, `composite.ts` | Clean blur without halos round heads, hair and leaves; sharp world while walking; focus moves to speaker, attacker, crab. Film of a talk and a fight. Only then on by default, at a low strength | doing. Film shows the speaker, attacking guard and Roofcrab in focus. Enabled a .3 default for fresh settings, warming both passes behind loading and using the sharp pass for ordinary walking. Independent and Mac review pending. |
| A7 | Water still a bit static | owner | Slow swell and travelling crests that move boats and swimmers with them, same colours as today | doing. Two shared swells move the water, swimmers and floating boats. The stationary camera envelope covers each rocking hull. Film pending. |
| A8 | Getting in and out of the water: Space up, Shift and W along the view, C down. Works in short tests, the owner had failed | owner | Quay edge, beach and boat side: in, down to the ring, up and out again with keyboard and controller, first try, by someone who only read the Controls page | doing. Keyboard and controller now share the pull-up action. The nearer floating boat has a deck you can board. Holding ascent beneath it kicks toward open water before the climb. Browser routes pending. |

## Batch B: movement that is satisfying

| Id | What | Done when | State |
|---|---|---|---|
| B1 | Joints. Measured on the live site, largest turn of a joint in one 60th of a second: arms, chest and head stay under .25 rad, so `figure/fluid.ts` is smooth. The legs snap: knee .84 rad when turning about, .64 when setting off or stopping, .41 in a jump; thigh up to .54. Look at how `figure/pose.ts` lets go of and re-plants a foot. Sword cuts are not measured yet | Films at full speed and at a quarter: start, stop, turn about, run, jump, land, vault, climb, draw, four cuts, parry, being hit, both heroes. No joint over .3 rad per 60th outside a hit, kept by a test; no stretched skin, no sliding feet. Board item `walk` at 6 or more | todo |
| B2 | Turning too fast, floating vault, bent running pose. Done by the lead: on keys W walks (1.45 m/s), Shift gathers speed to a run in .9 s and eases out of it, C switches to jog. Still open: a walk with weight and character (hips, shoulders, heel, a look around), stopping with a last step instead of at once, starts and turns that begin with the right foot | The walk next to a film of a real person walking; leg numbers of B1 | todo, speed half live |
| B3 | Hits: hair and beard move, the other hero reacts, small claw easier to read | film of guard and crab fight | todo |
| B4 | Birds, cat and hens move and look less simple | film at 3 m | todo |

## Batch F: the fight (COMBAT-PLAN.md), after B and before C

Rows F1 to F8 stand in [COMBAT-PLAN.md](COMBAT-PLAN.md) with what counts as done. F1, F2 and F3 make one batch: "one great fight". Then F4 and F5, then C, with F6 to F8 in between as they fit the story.

## Batch C: the first ten minutes (STORY.md)

| Id | What | Done when | State |
|---|---|---|---|
| C1 | Scene player: cameras, actors, lines, skippable, same state after skipping | test plus a film | todo |
| C2 | The workshop today, in the rain, and the time machine with its six pieces | playable room, pictures next to the drawings | todo |
| C3 | The accident, the fall onto the terrace, meeting Halvar; joins the mission that exists | new game to end card without a break | todo |
| C4 | Switching between the two as a moment of its own, and the other one fighting along | film, board items `switch`, `companion` | todo |

Later: boat, Harbour Master, map, desert. Not before C is live. For the land round the harbour, try real height data of a rocky Mediterranean coast (Copernicus DEM GLO-30, check its terms, credit it) as the large shape under our own rocks and buildings. No Google Maps or Google 3D Tiles: their terms do not let us take shapes out or keep them.

## Waiting for the owner

- Listen to `tools/assets/sound/listen.html` and choose the music.

## Reviewed by the lead, 26 December

Commits after the checkpoint `a7f882e` up to `33563d4` were read line by line and played. Kept: mixer, recorded steps, music, detail cross-fade, orbit camera for swimmers, live menu, parallel loading. Fixed by the lead: `vercel.json` escaped the wildcard for `/assets/` and `/city/`, so no file was kept by the browser and every visit asked for all of them again.
