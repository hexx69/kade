# Harbor residents

Nora Vale stocks the Orchard Grocery on the south side of the park road from 08:00 to 16:00. Eli Vale covers overnight deliveries at Harbor Arms from 22:00 to 06:00. They live above Reed Barber on Waterfront Drive. Story uses the existing building entrance transforms and shop hours. Their appearance, gait and temperament use permanent character IDs. The two actors use the existing grocery and hardware wardrobes, character batches and motion library. The line reuses the city bus and the bus shelter. The second shelter is an additional instance of the existing furniture asset.

| Live path | Gates and visible result | Interruption and ending |
| --- | --- | --- |
| Morning departure or end of shift | Nora walks between the entrance and the curb, waits for the Harbor bus, approaches the right front door and sits in the cabin. At the opposite dock she steps out and walks to the entrance. The bus can take her home on the other half of the loop. | A rolling bus, wrong stop or obstructed door cannot board a passenger. If service is missed, Nora attempts the block's sidewalk route. If the shift has closed she heads home. |
| Overnight deliveries | Eli walks to Harbor Arms and checks the storefront during the night shift. The same home entrance and hour gate the return. | Fear, injury and witness calls take precedence over routine movement. Walkers recover from their current position. |
| Interact on foot | Face an available resident at conversation distance and press the assigned Interact key. The existing prompt and subtitle surface identify the speaker. | Solid cover, facing away, boarding and incapacitation gate the action. The actor pauses briefly, then continues. Lines use captions. |
| Street disputes | The existing sight and availability checks include both residents. A qualified witness stores the same incident ID as the original participants. A sibling can refer to a fight they heard about and takes a moment to look around before leaving. | A passenger in the cabin cannot act as a street witness. Family knowledge is derived from the saved eyewitness record and creates no second dispatch or firsthand report. |

The bus is a physical Traffic driver on four links of the live road graph. It obeys signals, following distance and road closures. A route blocked while a passenger is aboard waits for the link to reopen. Disabled service can release its passenger where there is safe clearance. The bus continues to circulate outside boarding hours. The sidewalk routes use metres, physical clearance checks and reduced update frequency away from the player.

Story checkpoints retain named identities, foot position and the current journey phase. A checkpoint taken while boarding or aboard restarts the resident's wait at the original stop because dynamic traffic is reconstructed on reload. A checkpoint taken during alighting resumes on the arrival side. A fresh Story started well into a shift places the worker at their workplace. That initialization records no transit event. Time advances from the running game's clock. The reduced crowd fixture and Online omit the named simulation.

Schedule and consequence reference. [Ubisoft Toronto’s Census overview](https://news.ubisoft.com/en-us/article/4po3S9Pwp1YcgBmGPmQxAh/watch-dogs-legion-the-tools-that-built-london)

## Reproduce

Open a fresh full Story at 08:00 with the clock held. Begin on Waterfront Drive outside Reed Barber near (105.64, 68.77) m. Follow Nora west to the existing shelter. The bus entrance aligns near (91.10, 71.87) m. Watch the bus leave on green, turn north at Orchard Avenue, then turn east along Tallow Street. Follow Nora from the second stop to the grocery doorway near (115.46, 10.62) m. Set the clock to 16:00 to start the return. At 02:00, start outside Harbor Arms near (116.23, 69.20) m to see Eli on duty.

Face Nora from about 1.5 m away and press Interact. Her named caption identifies the home and shift. Try again facing away or while she boards. The blocked cases leave the normal world action in place. To exercise a blocked road on the test harness, close the next graph link while the bus is stopped, compare the rider’s phase, then reopen it. A waiting resident can walk around the block if service fails to reach the stop.

The route reserves the inside curb of one block. Surviving cars retain their previous damage save IDs. The displaced parking spaces are unavailable in Story. No new model, material or recording is loaded for the residents or service.

## Review

Sol implemented this pass directly. The isolated remote build passed TypeScript, the Vite production build and all 160 tests. The new regressions use the production road graph, bus brake and door gates, economy hours, resident journey and save functions. They cover blocked links, a turn past an opposing parked vehicle, blocked boarding, physical alighting before completing the journey, missed service, a closed shift and shared incident memory.

Queued hardware Chrome ran at 1280 × 720 on an RTX 4070 SUPER. The review entered the GPU queue with 11,861 MiB free for the final route build. The comparison sampled 90 active incidental pedestrians at the 08:00 start and 37 at 02:00. Eli was on duty outside Harbor Arms at 02:00. Trusted Interact input at the grocery displayed Nora’s named caption and prompt. Trusted forward input moved the player on Waterfront Drive. The harness staged camera positions and advanced the production fixed physics step between frames to shorten the review.

The first run exposed a spawn inside the residence collider and a shelter in the door sweep. The next runs exposed a parked-car brake deadlock and a diagonal exit through curb furniture. The route now uses the bus’s planned lane for headway, reserves the inside curb and gets off straight through the door opening. Standing on the grocery sidewalk waypoint held Nora there. Moving the player let her continue. The Washington Street photograph shows how a curbside vehicle can frame a pedestrian without hiding the storefront. KADE’s wider Waterfront Drive keeps the shelter and boarding point separately readable. [Eugene Krasnaok’s morning Washington Street photograph](https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_view_from_Washington_Street_DUMBO_Brooklyn_Morning_2022.jpg)

In the full morning replay, the bus left the first stop at about 40 seconds, opened its doors at the grocery stop at about 106 seconds, and Nora walked into the grocery at (115.46, 11.32) m. The 16:00 return missed service after waiting 86 seconds. Nora took the block’s sidewalks home and reached the residence at (105.63, 68.83) m. The review exercised the walk-back branch. A bus ride home remains open for live verification.

A standard Story launch saved Nora while aboard. After Chrome reloaded the page, the browser restored one Nora with the same ID, back at the Waterfront Drive platform in the waiting phase. The fresh bus could pick her up again. The fixture used a temporary browser profile. Chrome sometimes returned a nonzero status while removing that profile after writing the captures and results.

Remote captures and logs are in `kade-build/kade-residents.iphnc5/out/`. The route, reload and night files are named `door-to-door`, `checkpoint` and `night` respectively.

Open checks include a live resident witnessing a street dispute through dispatch, accessibility across viewport sizes and controller bindings, and long-run frame timing on the 16 GB M4 Air. The browser captures were muted. Boarding uses the existing seated pose and a short transition at the door. A continuous aisle and stair animation remains open.
