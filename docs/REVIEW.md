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

## Gates run by the lead, with the lead's own tools
Added after 32 texture faults passed through because the lead treated "shiny hair" and "blotchy walls" as taste instead of testing the data.
A builder's own tests never replace these. **A visible oddity is a bug with a cause: find the cause before asking for polish.**
1. **Assets:** `scripts/check-packs.html` (open through any dev server; result in `globalThis.result`). It shares no code with converter or
   renderer. `failed` must be 0. Exceptions are named here with a reason, never waved through.
2. **Source against game:** every new person, car and facade piece is seen beside its source picture before it is placed.
3. **Build:** type check, production build, real start with real mouse input, no errors, walk, shove, shoot, fall, get up.
4. **Speed:** p50/p95/p99, GPU ms and real internal resolution on the user's Mac, day and rain.
5. **Review pictures:** looked at by the lead at full size, before reading the report.
A task is finished when the gates pass, not when its report says so.
6. **No twins:** no two equal looks within 25 m in view: right after an early start, half way through loading, and at the end. (Found 2026-12-22: three identical men
   in the opening, because only two looks were loaded when choices were made for life. After each asset publication run `python3 -I scripts/order-packs.py`.)
7. **Shaders compile on the GPU:** `scripts/gpu.sh <who> node src/render/harness/shader-check.mjs` exits 0. `pnpm check` does not read WGSL (a build that typechecked did not
   start on 2026-12-22). Run it before reporting any renderer change as done and before every release.
