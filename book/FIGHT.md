# Fighting

What it should feel like: Halvar is a heavy, experienced swordsman; Kade is a clever man who should not be here. Few enemies, each dangerous, every hit readable. Ideas were studied in Black Myth: Wukong (light hits charge heavy ones, dodge at the last moment, no guard), Sekiro (balance breaks before health), Ghost of Tsushima (a form for each kind of enemy) and Doom (enemies take turns). The mix, names, numbers and moves below are ours.

## Halvar

| Input (keys / pad) | Action | Rule |
|---|---|---|
| Left mouse / X | Light | Chain of four. Each hit gives a quarter **charge** |
| Forward and left mouse / forward and X | Thrust | Line up the first cut with a step forward |
| Shift, forward and left mouse / RB, forward and X | Running cut | Carry forward speed into the first cut |
| Left mouse / X near the end of a dodge | Rising cut | Cut out of the crouch |
| Hold left / Y | Heavy | Spends one charge: more reach, breaks balance |
| Right mouse / LB | Guard | Stops blades, costs balance. In the first 150 ms it is a **parry** |
| Space / B | Dodge | 520 ms, untouchable for 260 ms. Within 120 ms of a hit: time slows for 600 ms, one charge |
| Shift + Space / RB + B | Jump | From a stance or the late recovery of a cut |
| F / Y near a broken enemy | **Takedown** | The finishing move |
| 1 2 3 / RB + button | Ring arts | Cost charge |
| Tab / stick click | Lock on | Switches by flicking |
| C / stick click | Sneak | Tall grass, shadow, behind backs |

Accessibility: parry window 150, 220 or 300 ms; hold instead of tap; no camera shake; high contrast strokes.

## Kade

| Input | Action | Rule |
|---|---|---|
| Left mouse / X | Multi-tool | Weak, quick, breaks balance of small things |
| Right mouse + left / LT + RT | Crossbow, later hand cannon | Slow to load; loading can be interrupted and resumed |
| 1 2 3 / RB + button | Gadgets | Flash pot, oil jar, rope bolt, bell decoy, powder charge, spring plate |
| Space / B | Dodge | Longer, clumsier, ends on one knee |
| Hold E / Y | Use the world | Cut a rope, tip a cart, open a sluice, wedge a door |
| B / D-pad up | Notebook | Build, see SYSTEMS.md |

Kade wins by preparing the place. Every fight space has three things he can use, and Halvar can knock enemies into them.

**Together.** The one not played fights by himself: Halvar holds two enemies and never kills the last one; Kade throws one gadget every 12 s and takes cover. Switching in a fight takes .4 s, during which neither can be hurt. Shared moves: Halvar throws an enemy, Kade pins it; Kade blinds, Halvar finishes.

## Halvar's three sword forms

Change any time; the change itself is a small attack.

| Form | Movement | Best against |
|---|---|---|
| **Cut** | Quick diagonal cuts | People, paper |
| **Sweep** | Wide low sweeps | Groups, many legs |
| **Thrust** | One slow thrust with the whole body | Stone, shells, giants |

Wrong form still works. It is slower, never useless.

## Numbers at the start

| | Startup | Hits | Recovery | Damage | Balance |
|---|---|---|---|---|---|
| Light 1 | 300 ms | 210 | 280 | 10 | 8 |
| Light 2 | 280 | 220 | 280 | 10 | 8 |
| Light 3 | 300 | 240 | 290 | 10 | 8 |
| Light 4 | 330 | 270 | 380 | 18 | 20 |
| Heavy | 450 | 260 | 490 | 34 | 45 |
| Thrust | 300 | 160 | 310 | 12 | 12 |
| Running cut | 290 | 230 | 340 | 14 | 16 |
| Rising cut | 310 | 220 | 290 | 11 | 12 |
| Parry | - | - | - | 0 | 35 to the attacker |
| Arrow, half to full draw | 300-800 | - | 260 | 8-24 | 5-15 |
| Takedown | scene 1.1-1.8 s | | | kills normal enemies, a third of a boss phase | |

Halvar: 120 health, 100 balance. Kade: 80 and 60. Both 3 charges. Balance returns after 1.2 s without being hit. Inputs are remembered for 150 ms. Recovery opens into dodge at 40 ms, another cut at 90 ms, guard at 110 ms, and sprint or jump at 180 ms. The cut commits its direction 60 ms before its hit window.

## Why a hit feels like a hit

All of these, in the same frame: both bodies stop for 60 ms (light), 90 (parry), 140 (heavy); the enemy bends away from the blow at the place it landed; a red stroke stays in the air for 300 ms and follows the blade's real path; dark blood splashes onto the ground and stays; sound has impact, material and voice; the camera moves 2 cm; the controller shakes. A blade that meets a wall sparks and stops.

Damage shows on everything: stone chips and cracks, paper tears, cloth is cut, wood splits. Cuts stay on the body for the whole fight. Marks per area: at most 200, oldest fades first.

## Takedowns

Nine at the start, chosen by weapon form, direction, height and enemy size: front, front with shield, behind, behind unseen, from a ledge, against a wall, on the ground, giant, and one together with Kade. Both bodies move from real recorded or hand-keyed pairs that fit each other: hands touch what they hold. Camera moves in to 1.6 m, the background falls to flat colour for a moment. Under two seconds, never while another enemy is mid-swing. People can be spared: kick the weapon away, he runs. An overlap comes apart into its two true things, and the crab walks off.

## Ring arts

Splinters of the machine's rings, set in Halvar's shield. They bend seconds. Three can be carried.

