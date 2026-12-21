# Every system in the game

The whole map, so nothing is a surprise later and nothing gets built twice. **Phase A** is the approval block and is the
first priority. **B** follows (living district, driving), **C** missions and story, **D** full scale and the Director.
**The user has given full approval to continue without asking (2026-12-22).** The phases are an order of work, not a permission
gate: the lead moves the project to the next phase when the block passes its review pictures, speed and feel checks.

Before building anything: write down in five lines how it works, what it costs per frame and how it will be tested; check
public talks, papers and docs for the known good method first. Guessing and redoing is the most expensive way to work.

## 1. World
| System | What the player sees | How it works | Phase |
|---|---|---|---|
| Map | A real New York corner, then its neighbours | City data -> plots -> facade kit -> dressing (CITY.md) | A, then B |
| Streaming | No loading while moving | Chunks, model detail levels, texture detail by distance, baked far-away impostors | A basic, B |
| Skyline and distance | Real city to the horizon | Merged low-detail blocks, lit windows from a texture, haze by real distance | A simple, B |
| Interiors | Diner, bodega, flats, seen through glass and entered | Same chunk, culled by doorway; own light probes | A diner view, B |
| Breakables | Glass, bins, fences, hydrants that spray | Pre-cut pieces with bodies, spark/dust/water emitters, reset when far away | B |
| Decals | Blood, bullet holes, skid marks, footprints in wet | Ring buffer of projected decals, fade by age | B |
| Vegetation | Trees, weeds, leaves that move and drift | Sway weights, wind field, leaf particles on the GPU | A trees, B |

## 2. Sky, time and weather
One **weather state** drives everything; no system invents its own: `hour, cloud, rain, wind (direction, strength), wetness,
puddles, fog, temperature, lightning`. The last four change slowly and lag behind the rain.
- **Sun, moon, sky:** physical scattering; clouds as two layers (thin high streaks, low volumetric cumulus at quarter
  resolution, reprojected); cloud shadows drift over the street. Sun behind people gives rim light and glow through hair. (A sky
  and thin clouds, B volumetric)
- **Rain:** starts with a few dark spots, then surfaces darken, then gutters run, then puddles fill at low points. After it
  stops: dripping edges, steam off warm asphalt, drying from the crown of the road outward. Dry under awnings and trees. (A)
- **Wind:** one field moves trees, hair, cloth, cables, rain angle, litter, smoke, water. (A simple)
- **Storm, snow, heat haze, morning fog.** (B, D)
- **People and traffic answer weather:** umbrellas, running, shelter, wipers, headlights, spray behind tyres. (B)

## 3. Water
Nothing flat, ever.
- **Puddles and gutters (A):** ripple rings from rain and feet, wind shiver, flow lines at kerbs, true reflection with
  roughness from the ripples, dark wet border.
- **River and harbour (B):** wave spectrum on the GPU (FFT, 3 scales; Gerstner on low quality), foam where waves fold and at
  walls and hulls, colour from depth and absorption, refraction, reflections, wakes from boats and swimmers in a local
  height field, buoyancy sampled by the sim from the same waves so boats and bodies ride what you see.
- **Contact (B):** splashes, wet clothes up to the waterline that dry over time, swimming, underwater light and muffled sound.
- **Hydrants, hoses, leaks, spills (B).**

## 4. People
Look, motion and behaviour: BLOCK.md, ALIVE.md, ragdolls in ENGINE.md. In addition:
- **Faces (B):** blinks and eye movement first (they matter most), then expressions, then speech shapes from audio. The
  Rocketbox models include face shapes; keep them in the source files even though packs do not use them yet.
- **Hands (B):** finger bones and grip poses for phone, cup, wheel, weapon. Contract change planned: hand bones as a second set.
- **Hair and cloth:** springs now (A); simulated coat and long hair for main characters (C).
- **Clothing sets (B):** body + top + bottom + shoes + hair + extras, coloured from palettes, for real variety.
- **Injuries, dirt, wetness, sweat (B):** masks on the skin and cloth material.
- **Crowds of hundreds (B):** near full, middle half-rate animation, far baked animation, very far impostors.
- **Animals:** dog, pigeons, rats (A static, B alive).

