# KADE · Audit follow-through

Baseline 0.7.4, build e4c873b · 23 December 2026

Start with the [playability findings](PLAYABILITY-AUDIT.md), [Water Street study](HARBOR-STUDY.md) and [review standard](../.agents/skills/kade-cinematics/review.md). A task assignment is open until its result is verified. Keep the earliest failing example alongside the successful case. A later patch can invalidate a previous pass.

| Area | Baseline | Next evidence |
| --- | --- | --- |
| Driving and camera | Speed-sensitive steering, axle braking, velocity lead and manual orbit exist. The lead changes at 4 m/s and the old boom minimum is 1.6 m. | Same route at 30, 60 and 120 Hz. Crawl, steer, brake, reverse, pass a wall, orbit, release, exit. Check clearance throughout interpolation and compare field of view and return times. |
| Shops and progression | Harbor Arms purchase verified. Walls and merchandise remain generic. | Walk in without a menu, meet a clerk, interrupt a sale, return after pursuit and recover a persistent job choice. |
| Character and crowd | Cadence uses travel. Foot and hand contact unverified. | Compare stop, rotation, aim while moving, vault and injury on both heroes and a pedestrian. |
| Combat and dispatch | Two escapes verified on separate routes. A civilian can still deal damage in an idle pose. | Match contact to damage. Verify a miss, retreat, interrupted witness, dismount, cuff break, cause of death, subtitles and restart. |
| Vehicle assets | Door planes cut from existing shells. | Fit one measured vehicle to its driver and exercise each reversible pivot and a blocked door. |
| Damage | Three dent locations and blast response exist. | Compare minor and severe contacts, occupant and bystander response, cover, visible wreck and restored state. |
| Geography and runtime | Offline real-world extract exists. Production uses six blocks. | A reachable opt-in street with independently verified collision and one measured optimization. Record actual device and preset. |
| Remaining scope | The second era, complete campaign, online shared vehicles and combat, and target M4 performance have no full acceptance run. | Keep open until separately implemented and verified. The walking room only covers movement. |

## Record for each pass

Append the date, scope, build and affected area. Include the failing route, observable change, production caller, real input used, blocked case, repeat after interruption, test or capture paths, runtime cost, score with evidence, and open items. Distinguish local changes, remote verification and live deployment. If a check cannot run, explain the gap and leave it open. If another session owns the same file, merge the records without dropping either.
