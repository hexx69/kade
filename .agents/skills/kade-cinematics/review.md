# KADE review · aim for 10/10 in every affected area

Use for new districts, actors, props, interaction changes and performance passes. Review the [Water Street study](../../../docs/HARBOR-STUDY.md) for location and camera references. It is a proposal. Preserve current game geography until the new district is deliberately integrated.

## Start with a reproducible failure

Aim for 10 by resolving player-visible problems. Keep 8 as the minimum review threshold. Score after collecting evidence. Never tune the route or hide an expensive feature to raise the number. If all real cases pass, stop and report the evidence.

1. Save a failing route with build, starting state, control sequence, expected result and the first wrong frame or transition.
2. Find the existing owner and a working neighbouring example. Extend that path. Explain which live caller runs the change and who cleans it up.
3. Write a regression that exercises the production code. When a helper is added, cover the call site as well. Keep the baseline save and camera route for the next worker.
4. Run the identical route, its interruption and a second visit. Look for regressions in input, sound, camera, memory and earlier saves. Record open failures in [delivery](../../../docs/DELIVERY.md) with their owner.
5. For performance use the [trace comparison procedure](../../../docs/FRAME-TRACES.md). A short isolated sample is diagnostic evidence only.

## Paste into a model task

> Build one playable change in [owner files] for [location, era and time]. Study [real reference] for [dimensions, materials and wear]. At player height the first thing I should notice is [subject]. From [start], [input] should cause [visible action], [sound or subtitle], [response by another system] and [saved consequence]. Also handle [blocked attempt], [interruption] and [return after reload]. Reuse [shared state, stable ID and units]. Preserve [invariants]. Stay inside [file scope and budget]. Give the integrator the change, the production call site, what remains, and a reproducible route. Attach only evidence actually obtained. Use AGENTS.md for remote verification. No copied game assets. A missing check stays unverified.

## How to mark the work

Score each applicable area independently on the five questions below. Award 0 for missing or unverified, 1 for a partial result with evidence, 2 for a demonstrated pass. Mark unknowns explicitly. A score below eight requires a follow-up. A zero on any question, an inaccessible route, a lost save, a crash, a licensing issue or a forced quality downgrade blocks approval even if the sum reaches eight. Skip a category only with a reason. Never average away a failure. Full-game sign-off requires all areas, including multiplayer if offered. This is a proposed acceptance rubric, not a claim about player satisfaction.

1. **Intent.** Can a player identify the object or action without a debug label at the normal camera distance? Compare with a named reference and explain the adaptation.
2. **Execution.** Does the real input or simulation trigger produce believable motion, contact, timing, scale and a readable outcome?
3. **Connections.** Does at least one other system respond to the same event? Show the shared actor, location or incident ID.
4. **Resilience.** Can the player fail, interrupt, leave, return and repeat without duplicate effects, clipping or a soft lock?
5. **Cost and evidence.** Supply the before and after, build, route, tests and runtime cost on the relevant device. Report limitations. A mock, gallery or automated state change covers only its own layer.

## Required evidence by area

| Area | What to demonstrate |
| --- | --- |
| Character | Walk, sprint, stop, sidestep while aiming, vault and limp with Vera, Kade and an NPC. Compare planted foot travel against a paving joint. Show fingers and toes around the fence crest and no foot cycling into walls. |
| Civilian behaviour | Give the same person a purpose before a disturbance, a reaction during it and a believable choice afterwards. Interrupt a call and let another witness act. Check an unseen event and a repeat visit. |
| Combat | Film a guarded approach, miss, interruption, contact and recovery. Match damage to a visible strike. Check line of sight, weapon hand fit, recoil, empty magazine and cause of death. |
| Police | Record a witnessed incident, audible approach, visible dismount, cover, reacquisition, clean escape at levels one and two, and booking only after cuff contact. Re-run with a blocked lane and an interrupted witness. |
| Vehicles | Measure one cockpit around an occupant. Check the sequence from approach to exit. Compare tight and wide turns, hard braking, glass damage, a wreck, debris, nearby people and persistent state. |
| Buildings | Trace the visible opening, collider, camera and pedestrian route from the same plan. Walk past without interruption, enter, shop once, exit and come back after closing. Inspect a side and rear view. |
| District | Pick a real place and preserve one landmark, a secondary destination and an irregular shortcut. Cross a streaming seam on foot and by car. Verify navigation and collision at different heights. |
| Lighting and cinematics | Match an eye-level frame at noon, dusk and night. Explain the light source, focal point, shadow direction, reflection and audio cue. Show control restored after an interrupted camera move. |
| Interface | Use the KADE UI skill. Check pointer lock, controls, touch where supported, subtitles, full health, search and empty ammo at actual gameplay scale. Show accessible feedback without relying only on colour. |
| Progression | Show an optional choice, a different outcome after failure, checkpoint recovery, a changed later encounter and a repeated load with no duplicated reward. |
| Multiplayer | On a dedicated host test two clients, competing claims, reconnect, authority, ordinary latency, and no story slowdown on weapon selection. Mark unavailable modes honestly. |
| Performance and hosting | Record cold and warm transfer, update bytes, first input, p95 and p99 frame time, sharpness and memory after three repeated routes. State the device and preset. Do not infer laptop results from a software adapter. |

## Concrete briefs

**Diner.** At 17:30 on Washington Street, the booth frames the bridge. Rain marks stop under the awning. A customer steps aside on entry. Walking inside never opens a menu. A sale changes cash, stock and the receipt clue once. If the cashier flees, suspend the sale, let the player leave and restore the counter only when safe.

**Driver.** Build an original compact courier car around the seated driver. Supply wheel centres, steering axis, seat eye point, handles, door hinges and sill height in metres. Check entry against a parked van. A blocked door changes the approach. A damaged door changes the exit. Keep the chassis ID through the wreck swap.

**Witness.** A dockworker wheels a load toward the warehouse. A collision stops the trolley and draws a glance. Only a valid sighting can trigger the report. An interrupted call cannot dispatch twice. Follow the same witness through the reaction, retreat and return to work.

**Two eras.** Preserve the booth bolt pattern, window spacing and bridge alignment. Switch from a receipt in 2026 to the matching shrine in 2226. Change access, sound and purpose. Confirm the earlier choice changes a later route even after reload.