## 5. Player
Walk, run, jump, crouch (A). Climb, vault, cover, swim, stairs, doors, sit, pick up, fall and hurt (B). First-person view option (D).
Health, stamina, clothes, haircuts, money, inventory wheel (B/C).

## 6. Vehicles (B)
Tyre model with load and slip (raycast wheels, real suspension), engine and gears, weight transfer, handbrake; deformation from
impact points, breaking glass and lights, doors, fire. Enter and leave by animation. Interior view, radio, mirrors, wipers, indicators.
Traffic on lanes with drivers who have a temper: signals, queues, horns, mistakes. Later bikes, boats, helicopters, trains.

## 7. The phone (B start, C full)
The player really holds it: a 3D phone in the hand, the world still visible behind, its screen drawn to a texture and lit like a
real screen. Apps: messages, calls, map, camera (takes true pictures of the world), a feed of posts that react to what
the player did, bank balance (always insulting), music, missions. Invented brands. In 2226 the same apps live on the forearm.
The feed and messages are the first and safest place for the Director to write.

## 8. Conflict (B/C)
Fists, grabs, weapons with weight and recoil, cover, hit reactions by body part, aim help on a controller. Witnesses report
crimes; police respond to a **last seen place and description**, search, lose you. Escalation levels. Arrest or death costs something.

## 9. Story (C, D)
Mission files, objectives, checkpoints, conversations, choices, cutscene timeline (cameras, actors, clips, lines, light), era switch
rules, replays of edited memories, endings. Saves in the browser with cloud copy later. Then the Director.

## 10. Sound (A basic, B)
Positioned sound with walls and distance, street reverb by space, rain by surface, city bed by hour, footsteps by material, voices and barks,
engines, radio stations, music that follows tension. Dips and muffles near explosions, indoors, underwater.

## 11. Camera and picture
Shoulder camera, car camera, cinematic idle camera; focus and blur only when aiming, on the phone or in scenes; exposure like an
eye; photo mode (B). Grade per scene from light, never a heavy filter.

## 12. Screens and states (A, all of them)
**No boxes, no default controls, no system wording.** The interface belongs to the street: sign painting, receipts, stickers, a cheap
printed till font, all drawn by us. Real picture behind every screen.
| State | What it is |
|---|---|
| First paint (under 0.5 s) | Dark wall texture and the painted title, already beautiful, tiny download |
| Loading | A full-screen still of the block (rendered by our engine, shipped as a small image) with a very slow push-in; the title being painted stroke by stroke **is** the progress; one dry line from Kade at a time |
| Long load, slow connection | Honest and in voice: how much is left |
| Ready | The picture turns into the live scene with no cut; "Click to walk in" |
| Title and slow camera move | 12 s, letterbox, skippable |
| First control | Three hints that appear when needed and disappear once used |
| Playing | Clean screen; hud fades unless something changes |
| Paused | World frozen and slightly darkened, menu as a diner bill |
| Sandbox tools | A compact inspector panel, clearly a tool, never on screen by default |
| Settings, controls, credits (with asset licences) | Same language as the pause bill |
| Lost pointer, tab hidden, controller connected or removed | Small, calm notices |
| Models still arriving | Never visible pop: fade in, nearest first |
| Unsupported browser, GPU lost, out of memory, offline, failed file | Own designed page, what happened in one sentence, one button that helps |
| Phone or small screen | Same screens, laid out for touch |

## 13. Under everything
Saves, settings, accessibility (subtitles, colour-blind, hold/toggle, shake off, text size), controller, languages, quality levels chosen by a
short measurement, performance display, error reports with position and settings, the "Mark a problem" list, automated walk-through test on every build.
