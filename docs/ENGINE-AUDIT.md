# KADE engine audit · 23 December 2026

## Why the world feels disconnected

KADE already has fixed-step Rapier physics, a lane follower, animated crowds, damage, shops and witness checks. Each system keeps a different slice of the scene. Three concrete failures exposed the gaps.

- A car checked the lane against current positions. A walker could step off the kerb after that decision. Traffic now samples actual walker velocity once per physics step, predicts overlap with the vehicle for 2.5 seconds, and feeds the gap to its braking controller. The path check still handles stationary obstructions. Prediction assumes a straight heading and does not solve junction gridlock.
- A single delayed call blocked other reports, even from police. Dispatch now prioritizes direct sightings and holds up to four separate civilian calls. Reports of the same kind within four metres merge while pending. A caller going down cancels that call. Confirmations retain the existing 0.9 second limit.
- Gameplay saves included damage, inventory, shop state and street objects but omitted police. Confirmed heat, the last sighting and time out of view now survive reload. Units respawn. Partial arrests, pending calls and end screens do not carry into a new scene.

## Transfer, storage and startup

The local city directory is roughly 168 MiB on disk. This includes optional files. Its size is neither the transfer size of one session nor GPU usage. Previously the browser could reuse city binaries for a day and serve stale ones during revalidation for a week. There was no per-release Cache Storage archive to purge.

Production builds now generate content revisions for GLB and KTX2 files. The shared Three loader requests those revisions. A same-origin worker caches requested files only, verifies bytes before storing them, and prunes obsolete entries in kade-city-v1 when a changed worker activates. Navigation, version checks, saves, partial requests and other origins bypass it. Initial requests before control, unsupported browsers and storage failures use normal networking. Older HTTP cache entries and hashed app bundles remain subject to browser eviction. Never clear site data to perform an update.

Physics initialization and four metadata requests now overlap street loading. Garage-only texture sets wait until the garage stage and three unused surface maps are skipped. A full game still constructs the district, bakes crowd animation and warms shaders on every cold page start. Shop rooms already load by proximity. The settings for traffic and people currently limit simulation after setup. They do not select smaller atlases.

## Next engine work in dependency order

1. Build one street graph from the layout for district directions, lane choices and police approaches. Today the map assumes a connected grid and traffic makes its own choices. Test with a blocked road and require all three consumers to detour.
2. Partition static instances and collision into blocks with a shared asset reference count. Keep nearby physics active during handoffs. Verify repeated drives across the district plateau in GPU memory and preserve broken objects on return.
3. Move crowd pose baking into the asset pipeline. Profile first frame, shader warmup, upload time and peak memory separately on the target Mac. A cache hit alone cannot skip shader compilation.
4. Add a saved mission state machine. Currently losing police fires a completion camera. A real mission should require its own objectives, failure conditions and checkpoint recovery. Add a mission journal driven by that same state.
5. Keep Online disabled until an authoritative session can replicate vehicles, player state and dispatch. Verify two clients reconnect without duplicate vehicles or charges.

## Reference review

Reviewed public descriptions and design documents. No third-party game content or executable tools were imported.

