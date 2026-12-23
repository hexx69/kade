# KADE playability audit

23 December 2026 · Road and shop loop · Production baseline 0.7.3 (`9f23245`)

**Verdict** · The player cannot reliably read cause, action and consequence. A civilian can damage you in a conversation pose. A storefront can sell food through a wall. A chase can begin without a visible arrival. Better lighting would make each failure easier to see.

This is a source review against the supplied screenshots and the first 0.7.4 working changes. The checks below describe what a player must be able to do before signing off. They have not all passed in a rendered game.

## Follow-up on 0.7.4

Vercel reported build e4c873b. The remote report recorded a road approach, foot pursuit, a counter purchase and station return. In the movement runs the level-one straight sprint and first corner attempt ended in arrest. Taking cover in a shop succeeded at level one. A corner route succeeded at level two. These were separate runs with injected incidents. A full continuous route remains open. The remote texture readback showed the street and shop after a blank compositor capture. The interior still needs a clerk, deeper displays and a more distinctive finish.

## Local shop follow-up on 0.7.5

The grocery and Harbor Arms each passed a walk-in and walk-out on the remote graphics host. The grocery checkout closes at 23:00 and buying coffee adds a checkpointed receipt for express pickup. Harbor Arms blocked E at the counter during a level-one search and processed one ammo sale after the search cleared and the player returned. The harness staged the two initial sidewalks and injected the incident. The continuous route between the shops and the waterfront payout remain open. [Dated shop evidence](DELIVERY.md#23-december--grocery-and-harbor-arms--075-baseline-c60a17a)

## 24 December combat follow-up

The remote baseline reproduced two civilian hits during `talk_arguing`. The combat candidate uses the baked fist position for one contact check. A keyboard sidestep and a stationary right-mouse guard each kept full health through contact. A player punch started a witness call and a road response. The responding officer pursued on foot after leaving the cruiser. A kick interrupted the initial grab. The street camera showed the officer beside the car after dismount. Door and body movement through the exit still need a visual pass. [Dated combat evidence](DELIVERY.md#24-december-2026--street-combat--baseline-7c24782)

## 24 December 2026 · Story clock and street interactions

Story stores its hour in the existing `kade.autosave.1` checkpoint with player and gameplay state. New profiles start at 17:36. Settings → City provides Daylight, Evening and Night, a 24-hour slider, clock speed, and Fair, Overcast and Damp weather. The saved hour controls shop opening times as well as sky and street lamps. Weather is a player preference. Damp increases wet patches in the shared street shader.

The title shows current keyboard bindings and offers a three-shot preview from KADE captures. Play loads Story directly. The preview supports a separate Skip to play button. The procedural dog on the opening sidewalk responds to Interact at close range. The bakery counter names its next opening time when closed.

Taxi hire, passenger routing, a rider exit, hand-contact pet animation, other animals, rain, automatic weather changes, and a continuous shop-to-waterfront route are open. The Water Street exploration district is a separate mode. Full play coverage of the camera, audio and controller settings and graphics performance on the 16 GB M4 Air remain open.

TypeScript and 124 tests passed on the isolated build. Chrome on the RTX 4070 SUPER started with 11,788 MiB of GPU memory free. Native input opened and skipped the intro, walked to interaction range after aiming at the dog from spawn, triggered the response, and ended it by stepping away. At 1280 × 720, the three presets drove the sun and lamps. Keyboard input changed the slider and stopped the clock, and the time shortcut advanced the phase. Overcast reduced the daylight intensity from 5.2 to 2.34. Damp lowered it to 1.456 and raised the shared dampness uniform to 0.22. The WebGPU readback supplied day, evening, night and damp street views. The title accepted keyboard navigation and manual advance with reduced motion at 1728 × 1117, 2560 × 1440 and 1280 × 800.

Reloading the same browser restored 22:30 and Damp. The bakery counter showed its 06:00 opening time and rejected Interact at 22:30. At 12:30 the same input opened the counter, and a native click on Buy charged $5 for bread and checkpointed the new balance of $115. The harness placed Vera at the counter to isolate service from doorway navigation. The browser also verified the interaction remap and master mute.

## One continuous playthrough

Start a fresh Story save as Vera. Keep the camera at player height and record the build, graphics settings and elapsed game time. Repeat the movement and fight sections with Kade.

1. Walk to the grocery. Cross the threshold with movement input alone. Turn back and see the street. Approach the counter, buy once, exit and re-enter. Check cash, inventory, objective and camera. Repeat at Harbor Arms with empty ammo and check closed hours at the grocery.
2. Cause a witnessed minor incident, then leave its location. Observe the call, patrol approach, stop and dismount. Break sight around a building. The patrol should investigate the last reliable report. Watch the search expire. Repeat in the same save with a second incident at level two. Reappear once to verify reacquisition and hide again.
3. Repeat with a blocked road, interrupted caller and no witnesses. Check that an older report cannot overwrite a newer sighting. Check that a civilian cannot report from behind solid cover. Save during a search, reload and verify that the search can still end.
4. Resist an arrest, then allow one. Interrupt before the cuffs close and verify that control returns. Complete a second arrest, pay once and leave the station. In a separate run die to a visible attacker and confirm the right source, camera, audio and hospital recovery.
5. Drive back to the same street. Hit a parked vehicle lightly and then hard. Check occupants, debris, nearby witnesses, cover, damage after returning, and whether a second purchase and chase still work.

## Findings and evidence required

| Area | Observed implementation | Remaining proof or upgrade |
| --- | --- | --- |
| Dispatch and escape | In 0.7.3 the first unit responding to a player on foot can start on foot. Visual checks ignore facing out to 48 m. Each sighting restarts the loss timer. Uninterrupted loss takes 35 s at level one and 42 s at level two. | The candidate adds road dispatch, facing, search feedback and a shorter timer. Verify a car actually reaches the scene under normal traffic. Verify two consecutive escapes with no test teleport. |
| Shops | The old collision opening is only 1.12 m deep. Walking forward near a door calls the same interaction that opens the sales screen. | The candidate shares layout data between collision and counter reach. Test the visible door mesh, headroom, fixture alignment, camera and exit at each distinct shop type. |
| Civilian fights | In `people.ts`, the close brawl branch can play fight idle or an arguing pose and apply 7–13 damage every 0.9–1.7 s inside 1.05 m. A vehicle impact can play idle and tilt the whole figure. | Drive hits from a visible wind-up and strike, validate range and cover at contact, and allow dodges and interruption. Record a miss, block, hit, fall and recovery frame by frame. |
| Walking and climbing | The prior player cadence used requested velocity with a narrow playback clamp. Climbing follows timed steps after a clearance probe. | The candidate uses measured travel for gait. Check foot drift against paving, turns, running aim, a blocked stride and hand placement on two fence heights. Check ordinary pedestrians separately. |
| Weapons and HUD | Full health was omitted from HUD data. The gun shapes use simple solids. | The candidate adds health at full, a spread-aware sight and silhouette details. Verify grip during sprint, reload, aim and recoil. Test keyboard and mouse through the actual browser input path. |
| Cars | `doors.ts` cuts doors from a single indexed shell using approximate dimensions. `damage.ts` stores three dent locations. These techniques support large fleets but leave detail gaps at arm’s length. | Make one measured vehicle with separate panels, hinges, interior and wreck state. Check driver reach, glass travel, reversible motion and unchanged chassis identity on destruction before scaling up. |
| District | `city.ts` defines six blocks in a roughly 334 × 166 m grid, excluding waterfront and scenery. One saved pickup job exercises a small part of it. | At walking height, show a distinct destination, active middle distance and a distant landmark. Connect a second activity to the first trip. Check route choice and consequences on the way back. |
| Performance | Adaptive sharpness changes render resolution under load. The earlier software adapter lost its device. | Record frame times, active resolution, GPU memory and cold versus warm transfers on an idle target device. Do not infer M4 performance from the software renderer. |

## What the tests establish

The first 0.7.4 remote check reported 87 passing tests. In `tools/tests/reports.test.mjs` the test moves patrol units to the scene and switches visibility with a boolean. In `tools/tests/harbor-arms.test.mjs` the test assigns player coordinates around a synthetic counter. Both establish useful rules. Neither exercises a real street, physical doorway or player camera.

In the first remote daytime capture, frame six showed the health HUD, minimap and Escaped message over a white scene. That proves the overlay drew. It leaves the street, patrol approach and animation unverified. The capture alone cannot identify the cause or establish a failure on the player's hardware.

For release, attach an uninterrupted run of the route above, a list of failed steps and the tested build ID. Keep unit tests for the rules and add a regression from every failed playthrough. A gallery, a passing build or a worker completion alone cannot establish playability.
