# How work is reviewed

From an independent graphics audit (2026-12-22), adopted by the lead. BLOCK.md sets the goal; this sets the proof.

## Before any capture counts
The game really started on the GPU, frames are moving, no worker or WGSL errors, the picture is not an error screen, and the same holds for the
**production build**. A file existing or tsc passing proves nothing.

## Builder loop
Name the single most visible defect at normal playing distance, where it is, the property of the reference to match, the suspected
cause, the cheapest test that isolates it, its budget, and what would count as failure. Capture before and after with the same camera, hour, weather, seed,
resolution and route. Change one thing per test. Report evidence, cost and what remains. Reject regressions.

**Picture:** compare the same licensed person and facade in a trusted viewer (Blender) and in our engine under matched neutral light. Check base colour,
normal direction and handedness, roughness/metal channels, sRGB or linear, texture detail actually loaded, detail level. Freeze exposure. Compare native
1080p without temporal AA or effects, then add AA, then dynamic resolution, standing and panning. Look at sun, sky fill, bounce and contact shadow one by one. Folds
must survive in shade and highlights in sun. No bloom, sharpening, fog, rain or crushed black to hide a fault.
**Art:** clear sight line from spawn to the diner, closed horizon, no proxies, real recesses, sills, drains, kerb seams, wear where traffic and water cause
it. Judge silhouette, shoulders, hair, hands and folds at playing and at talking distance. Fix the kit, not the case. Clutter has a purpose.
**Motion:** confirm that real clips play and not the fallback. Record without a cut: idle, start, walk, turn 90 and 180, run, stop, kerb, talk, shove, recovery,
from the side and from behind. Check planted-foot drift, weight transfer, stride against speed, blends, interpolation, camera separately. Say which of animation, physics
or frame pacing is at fault. Faces: gaze, blink, mouth; flag what is missing.

## Lead / auditor
Judge pictures and motion before reading the builder's claims. Rank the top three failures with place, time and how to reproduce, owner and retest.
**Pass, fail or unverified, separately** for appearance, movement, physics and performance. Needs 30 uncut seconds in daylight and the same route on a rainy
night, a close conversation, ordinary camera turns. Log browser and build, output and **real internal resolution**, frame time p50/p95/p99, hitches, GPU ms against 13,
memory, cold and warm load. No picked stills and no averages as proof. The lead plays the integrated build before calling it ready.