- [Tool catalog](https://github.com/Ahmet-Dedeler/awesome-gta6-reverse-engineering) suggests separate asset inspection and validation tools for KADE's own source pipeline.
- [Desktop field manual](https://github.com/xpbeats00-sudo/gta6-hq) suggests linking map locations and objective progress through stable IDs.
- [Leonida design notes](https://github.com/bridge-mind/leonida/blob/main/GTA6-ANALYSIS.md) describe shared roads, event dispatch and staged acceptance checks. These are design proposals.
- [Provenance report](https://github.com/FermataRest/cyberleek-leak-research) is a media investigation. Apply provenance tracking to owned assets and exclude leaked material.
- [Sandbox project](https://github.com/Liyucheng1997/90_game-GTA6) documents scenario runs and recovery from stuck vehicles. Use reproducible traffic and pursuit scenarios on the remote host.

## 0.7 implementation pass

The following supersedes the original backlog above. External architecture references were [Recast](https://github.com/recastnavigation/recastnavigation), [3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS), [ozz-animation](https://github.com/guillaumeblanc/ozz-animation) and [Colyseus](https://github.com/Colyseus/colyseus). The runtime uses KADE code and existing dependencies.

- **Roads.** One weighted intersection graph per city layout drives turn selection, pedestrian block transitions, patrol costs and GPS. The route cache invalidates on closures. Already committed turns and queued segments remain local. Dynamic roadworks, a pedestrian navigation mesh and full queue rerouting are outstanding.
- **Districts.** Distance bands retire static instance buffers while CPU transforms, shared materials, distant silhouettes and collision stay available. A loaded shop type has one set of shared geometry. Its last distant user releases it. Full block downloads and physics streaming are still outstanding. Profile GPU residency on target hardware.
- **Crowds.** The production build samples shared clip tracks once and emits a content-addressed binary. The browser references those frames directly and retains a source clip fallback. Skeleton fitting, grip correction and final palette assembly still run at startup.
- **Night pickup.** A successful coffee purchase at the marked counter changes the objective and route. Stop in a car within seven metres of the waterfront marker for three seconds. Moving, leaving the car, a wanted level or incapacitation breaks the hold. The purchase checkpoint and completed flag survive saves. Completion adds $75 once. Escaping police alone never triggers the mission camera. This is a side job, separate from the main campaign.
- **Walking room.** On a dedicated test host with a production build and Node 22.18+, run `pnpm room`. The loopback server serves the game and its session endpoint together. Choose Online in two tabs. A single 20 Hz authority accepts directional input for up to eight participants on a bounded section of the quay. It drops stale movement and expires abandoned slots. A reconnect after expiry joins afresh. Peers use stand-in crowd models. Story saves remain separate. There is no hosted room on Vercel, account identity, shared vehicles, combat, dispatch, persistent reconnect or public matchmaking. Keep this prototype on loopback.

## 0.7.2 field notes

A fresh remote browser on 0.7.1 using the direct Story load recorded 198 revisioned city resources totaling 140,885,522 bytes in Cache Storage and 4,300,755 bytes of transfer in resource entries outside the worker. This is an approximate workload, not a billing meter. The software adapter lost its device during the session. No frame-rate claim follows from this run. A menu visit loads a character before the streets.

- **Hosting.** Versioned WebP and WASM requests join the existing model and texture cache. Visible tabs check every five minutes plus lifecycle events. Next measure production cold, warm and post-update traffic separately and split the largest crowd atlas by active cast. Preserve one material layout and check GPU residency before and after a district crossing.
- **Movement.** Test vaults under awnings and beside fences. A capsule samples the crest and landing. Sloped approaches and moving obstacles still need play review. The garage shutter can reverse on obstruction. Shop counters and decorative facades do not imply an animated door or a walkable room.
- **Driving.** Front load, powered axle and braking are class estimates. A straight-line test covers three vehicles and geometry checks cover every rig. Braking on wet curves, suspension travel, tire slip and trailer articulation need separate tests.
- **Contributions.** Run the PR workflow on a real contribution and review license terms before declaring a distribution license. Continue the unresolved 0.7 work above.

## 0.7.4 street and pursuit audit

A confirmed incident now dispatches from a road lane toward the recorded location. At levels one and two the first units arrive in marked cars. Cars brake before the officer exits on a clear side. Looking toward the player and seeing through the physics query are separate gates. A positive, fresh sight check updates the lead. Delayed calls can raise heat once, and their older positions cannot overwrite a newer sighting. After 3.5 seconds out of sight, ground units sweep the last sighting. Stay out of view for a further 16 seconds at level one or 20 at level two. A new sighting ends the countdown. The HUD shows the search area, time remaining and escape. Clearing search releases dispatch actors and cancels pending calls. Confirmed heat and the last sighting still survive a save.

Shops use the main opening in the authored front, with the room bounds, collision, furnishings and sale point specified with the same local coordinates. The menu opens through the interaction key at the counter. The retail spaces occupy the front of the building, approximately 3.2–3.5 m deep. The corner diner’s side frontage stays closed. Storefront comparison uses the New York City Landmarks Preservation Commission photographs and plans as visual references. [NYC storefront design guide](https://www.nyc.gov/assets/lpc/downloads/pdf/LPCPermitGuidebook_Chapter3_Storefronts.pdf)

### Acceptance criteria for the remaining work

| Area | Evidence in this build | Next acceptance check |
| --- | --- | --- |
| Shop interiors | Storefront assets were built as display rooms. The front portion now has collision and a sale point, with shop-specific fixtures in the existing art and new counters where needed. | Walk continuously through the main entrance, around every customer-side fixture and back out in all four rotations. Give the door its own hinge and collision, track stock and opening hours, and let a clerk greet, sell and react to trouble. Photograph the threshold and counter at day, evening and night. |
| Shared movement | The hero has sampled clips and foot IK. The crowd uses a baked pose atlas. Fallback, patrol and crowd rate follow travel, while the hero now feeds its gait the actual Rapier displacement. Vault and car entry still use action scripts. | Capture Vera, Kade and a pedestrian starting, stopping, steering and aiming at walk and run speeds, then vault at two heights. Compare foot and hand contacts and camera motion at normal speed and frame by frame. Repeated wall contact and crouch-to-walk transitions should keep planted feet stable. |
| NPCs and combat | Random window/phone stops and group chatter are live, but the crowd’s `enter` behavior still hides an actor on a timer. Reactions include flinch, flee and call. Police reuse civilian bodies and a short side-step probe for foot navigation. | Tie shop visits and conversations to physical entrances and persistent participants. Demonstrate a witnessed incident, a caller interrupted before confirmation, a second person continuing the call, a patrol using a doorway, and a lost suspect reacquired only on sight. Render a recognizable patrol uniform, visible car exit and two readable cuff contacts. |
| Car construction | The car kit uses class estimates for balance, damage geometry and per-model wheel positions. Props currently lack a common measured cockpit and panel-pivot contract. | Deliver one original car with dimensioned cross-sections, an occupied cockpit, fitted steering and controls, independent door and roof pivots, a complete opening and closing sequence, and a wreck shell aligned to the retained chassis. |
| Damage and consequences | Collision, blast and cover feed separate vehicle and walker effects. Procedural tilt and action clips carry much of the character response. | Exercise tire or glass failure, a recoverable knockdown, a fatal impact, a passenger and the same sequence after reload. Tie deformation and driver/NPC responses to the same contact with enough feedback to tell how the event happened. |
| District and presentation | Distance bands retire buffers, while collision stays resident. The city pack contains repeated placements and the first load still builds the district and warms shaders. | Compare two adjacent blocks at eye height using real-street reference photography. Record the same view by day, in the evening and at night. Measure cold load, warm load and repeated crossings on a 16 GB M4 Air before signing off on memory and frame time. |

The remote game ran both escape levels with real traffic, witnesses and Rapier collision. The scenarios injected incidents through `Play.report` and repositioned the player to exercise cover and visibility. One level-one car drove 103 m, the officer dismounted and walked another 12 m toward the player. A separate run reached the grab at 0.55 seconds, completed both cuffs and returned to the station on Continue. Native walking input crossed the Harbor Arms threshold without a menu, reached the counter and bought armour for $45. The 16:10 HUD run showed full health and measured the pistol gap narrowing from 2 to 0.9 viewport-height units under aim, then opening to 3 on recoil.

The remote Chrome compositor returned an empty WebGPU canvas for both 0.7.3 and 0.7.4. Reading the rendered texture on the same graphics host produced the player-height day, evening, night and interior views. The room is readable from the sidewalk and the street is visible from inside. The shelves, wall finish and room depth still read as a display space compared with the street-level storefront references. A continuous player-run escape around successive corners, authored patrol exits and full-body motion quality remain open.

## Engine upgrades · 23 December 2026

- The Harbor layout feeds a sparse directed road graph. GPS routes and police approaches query it. Traffic checks it for legal turns and replaces upcoming choices when a closure changes. Irregular and two-level tests require an authored ramp between layers. A driveable bridge or irregular street still needs matching lane geometry, collision and map data.
- The selected hero and street are prepared first. Repeated placements share kit preparation. A worker reads and unpacks the versioned pose library while crowd models load. Warmup targets the opening view. On Save-Data and devices reporting at most 4 GB of device memory, skip the crowd normal atlas and speculative shop fitting loads. Car, pedestrian and shop gameplay stay enabled.
- Static batches keep nearby and projected approaches resident. The last resident batch releases shared GPU geometry while CPU instance transforms, damage IDs and colliders remain available. Shops prioritize their immediate vicinity and use spare loading capacity for an approaching door. Distant pedestrians use a staggered cadence for ambient decisions. Position, crossings and traffic hazards always update, and nearby or engaged actors retain detailed behavior.
- `world.profile()` exports the recorded frame intervals, active scale and renderer counters when enabled. See [frame trace collection](FRAME-TRACES.md).

The remote TypeScript and Node suite passed all 103 tests. `scripts/remote.sh sync` built and transferred `1798038210392`. Chrome at 1280×720 and renderer pixel ratio 1 logged 25.047 s to ready for the baseline. The final build reached ready in 12.954 s cold and 11.865 s warm. The first cold gameplay render submission was at 14.331 s. Resource Timing counted 14,003,059 cold transfer bytes and excludes transfers internal to the service worker.

The interim build `1798037807065` completed three Polestar runs under keyboard input on Tallow Street after the test placed the car at the start of the lane. The car travelled 74.8–76.7 m per run. The traces recorded p50 33.3 ms, p95 50.0 ms and p99 50.0–50.01 ms, with 1–2 intervals over 50 ms. Three.js reported 803–817 MB of tracked resources at the three endpoints. Closing the center Tallow Street link changed the live graph route from `5 → 6` to `5 → 1 → 2 → 6` and traffic selected the open right turn. Reopening restored the direct route. These short traces cannot establish a memory plateau or a frame-time improvement.

The final warm run and the eye-level readback attempt encountered Vulkan allocation failures. The graphics host had another process holding 10,960 MiB of its 12,282 MiB GPU. Further GPU tests were stopped. The production release remains pending a clean cold and warm session, long repeated drives and shop returns, witness interruption and visual review, and traces on the 16 GB M4 Air. Startup still builds the full Harbor collision plan and initializes the full Story cast. Full district fetch and physics streaming are outstanding.
