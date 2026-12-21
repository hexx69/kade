# What makes a street feel alive

From public talks, articles, patents and modding docs (no leaked or decompiled code). Sources at the end.

## The finding
Great open worlds do not have clever people. They have **people who are already doing something, places that give them things
to do, and events that spread.** Most of it is authored data played by a simple, robust system.

## Our mechanism
1. **Activity spots.** Every place offers activities: wall = lean, stoop = sit and talk, car bonnet = work, doorway = phone.
   A spot has a pose, exact position and facing, group size, hours, and who fits. People *own* a spot, use it, then leave
   for the next one. `actors` in the contract is the first form of this.
2. **A day.** Hour and weather decide how many people there are, who, and which spots are used. Rain sends people under
   awnings and speeds up walking.
3. **A person.** Fixed from a seed: temper, courage, curiosity, hurry, posture, walking style, usual company. These numbers
   shift every reaction, so ten people respond in ten ways.
4. **Awareness.** Sight cone and hearing, updated a few people per tick. Attention rises before action: glance, turn the
   head, turn the body, then act.
5. **Events with reach.** A shove, shout, shot, crash, fall, or someone staring creates an event with a place, strength and
   age. Each person who notices reacts by personality. **A reaction is itself a small event**, so fear and curiosity travel
   through a street instead of switching on everywhere at once.
6. **Reaction ladder.** Notice -> stop -> comment -> step back / confront / film / help / flee -> talk about it -> calm down
   -> go back to what they were doing. The way back matters as much as the reaction.
7. **Memory.** For some minutes a person remembers the player: hit me, scared me, helped me. They warn the next person.
   Later the Director turns the strongest memories into story.
8. **Being looked at.** Stare too long and they stare back, then say something. Stand too close and they lean away. Block
   the path and they go round, or wait and complain.
9. **Small life.** Weight shifts, scratching, checking a phone, looking at a passing dog, laughing with a partner, breath,
   blinks. Never two people on the same frame of the same clip.
10. **The street moves too:** leaves, cables, steam, curtains, flickering tubes, pigeons, distant traffic sound.

## Order of work
For the approval block: 1, 3, 5, 6, 8 and 9 for about 20 people. After approval: 2, 4 in full, 7, traffic, crowds of hundreds
with cheaper distant people.

## Test
Stand still for 60 seconds: at least five different small things happen that the player did not cause. Shove one person:
nobody reacts at the same moment, someone far away reacts to the *others*, and two minutes later the street is normal but
the victim keeps their distance.

## Brand names
Satirical near-misses: a passer-by recognises what is being mocked, but name, logo and colours are clearly our own. Change the
word *and* the design; never trace a logo; never use another game's parody brands. No real people. Humour first.

## Sources
Watch Dogs 2, attractors, event manager, barks that trigger others (GDC, gdcvault.com/play/mediaProxy.php?sid=1024426 and
gamedeveloper.com "How Spreadsheets Power Civilian AI in Watch Dogs 2"); Hitman, crowds and behaviour zones
(gamedeveloper.com "The AI of Hitman (2016)"); behaviour objects (arxiv.org/pdf/1508.00377); GTA V modding docs on scenario
spots and population limits by time (agencyg.de/blog/fivem-ai-npc-behavior). Rockstar has published little itself.
