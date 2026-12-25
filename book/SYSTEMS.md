# Everything around the fight

## Two heroes, one player

- Tap Tab: switch. Close together (under 40 m): .4 s, camera swings over. Far apart: the camera lifts until the land is a drawn map in Kade's notebook, moves, and drops to the other man: 2.5 s, which hides loading.
- Each has a life while away. On switching he is in the middle of something: Halvar mends a net badly, argues with a goat; Kade has taken apart the innkeeper's clock. Twelve such moments each, chosen by place and hour, none twice in a row.
- Shared: coins, story, map, anchors. Own: health, equipment, place, what people think of him.
- Chapters say who is needed: free, fixed, or both at once in two places. In "both" missions either order works.
- Not simulated far away: only place, hour and task are kept, and the moment is built on arrival.
- Saving stores both men.

## Cinematic camera (R)

The owner wants it as in GTA V. R turns film shots on and off while the player keeps full control: on foot, later on the horse and in the boat. Shots change by themselves every 3 to 6 s and follow what the hero does. Never inside a wall, hero never hidden, display off. R again, Tab, pause or a fight brings the play camera back.

## Getting stronger

Skill first, numbers second. From start to end the heroes deal about 2.5 times the damage, not 50 times.

| | From | Gives |
|---|---|---|
| **Body** | Old wells, hidden, 24 in all | Health, balance or a charge, for one of the two |
| **Sword and shield** | Metal from the machine, at a smith | Six steps, each visible |
| **Ring arts** | Ring splinters from named enemies | See FIGHT.md |
| **Inventions** | Notebook pages, see below | New ways to do things |

Clothes change looks and one small thing each. Choices can be undone at any anchor, free. Resting there saves, heals, allows travel, and brings ordinary enemies back.

## Kade's notebook: building and inventing

He looks at something (E, hold): a crane, a pump, a bird. A sketch is added. Enough sketches and he understands a principle: *lever, spring, pressure, fire, seal, current*. An invention needs its principles, material and a workbench. The first version always goes wrong once, as a short playable joke. Then it works.

| Invention | Principles | Material | Use | Chapter |
|---|---|---|---|---|
| Rope bolt | Lever | 2 wood, 1 rope, 1 iron | Climb, pull, tie | 1 |
| Raft, ladder, bridge | - | wood, rope | Reach places; they stay | 1 |
| Oil lamp and oil jar | Fire | 1 jar, 1 oil | Light, burn | 1 |
| Crossbow | Lever, spring | 3 wood, 1 iron, 1 rope | Quiet, far | 2 |
| Water finder | Pressure | 2 copper | Wells in the desert | 2 |
| Powder charge | Fire, pressure | 2 powder, 1 jar | Walls, giants | 3 |
| Hand cannon | Fire, pressure, spring | 4 iron, 2 powder | One shot, everyone hears it | 3 |
| Glider | Current | 4 cloth, 5 wood | Mountain | 4 |
| Breather | Seal, pressure | 2 copper, 1 leather, 1 glass | Under water | 5 |
| Sailing boat, then steam | Current, pressure | 12 wood, 4 rope, 1 sail | Islands | 1, 5 |
| Arc lance | Current, all others | Machine parts | Late, terrible, loud | 6 |

**How building plays.** Hold B: the thing appears as a pencil drawing from the notebook, real size, where it would stand. Missing parts are dotted, with "3 of 6 wood". Confirm: both men build it in four to six strokes, 5 seconds. Halvar carries, Kade complains.

**Trees.** Five blows for a thin tree, nine for a thick one, Halvar twice as fast. The notch grows where you hit. The tree falls away from it, for real, and can hit an enemy. Then branches, then logs: at most 20 seconds from first blow to wood. Marked kinds only; stumps stay; trees return after three days.

**Building with blocks like Minecraft: no.** That needs a different engine and would break the drawn look. Things that fit into the world give the useful half. To be looked at again after stage 5.

## Water

- Swim, dive, climb out. Breath lasts 40 s, shown as bubbles, not a bar. At 10 s the heartbeat starts.
- **The breather**: a copper and glass collar Kade builds in chapter 5. First version leaks. Halvar wears the second and refuses to say it is good. It holds 6 minutes; air pockets and pump stations refill it. Before that, deep places are visible and out of reach.
- Moves: full 3D swimming, push off walls, thrust only, bolts reach 8 m, rope works.
- Look: black-green, pale stone, light shafts as flat shapes, drawn bubbles, kelp as strokes. Sound goes dull; music almost stops.
- Life: shoals as one instanced mesh, eels, rays, crabs, the Deep.
- Cost: no real refraction. Fog colour, a moving line pattern on the ground, 400 bubbles.

