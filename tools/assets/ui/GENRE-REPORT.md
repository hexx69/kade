# Kade interface expansion

[Research and sources](../../../docs/GENRE.md) · [Four-size screenshot set](screenshots/genre/)

The expansion keeps the district survey as the visual reference. The full map uses flat parcel colours, an original waterfront and point symbols, a road-snapped destination and a shared route with the minimap. The wheel uses original line drawings and eight slots. The phone presents a short list of apps at the lower right, and the shop, saved games and status panels use the same typography and rules as Pause. The UI distinguishes arrest from incapacitation through the recovery message and keeps pursuit explicit in the HUD. It does not add weapons, police, shops, a phone service or inventory mechanics to the simulation.

## Representative captures

| Screen | Picture |
| --- | --- |
| Start and continue | [New Game](screenshots/genre/1470x890-new-game.jpg), [Continue](screenshots/genre/1470x890-title.jpg) |
| Map and HUD | [District route](screenshots/genre/1470x890-map.jpg), [vitals and ammunition](screenshots/genre/1470x890-vitals.jpg) |
| Equipment and shops | [Wheel](screenshots/genre/1470x890-wheel.jpg), [shop](screenshots/genre/1470x890-shop.jpg) |
| Phone | [Apps](screenshots/genre/1470x890-phone.jpg), [message](screenshots/genre/1470x890-phone-message.jpg), [contact](screenshots/genre/1470x890-phone-contact.jpg) |
| State and recovery | [Saves](screenshots/genre/1470x890-saves.jpg), [arrest](screenshots/genre/1470x890-arrested.jpg), [incapacitation](screenshots/genre/1470x890-down.jpg) |
| Controls | [Control table](screenshots/genre/1470x890-controls.jpg), [rebound interaction](screenshots/genre/1470x890-bindings.jpg) |
| Settings | [Display](screenshots/genre/1470x890-display.jpg), [Picture and benchmark](screenshots/genre/1470x890-quality.jpg), [City](screenshots/genre/1470x890-city.jpg), [Camera](screenshots/genre/1470x890-camera.jpg), [Audio](screenshots/genre/1470x890-audio.jpg), [Access](screenshots/genre/1470x890-access.jpg) |

## World integration

- **Input.** Read `ui.keys.bind(action)` for held input, `ui.keys.pressed(action)` for a consumed press, and `ui.keys.axis()` for the reusable movement, camera and trigger axes. Supply `inputContext()` so shared inputs distinguish foot and vehicle actions. Replace the old world listeners and gate world input during pause. The UI owns pause, map, photo, clean mode, phone and wheel opening. Use `ui.hint("Get out", "vehicle")` so prompts use the table. Keyboard, mouse and pad assignments save independently. Conflicts use the action context, so shared foot and car inputs remain valid. The pad menu uses the standard layout, with RB moving focus off the map surface into the map controls.
- **District.** Supply street name arrays in the same order as `lay.Z` and `lay.X`. Supply house footprints and named points with positions. `ui.district(data)` refreshes these when shops, missions, or the owned vehicle change. Send heading and position in a reusable `UIFrame` even while a panel is up if the simulation changes position. The router connects actual street intersections on the present rectangular network. If the world later closes streets or adds disconnected sections, feed those connections into the routing model before exposing closure-aware directions.
- **World panels.** `weapons.items()` returns up to eight items and their loaded/reserve ammunition. `weapons.equip(slot)` is the authoritative transaction. Apply `weapons.timeScale(scale)` to simulation time while the wheel is held and return to 1 on release or cancellation. Call `ui.shop(state)` at a shop and return a fresh authoritative state from `game.shop(action,id)` after buy or equip. The shop supports equipment, gun shops, clothing, food and garage catalogues. Provide `phone.read()` and optional `phone.contact(id)`; the other phone apps open the existing map, capture or settings screen. Call `ui.outcome(kind,recover)` once if the world needs a recovery screen. Pass HP, armour, stamina in 0–100 units and optionally current cash, wanted level and ammunition into `ui.frame`.
- **Saving.** Pass a stable player ID and a `newGame()` callback in `saving`. Register a snapshot provider with `ui.save.collect(fn)` and a restorer with `ui.save.restore(fn)` before calling `ui.ready()`. The New Game action leaves existing slots intact and Continue loads the most recent valid slot. Use `ui.autosave()` only at authoritative checkpoints. It respects the user preference and the world capability. Each player has one autosave and six manual slots. A damaged or newer-format slot is preserved, can be exported verbatim, and is protected from overwrite. Manual import and overwrite require a selected slot. The world defines checkpoint cadence and validates game-specific inventory IDs, physics positions and settings when restoring.
- **Quality selection.** Supply `measureQuality()` with FPS and sample count from a short representative world render. The optional sample needs at least 20 frames and the UI gives it up to 3.5 seconds. FPS below 42 selects Low, 42–64 selects Medium, 65–109 selects High, and 110 or above selects Ultra. The result and reason are saved and shown in Picture. The software fixture uses a deterministic sample to verify selection and presentation. The live world must supply the actual measurement.
- **Capture.** Pass `capture()` for a valid WebGPU render target readback. The browser fallback saves the 2D canvas in the fixture. Reacquire pointer lock opportunistically from `onResume()`. Gamepad resume and Continue after asynchronous restore may require a subsequent click on the city canvas for browser activation.

## Capability flags

Pass supported world setting keys in `supportedSettings`. The world receives the changed key or an undefined key on initialization/reset. It should apply settings to relevant subsystems when they become available. The UI automatically exposes its own working controls and gates autosave on the save capability. A preset modifies only the supported quality keys. An explicit empty list leaves only UI-owned controls visible. If the list is omitted, round-one settings already wired in the current world adapter stay available. New renderer and gameplay settings still require explicit opt-in.