| Name | Does | Cost |
|---|---|---|
| **Hold** | One enemy stands still for 2 s. Bosses .7 s | 1 |
| **Again** | The last attack happens twice | 1 |
| **Return** | Mark a spot; within 6 s be back there, wounds included | 2 |
| **Slow field** | 4 m circle, arrows hang in the air | 2 |

Shown by rings of thin bronze lines on the shield and a doubled outline, never by glowing clouds.

## Enemies think like this

`calm → curious → alert → fight → search → calm`. They see a 110° cone to 22 m (half in shadow), hear running at 14 m, and tell each other. Nobody knows where the player is without having seen or been told.

In a fight each has a job: **presser** (close), **flanker** (moves to the side), **shooter** (keeps distance), **caller** (brings others).

Turns: two may attack at once, plus one shooter. A turn is taken before the wind-up and given back after recovery, death or being hit. 350 ms between two turns. Others circle, threaten, reposition; they never stand and wait. Off-screen enemies may not start an attack without a sound cue and 300 ms more warning.

Every attack is announced: at least 450 ms for a light, 700 ms for a heavy, with a clear pose and its own sound. An attack that cannot be guarded shows a thin red outline.

Enemies learn within one fight: three of the same move in a row and they answer it. They fear: when a leader falls, half step back for 2 s.

| Enemy | Health / balance | Does | Beaten by |
|---|---|---|---|
| **Roofcrab**, crab under tiles | 30 / 20 | Snaps, throws tiles, hides as a roof | Sweep, flip it with a parry |
| **Oarbird**, heron on oars | 45 / 30 | Long reach, hops back | Dodge in, rope bolt |
| **Cagehead**, marble soldier with a birdcage | 90 / 80 | Slow heavy spear, light in the cage sees you | Thrust, break the cage |
| **Shroud**, a sail wound round a drowned man | 60 / 40 | Fast, folds flat to avoid | Cut, oil jar |
| **Guard**, human, each region its own | 50 / 40 | Works in threes, can surrender | Any, or talk |
| **Bell-ringer**, caller | 40 / 25 | Wakes others | First, from above |

## Presence: what others call aura

Nobody glows; only the sword draws in the air (COMBAT-PLAN.md, by the owner's wish of 26 December). A dangerous being changes the world around it **before** it does anything. Strength grows with distance to it and with its rank.

| Rank | Within | What changes |
|---|---|---|
| Common | 8 m | Birds leave, the hound growls, grass leans away |
| Named | 25 m | Insects fall silent, wind stops, cloth hangs toward it, ink shadows on the ground stretch in its direction |
| Boss | 60 m and more | Colour drains to ink, paper and that being's one colour; the outline around it thickens and trembles; music gone, one low tone; Kade's breath audible, camera sinks 20 cm; Halvar raises his shield by himself |

Each boss bends one law, as its machine piece does. Harbour Master: every shadow points at him. Old Tide: heat, air shivers, sand crawls. Abbot: sound arrives before its cause, bells ring backwards. Sten: dust around him hangs still, then jumps. The Deep: light goes out in steps, far to near.

**Frightening attacks.** Slow, then too fast: long still wind-up, 100 ms strike. Weight: ground answers, things fall over behind you. It looks at the player before it moves. Its silhouette changes shape when it commits. It uses the place: throws a cart, pulls down an arch. Silence of 300 ms before the worst one. Show less: half in shadow, behind cloth, too big for the frame.

Halvar and Kade have presence too: when feared, common guards step back half a step and grips tighten; after a perfect parry the crowd around goes silent.

## Moving like a hunter

For Halvar without mail and for Kade in his own way: low fast walk, running along beams and roof edges, vault, slide, climb with hands that find real edges, drop and roll, hang, disappear in tall grass, crowd or washing lines, takedown from above or from a ledge. No stop between moves: each has an exit into walk, run and crouch within 120 ms. Landing sound depends on speed. The player presses direction and one button; the body picks the move from the edge height.

## Bosses

Three phases, each asks for one skill the region taught. One arena that changes. No health sponge: 4 to 6 minutes for a first win. Always a checkpoint at the door. The scene before it plays once.

| Boss | Skill | Phases |
|---|---|---|
| Harbour Master | Parry, switch | One body, two bodies, two bodies with one shadow: each hero takes one, both must break together |
| Old Tide | Ride, climb, prepare | Chase among stranded ships; climb while it dives; pull the core. It lives |
| The Abbot | Patience | Will not fight until struck; monks turn the wheels faster; bells hide footsteps; the mask breaks |
| Sten | Duel | Sword and shield; he takes back his own mistakes, so hit him twice in one second; rings off, two tired men |
| The Deep | Breath | Never fought. It turns the light off |

## They learn from Kade

Each invention has a **spread** from 0 to 3 per region. It rises when an enemy sees it used and escapes, or when Kade gives it away. One day later the region has it: 1 a poor copy that fails half the time, 2 a working copy, 3 their own improvement and a defence. Shown by what guards carry and by drawings on walls, never by a meter. Reuses the witness logic of the city (`police.ts`, `incidents.ts`).

## How we die, and what it costs

At zero health a hero falls. If the other stands, control goes to him: 25 s to reach and lift his friend, who gets up with a third of his health. If both fall, they are dead.

Kade's wrist unit is tied to the machine. It pulls both back to the last **anchor**, a humming piece of machine in a shrine. For everyone else it never happened. Halvar remembers every single death, and mentions it: "That was the stairs. Again." Back in play in under 4 seconds.

Ordinary enemies return, named ones do not. Coins carried stay in a bag where they fell; fall again before reaching it and half remain. Things, notes, inventions, arts and story are never lost. Falling off an edge costs a quarter of health. Drowning is a death.

Assist mode: no lost coins, longer windows, enemies hit 40 % softer. No shaming.
