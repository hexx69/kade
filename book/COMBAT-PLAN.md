# Fights that are not tied to clips

Owner, 26 December 2026: fights, enemies and monsters should be much better, with other fighting styles; "I feel like we are restricting it through animation"; the sword should have an aura when it cuts; the change after a death should be good; enemies, animals and monsters need interesting introductions. Reference pictures show a staff fighter with a burning weapon trail, a leaping opponent against a snowy mountain, and small groups seen from far away. Take the qualities (reach, air, silhouettes, a weapon that draws in space, enemies one can read at 30 m), not the figures.

FIGHT.md holds the rules, numbers and enemies. This file says how to build it. Where they differ, this file is newer.

## Baseline from Batch B

| Seen in the code | What the player feels |
|---|---|
| One attack = one clip with fixed times (`fight.json`, `combat.ts` `sample`) | Four cuts, always the same, from the same distance |
| The sword is aimed by two angles, apart from the hand (`combat.ts` `weapon`) | The blade does not follow the arm; no weight |
| An attack moves .2 to .5 m whatever the distance | Cuts miss or stand inside the enemy |
| One guard may attack, two attacks exist, chosen by a counter | Enemies wait in line |
| A hit plays "hit", death plays "death" | Everybody falls the same way |
| At zero health: fall, dark, back on the stairs | Losing is an interruption, not a moment |

## The idea: a clip gives the pose, physics and paths give the fight

Five layers. Each works alone, so the game stays playable after every one.

**1. Cuts are paths, not clips.** A cut is data: a curve in space for the tip of the blade, where the weight goes, how long it winds up, what it may turn into. The hand is brought to the sword (`ik.ts` `reach`), hips and chest coil before it and unwind through it, the feet step. Clips give wind-up and rest poses. A new cut is a new curve, not a new recording: rising, falling, thrust, sweep, back-hand, from a run, from a dodge, from the air, from a landing.

**2. Every move reaches its target.** During the wind-up the body turns and closes the distance that is really there: .6 to 3 m on foot, to 5 m with a leap. The last 60 ms are never corrected, so a dodge still wins. Never through walls or over an edge.

**3. Moves flow.** Each move has windows: may turn into a cut, dodge, guard, run or jump. The new move starts from the pose and speed the old one had (`combat.ts` does this for poses already). No return to a standing pose in between.

**4. Bodies answer.** A hit pushes the struck joint, with the strength and direction of the cut; the rest follows (`fluid.ts` springs). Light: a flinch while he goes on. Heavy: a stumble with real steps. Broken: he catches himself on a wall, a table or a knee. Death: the clip hands over to a Rapier body with joint limits, carrying on with the speed of the blow; it settles, and is put to sleep after 3 s. At most three such bodies at once.

**5. Enemies decide.** Roles, turns, fear and learning from FIGHT.md. Each kind has at least five attacks that ask for different answers (parry, dodge in, dodge out, jump, interrupt), mixed by distance and by what the player keeps doing.

## Styles

| Style | Feels like | Shows it by |
|---|---|---|
| Halvar **Cut** | Quick, upright, close | Thin strokes, short steps |
| Halvar **Sweep** | Wide, low, many legs | Long flat strokes, cloak swings out |
| Halvar **Thrust** | One long step, whole body | A single line, dust behind the heel |
| Halvar **Shield** | Bash, slide, throw | Short heavy stops |
| Kade | Clumsy, clever, uses the place | Tools, ropes, traps; ends moves off balance |
| In the air | Jump cut, plunge, wall kick | Camera drops low, enemy above the horizon |

## The sword draws

The owner wants an aura on the cut. It replaces "never by glowing clouds" for the blade only, and stays in our print:

- **Edge:** every cut leaves a brush stroke along the true path of the blade: thick where it is fast, dry bristles at the end, gone in .3 s. Built from the blade positions already kept in `f.strokes`, smoothed to a curve and widened by speed.
- **Rank of the cut:** light is black ink with a red heart. Heavy is broad and tears paper-white cracks beside it. A perfect parry is one white ring. A ring art burns: drawn flames and sparks in bronze, licking off the stroke, lighting the ground and the faces near it.
- **The world answers:** grass and dust lie down along the stroke, cloth and leaves move, water splits, stone keeps the scar.
- **Air bends** behind the strongest cuts for 80 ms, and only fast things smear: the blade and the far background, never the faces.
- One frame of white and black at the killing blow, then colour returns from the wound outwards.

## Death

- **Theirs:** the last blow of a fight runs at a quarter speed for .5 s, camera low and near, sound falls to a heartbeat and the sea. Others step back. A named enemy comes apart into its two true things.
- **Ours:** no cut to black. He falls, colours run out of the picture like ink into water, Kade's wrist unit ticks, and the last seconds run backwards along the path he walked, to the anchor. He takes a breath there. Halvar says something about it. Playing again in under 4 s, and one button skips it.