| Option | Effect and support needed |
| --- | --- |
| `display` | UI requests or exits browser fullscreen from a gesture. Browser or embed policy can reject the request. |
| `aspect` | Renderer and camera must letterbox or constrain viewport and pointer coordinates. |
| `quality` | Enable when the preset's picture and population controls are wired. Measurement is optional. |
| `renderScale` | World sets the size of its render targets relative to the window. |
| `autoSharpness` | World runs adaptive resolution under the current sharpness ceiling. |
| `targetFps` | Adaptive resolution responds to the selected frame target. |
| `textures` | Select loaded texture quality and manage GPU memory. |
| `shadows` | Adjust cast-shadow quality and reach. |
| `shadowSoftness` | Select the actual shadow filter or radius. |
| `reflections` | Adjust reflections on scene materials. |
| `ambientShade` | Configure ambient occlusion quality or disable it. |
| `water` | Scale water shading and detail. |
| `grass` | Scale grass density or draw detail. |
| `particles` | Scale emitter count or resolution. |
| `postEffects` | Scale glare and lens or postprocess work. |
| `antialiasing` | Switch the world temporal anti-aliasing pass. |
| `brightness` | Adjust the game's exposure. |
| `viewDistance` | Adjust world culling and detail transition distances. |
| `people` | Adjust the active pedestrian budget. |
| `traffic` | Adjust the active car budget. |
| `variety` | Adjust the distinct pedestrian and vehicle model budget. |
| `timeOfDay` | Set the simulation clock only on startup, reset or a clock edit. |
| `timeSpeed` | Set the simulation clock multiplier. |
| `fov` | Apply a shared lens if the world uses one field of view. |
| `footFov` | Apply a separate on-foot lens. Expose this and driving FOV in place of the shared FOV when available. |
| `drivingFov` | Apply a separate driving lens. |
| `cameraDistance` | Apply following distance on foot. |
| `drivingCameraDistance` | Apply following distance in the driving camera. |
| `sensitivity` | Scale mouse look in both cameras. |
| `invert` | Invert the vertical mouse look axis. |
| `motion` | Gate camera sway and bob. |
| `vibration` | Gate gamepad haptic messages sent by the world. |
| `master` | Apply the overall mixer gain. |
| `voices` | Apply the voice mixer gain. |
| `engine` | Apply the engine mixer gain. |
| `city` | Apply the ambience mixer gain. |
| `music` | Apply the music mixer gain. |
| `subtitles` | UI gates caption text supplied in each frame. |
| `subtitleSize` | UI sets one of three caption sizes. |
| `colourVision` | UI changes vitals and pursuit colours while preserving text. |
| `routeColour` | UI changes the route on the map and minimap. |
| `hudMap` | UI gates the minimap. |
| `hudSpeed` | UI gates speed and gear. |
| `hudVitals` | Enable once health, armour or stamina are supplied. |
| `hudWanted` | Enable once pursuit state is supplied. |
| `hudMoney` | Enable once the in-game balance is supplied. |
| `hudAmmo` | Enable once loaded or reserve ammunition is supplied. |
| `hudHints` | UI gates contextual binding prompts. |
| `hudStreet` | UI gates street-name changes. |
| `showFps` | UI gates frame-rate readout. |
| `autosave` | Offered with a save provider unless the world disables automatic checkpoints. |

## Review and rights

1. The first pass showed a route drawn across a parcel, competing borders on the phone and a mostly transparent selector centre over a busy street. The next pass snapped the endpoint to a road, added subdued river markings, gave the selection label a solid field and simplified the phone rows.
2. The second pass exposed excess outer scrolling on settings and binding screens, save notifications competing with the Close button, and a projected route that could begin at an intersection away from the player's street. The next pass reduced the inner scroll region, moved modal save status down and chose the nearest road for both endpoints. The test runner now checks menu visibility rather than assuming that a successful programmatic click means a visible menu.
3. The third pass checked visible screens at four sizes, the typed capability list and the relationship between overlays and game state. The reference photo backdrop only stood in for world rendering. Final captures preserve full viewport dimensions.

The new graphics are original embedded SVG paths, DOM text and the existing project plan drawn in Canvas 2D. No third-party art, icons or maps shipped. The fixture reuses the existing project street screenshot. The research links are reference material.

World play, physical controllers, actual frame-budget selection, on-device pointer lock, audio and WebGPU capture still need a live pass. The team should also tune the visual persistence of health and pursuit in a night scene and verify manual-slot selection against actual mission checkpoints.

## Verification

- `pnpm check` and `pnpm build` passed. The repository-wide whitespace check found trailing whitespace in concurrent `src/world/city.ts` work, outside this task's edit scope.
- The fixture ran at 1470 × 890, 3000 × 1950, 1280 × 720 and 2560 × 1080 on local headless Chrome with `--disable-gpu`, while the build host was unavailable. The runner exercised title restore, route placement, hold/release on the wheel, phone pages, buying/equipping, recovery, save creation, and rebinding with a rejected conflict. At 1470 × 890 it also verified New Game, legacy-free IndexedDB restore, localStorage fallback, import, protection and export of a deliberately damaged slot, concurrent IndexedDB writes to one slot, and a simulated standard gamepad opening the wheel, selecting an item and pausing. A separately configured fixture verified that unsupported world settings stay hidden.
- The fixture JavaScript is about 63 KB minified and the shared CSS about 17 KB. No additional public graphics, fonts or audio requests were added.
