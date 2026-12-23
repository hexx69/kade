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