## Boat

Wind has a direction. Sail up or down, steer, that is all. The sea is a moving height function used by both the picture and the physics, so the boat sits in the waves. Two people and a dog. Can be holed and mended.

## Horse

Black, real gait changes: walk, trot, gallop. Comes when whistled. Steers itself along paths. Bow and light attacks from the saddle. Never dies; throws you off.

## Old Tide and other giants

A living sea animal, not a skeleton and not a fantasy dragon. Think of an oarfish, a moray and a crocodile: heavy head, small tired eyes, gill plates, a sail along the back, skin cracked by dryness, barnacles, ropes and an anchor grown into it. 160 m long.

- Body: one piece drawn about 200 times along a moving curve, one draw call (shown in the first proof, whole scene 46 draws). Needs six different pieces, not one, and scars.
- The body follows the path its head took. The head has a goal; the rest is maths.
- 24 invisible capsules for hitting and standing on. Safe places are flat plates with ropes and nets from people who once tried this.
- It is heard first, then sand moves, then the shape. Never without 2 s of warning.
- Each giant's head is made by hand at hero quality.

## Cutscenes

Made in the game, not video, so clothes, wounds, hour and dog are right.

| Kind | Length | Control |
|---|---|---|
| **Moment**: a door, a vista, a villain far away | 3-8 s | Player keeps walking |
| **Talk** | as long as the talk | Player may look around, move on, interrupt |
| **Scene**: chapter opening, meeting, before a boss | 20-60 s | Skippable at once, pausable |

One JSON per scene in `src/kade/data/scenes`: shots (camera from, to, lens, seconds), actors (take, mark on the ground, look at), lines, sounds, effects, and the state it leaves the world in. Skipping must leave exactly the same state. Maximum 12 shots a scene. No shot under 1.5 s unless it is a hit. Lens 35, 50 or 85. Each scene starts from the player's own camera and hands back to it. Faces: eyes blink and follow, mouths follow the voice.

At least one dry line or one secret per scene, otherwise cut it.

## Entrances

Every important being gets one, once: 6 to 14 s, in the game, skippable.

1. The world reacts first (see Presence in FIGHT.md).
2. It is shown in parts: a hand, a ring, a footstep. Then whole, from below or far away, in one held picture with the strongest contrast of the chapter.
3. **Its name is written in the sky**: huge letters in the invented alphabet, one flat colour, standing in space so that heads, horns and clouds pass in front and it throws an ink shadow over land.
4. The strokes break, turn and close again as English letters: name, then one dry line under it ("OLD TIDE. Still waiting for the sea."). Halvar can read the old signs; that is why it changes.
5. The letters fall as dust, birds or sand onto the battlefield and stay there as marks.

Behind it stands a sculpture or relief made only for this being, seen earlier in its region without explanation. Each has its own layout, letter movement and sound. Same method, smaller, for new regions. Real 3D strokes, instanced; not a flat overlay.

## People

First area: eight people with a home, a job, a place to eat and one wrong thing. They greet, remember a theft, run from fights, come back. Lines are short and never repeat within ten minutes.

## Screens

Minimal, ink on paper, like pages of the notebook. Nothing on screen when nothing happens. Health and charge appear on being hit, drawing a weapon, or on request. No minimap by default: the map is a drawn page, the hound and landmarks lead. A small round map can be switched on. Title: the terrace live, both men waiting, sea moving. Loading shows megabytes.

## Sound

Recorded footsteps for each ground, at least six each foot, never cut off: the old step fades over 60 ms. Wind, sea, cloth and leather always. Each region has one instrument. Music is quiet until the fight, and stops for a parry on a boss. Voices from the self-hosted model, chosen by ear by the owner: five main voices first.

## Saving

At anchors, before bosses, after each item. Three slots and one automatic. A save holds: both men, inventions, spread, things, people's memory, what is broken, built or cut, scenes seen. Version number, and a test that loads every older one.

## Playing together, later

Two players: one is Kade, one is Halvar. One browser hosts, commands go over WebRTC, the host decides hits, 20 updates a second. Nothing of this is built before stage 6, but the rules in BUILD.md (commands, fixed step, data files) keep the door open.