## Introductions: signs, question, turn, name

From the second reel (stakes, big question, false expectation, next hook), used for story and not for gambling tricks: no luck prizes, no timers that punish leaving.

1. **Signs** (10 to 60 s before): something is wrong with the place. Birds leave, the hound will not go on, tools lie where people dropped them.
2. **Question:** the player sees a part, or hears it. Why is there a roof on the quay?
3. **Turn:** it is not what it looked like. The roof stands up.
4. **Name:** in the sky for named beings, 3 s, once. Then it looks at the player before it moves.
5. **Next hook:** its end shows something of the next one.

What is at stake is always a person the player has met.

| Who | Signs | Turn |
|---|---|---|
| Roofcrab | Tiles in the wrong place, Orren counts roofs | The heap is alive |
| Harbour guards | Hands stop working when boots are heard | One of them lets you go; the next will not |
| Oarbird | Two oars stand in shallow water, moving against the swell | They are legs |
| Cagehead | A light walks inside the ruin at noon | The statue turns its cage |
| Shroud | A sail hangs without wind and bulges | It folds flat and is behind you |
| Wild animals | Goats stand on walls, looking one way | They warn of the monster; a boar defends her young and stops if you step back |
| Harbour Master | Every shadow on the quay points at one door | He has two bodies and one shadow |

Animals are not targets by default. They flee, warn, defend young or food, and remember kindness.

## Picture ideas from the first reel, in our style

Its list is for a photo-like racing game. Of use here: parallax depth in paving and walls, light through leaves and cloth, sharp shadows near and far, water that keeps ripples from feet, boats and cuts, smoke and dust as drawn volumes, air that bends, sun shafts, smear on fast things. Not of use: car paint and mirror reflections. Each only if 60 frames stay.

## Order

| Id | What | Done when |
|---|---|---|
| F1 | Layers 1 to 3 for Halvar: hand and sword as one, eight cuts as paths, reach, flow | Film at full and quarter speed: hand never leaves the grip (under 1 cm), tip follows the path, a hit from .8, 1.6 and 2.6 m, no joint pop, mission fights can still be won. A test for each |
| F2 | The stroke, its ranks, the answer of grass, dust and cloth | Films against bright stone and dark ground, next to the old one. Frame time in a fight with three guards measured on the Mac |
| F3 | Layer 4 and both deaths | Ten deaths from ten directions, none alike, none through the floor. Own death to playing again under 4 s |
| F4 | Layer 5: guards with five attacks, roles, fear, giving up | A film of three guards in which nobody waits in line; a player who only clicks loses, one who reads them wins |
| F5 | Roofcrab again: three new attacks, legs can be cut, uses the place, signs and turn before it | Film; the owner's word |
| F6 | Sweep, Thrust, Shield, air | Each better than the others somewhere |
| F7 | First new monster, Oarbird, with its introduction | Film from the first sign to its end |
| F8 | Kade's fight with two tools and the place | One fight won without a sword |

One great fight first (F1 to F3 on the existing guard), then more of everything.

### F1 playable stop

F1 is in review. Halvar’s four light cuts, heavy cut, thrust, running cut and rising cut share a blade path between the hit sweep and his hand. The cut can step into range before it commits. Recovery has separate windows for another cut, dodge, guard, sprint and jump. The listed controls and timings are in [FIGHT.md](FIGHT.md).

Each cut landed once from .8, 1.6 and 2.6 m in the displayed-pose tests. In those tests the largest tip error during the cut was 0.10 cm. The biggest joint change in the sword arm was .426 rad per sixtieth. The other joints retained the .3 rad limit. The first arm solve flipped at some wind-ups and could miss the heavy cut’s path by 25 cm. The final solve keeps the elbow on the same side of the wrist path and attaches the hilt to the hand through the step and hit stop.

The full-speed player-camera film shows all eight cuts, a four-cut chain with no return to idle, and a won duel. The overhead and rising cuts read clearly. The shield and guard can hide part of the blade at .8 m, and the thrust is foreshortened from behind Halvar. The rendered sword tip was within 0.081 cm of the hit sweep at the sampled contact frames. See `board/img/now-f1.jpg`. The full and quarter-speed films are `f1-eight-cuts.webm` and `f1-eight-cuts-quarter.mp4` under `~/kade-build/runs/after-kade-now-f1/out/`.

On server build `d8bbb57`, type check, build and all 301 tests passed. The WebGPU mission beat the guard and Roofcrab and showed the end card with all 12 flags. In the matched 1920 × 1080 three-guard view, both builds recorded 154 draws and 717,510 triangles at idle. At peak, both used 155 draws, with 719,649 triangles before and 719,677 after. Mac frame time and independent review are pending.

First Mac pass: start two or three steps from the guard. Chain the four light cuts, then dodge out of recovery. Compare W + click with Shift + W + click and click as the dodge ends. Watch the thrust and first light cut at close range, then measure the three-guard fight.
