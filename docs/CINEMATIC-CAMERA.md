# Story cameras

## Live controls

| Input | On foot | Driving |
| --- | --- | --- |
| R | Reload the equipped firearm or kick when unarmed. | Toggle the driving cinematic. The shared default first rights a car resting on its side or roof. |
| E | Dispatch the nearby interaction through the regular Story context. | Sound the horn, including during cinematic shots. |
| V | Switch between shoulder and eye view. | End the driving cinematic. The vehicle uses its chase camera. The existing V toggle still sets the view used on foot. |
| C | Look back while held. | Return to the gameplay camera and look back while held. |
| F | Enter a nearby car. | Leave at a safe speed through a clear exit. An actual exit ends the driving cinematic. |
| F7 | Enter or leave free framing. | Enter or leave free framing from the chase view. |
| P | Save a PNG of the current game view. | Save a PNG from the active chase, cinematic or framing camera. |
| F8 | Toggle display visibility. | Toggle display visibility, including camera guidance. |

The Controls screen exposes **Driving cinematic**, **Right vehicle** and **Free framing (Story)** independently. Driving cinematic defaults to R and controller X. Recovery defaults to R on keyboard. With a dedicated recovery binding it retains the manual reset. With a shared binding, orientation decides which action receives the press. Existing custom bindings on R or F7 take priority when they conflict with a new default. On-foot reload and interaction are resolved in their own contexts.

Free framing holds the current Story simulation. Use the on-foot movement bindings or left stick, then look with the pointer or right stick. Move forward while pitched up or down to change height. The lens stays within 65 m of the player or occupied car. Geometry limits camera travel. F7 restores the play camera and clears framing input, including a held stick or pedal until it returns to neutral. Pause, menus that pause play and loss of focus also release the camera. Pointer look uses the game's existing pointer lock.

## Shot selection and ownership

`Player.step` routes the driving input edge. `DrivingCinema` owns the current subject, shot time, lens and saved chase transform. `world.turn` applies the result after updating the player camera and before garage, crowd, lighting and streaming use the viewing position. It restores the chase transform before the next physics and gameplay camera update. The second live path starts at the Free framing input in the UI and renders the current world with simulation held. Authored arrival, mission and outcome shots retain their own lifecycles. Both optional cameras are session-only. [Player input](../src/world/player.ts), [camera implementation](../src/world/player-cinema.ts), [world loop](../src/world/world.ts)

- **Tracking** runs low and behind the rear quarter. It leaves room in front of the vehicle and follows the car through a turn.
- **Roadside** holds a fixed camera roughly 1.6 m above the road reference and pans with the subject. It tries both sides and two setbacks. Below 3 m/s it gives way to another view.
- **Aerial** uses a high oblique view with lane markings, intersections and the car in the same image.
- **Orbit** rotates at street level around vehicles travelling up to 8 m/s. The other angles cover faster travel.

The director sweeps a 0.30 m lens envelope and checks sightlines to the front and rear of the car. Every displayed shot is rechecked as traffic and geometry move through it. Shot changes are cuts. Entry and manual return blend for about 0.62 s wherever visibility permits. An obstruction can force a cut or return to chase view. A blocked director retries as the car moves and shows the standard HUD until it finds a shot. A clear shot hides the speedometer, minimap and prompts while retaining pursuit and subtitle feedback. F8 remains the independent display switch.

Vehicle control stays live throughout driving cinematics. V, look-back, recovery, successful exit, a wreck, water entry, pause, focus loss and authored outcomes end the driving view as applicable. Motion effects being off, including the system preference, prevents automatic driving cinematics. Free framing is manual and remains available with reduced motion. The camera owns presentation only. World collision, vehicle state, dispatch and save data stay with their existing systems.

## Review route and open work

Tallow Street at 17:36, eastbound from x = −130 m, z = 1.8 m, in the Polestar. The roadside shot uses a curb-height view down the block, with the car interrupting the repeating facade and kerb lines. The aerial reveals the intersection behind it. Washington Street's road perspective and Empire Stores' repeating waterfront facades informed the framing. [Washington Street photograph](https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_view_from_Washington_Street_DUMBO_Brooklyn_Morning_2022.jpg), [Empire Stores photographs](https://brooklynbridgepark.org/articles/the-storied-past-of-empire-stores/)

To repeat, enter with F, hold roughly 5–6 m/s with W, then start and end the sequence with R. Try E during a shot and watch the driving display return after the exit. Enter F7 at street level, move and save a PNG, then pause and return. The focused production regressions exercise the four shots, fixed roadside station, sealed-view fallback and recovery, camera clearance and restoring camera transform, and contextual and remapped bindings.

`scripts/remote.sh check` passed TypeScript and 137 tests on the isolated candidate. It passed 142 tests after integrating the concurrent sidewalk-dispute commit. `scripts/remote.sh sync` built the browser candidate. The RTX 4070 SUPER had 11,862 MiB free of 12,282 MiB at preflight. Browser captures use reduced traffic at render scale 0.65. The staging fixture places the player and vehicle and supplies Chrome keyboard input for the actions. Visual evidence uses a WebGPU color-buffer readback under the live HUD because the headless compositor omitted the game canvas. The real P action produced an 826,076-byte PNG in the evening session.

The evening run at 1280 × 720 recorded all four angles at 5.39–5.93 m/s. E dispatched the foot interaction and, later, one driving horn. On-foot R triggered the kick. Returning to chase restored the driving HUD. Free framing moved the camera just over 5 m while the simulation clock held, and Escape ended the mode. At night, the 1728 × 1117 run remapped the cinematic to B and recovery to Y in Controls. V cancelled a driving cinematic. B was blocked on a staged overturned chassis and Y righted it. Foot framing moved the camera while the actor position and look direction held. Chrome reported a profile cleanup error after writing the night screenshots.

The daylight run at 2560 × 1440 repeated all four angles, screenshot export, display hiding and pause return. At 1600 × 1000, shared R righted a staged overturned Polestar and left the chase view active. Disabling Camera sway blocked the driving cinematic and left free framing available. Final browser build `1798062012923` repeated that check after the harness waited for the kick to finish before pressing F. The logs and readbacks are in `/tmp/kade-cinema-evidence`.

The evening curb shot picks up low sun in road reflections and leaves the far sidewalk in shade. At night the streetlights separate the car from the background. The broad, uniformly lit shop windows in the night framing shot flatten parts of the facade where the reference has smaller, varied pools of light. [Brooklyn Heights at sunset](https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_from_Brooklyn_Heights_at_sunset.jpg), [Front Street at night](https://commons.wikimedia.org/wiki/File:DUMBO,_Front_St_at_night_as_viewed_from_Manhattan_Bridge.JPG)

A complete camera inside every vehicle, portable replay or input recording, an editing timeline, keyframed camera paths and in-game video export are open. The existing V toggle supplies the on-foot eye view. A replay would need recorded simulation or scene state along with camera decisions and timing. The framing and director classes provide camera pose and shot selection as a starting point. Physical controller and mouse feel, unrestricted live traffic, long sessions and M4 Air frame-time and memory still need review.
