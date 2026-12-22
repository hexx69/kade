# Engine design

## Threads
```
main thread      input, DOM UI, audio start       -- writes INPUT (shared memory)
sim worker       Rust/wasm, fixed 60 Hz           -- reads INPUT, writes SNAPSHOT (four slots)
render worker    WebGPU on an OffscreenCanvas     -- reads SNAPSHOT, writes STATS
stream worker    fetch + decode + cache (OPFS)    -- posts chunks to sim and render (transferables)
```
The wasm module has ordinary, non-shared memory and one thread. The sim worker copies its snapshot into shared memory.
That avoids nightly Rust and wasm threads while keeping every thread independent: a slow GPU frame never slows physics, and
a slow physics step never drops a camera frame, because the renderer interpolates between the last two snapshots.
More sim threads can be added later as separate wasm instances (crowd, navigation), not by sharing one heap.

## Lessons from shipped browser ports, and what we do about them
Learned from the public browser layer of an existing large port (its comments and published teardowns). Techniques only.

| Problem they measured | Our rule |
|---|---|
| WebGPU objects cannot cross threads | One worker owns the device and every GPU object |
| 2,700+ CPU-recorded draws per frame, each costing microseconds | GPU culling and one indirect draw per mesh bucket: CPU cost is independent of object count |
| String pipeline keys cost ~15% of the GPU worker | Pipelines are a fixed, named set. No runtime cache lookup |
| Short-lived per-draw objects cost ~14% in GC | No per-frame allocation |
| One `writeBuffer` per draw cost ~10% | At most a handful of `writeBuffer` calls per frame, one per buffer |
| Synchronous pipeline creation stalled everything for tens of ms | Async creation, warmed during loading |
| New areas hitched from hundreds of new pipelines | Uber-shaders driven by a material table: new content adds data, not pipelines |
| Two frames in flight capped the frame rate by round trip | Do not wait on `onSubmittedWorkDone` in the frame loop |
| Redundant state calls each cost validation time | Render bundles or minimal state changes |
| Address maths with `>> 2` broke above 2 GB | Use `/ 4` or `>>> 2` on any address |
| Fetching from many threads leaked ~1.5 GB of dead buffers | One stream worker; stream response bodies straight to OPFS |
| Blocking reads waited 6.6 s behind prefetch | Two priorities; urgent requests always jump the queue |
| Thousands of small requests | Assets ship as packs of about 4 MB, immutable, content-hashed |
| The same boot set every time | A recorded boot manifest is fetched in parallel with the engine |
| Hosts answered 503/429 under load | Retry with growing, jittered waits |
| Bind groups grew until the device was lost | Static bind groups; nothing is created per frame |
| Windows timers coalesced to 15.6 ms | Sim loop is driven by an accumulator, never by trusting the timer interval |
| 21 GB of files broke the free Vercel limit | Vercel hosts code only. Assets go to object storage |

## Frame (render worker)
1. Upload the interpolated dynamic instances and the frame uniforms.
2. Compute: cull all instances for the camera and each shadow cascade; write indirect arguments and visible lists.
3. Compute: assign lights to clusters (16 x 9 x 24).
4. Shadow cascades (3; the far one updates every other frame).
5. Depth + normal/roughness prepass.
6. Half resolution: ambient occlusion, then screen-space reflections for wet and glossy surfaces.
7. Main HDR pass: uber PBR, clustered lights, procedural material detail, wetness, emissive windows and signs.
8. Volumetric fog, rain, particles.
9. Temporal anti-aliasing with upscaling, bloom, exposure, filmic tonemap, grain, lens effects.

## Light (why the picture should look real)
Everything is physically based: energy-conserving BRDFs, inverse-square falloff, one exposure for the whole scene.
**Bounced light is a required feature.** A camera-centred, cascaded grid of irradiance probes is updated a few thousand rays
per frame by tracing a coarse voxel copy of the static scene (built on the GPU from the instance buffer) that stores
albedo, emission and last frame's lighting, so light bounces more than once. Visibility-weighted probe sampling prevents
leaks through walls. Half-resolution screen-space bounce adds the close detail. A red sign must tint the wet wall, the
pavement and the person standing beside it, in both eras, live, including during the switch.
Contact shadows cover what the cascades are too coarse for. The most important nearby lights cast real shadows.

## Assets
`src/shared/assets.ts` defines packs. Built-in unit meshes are placeholders and distant detail; what the player sees up
close should come from packs: scanned surfaces, real props, vehicles and skinned characters (rig: `BONE` in the contract).
The game must run without any pack, and improve as packs arrive.

## Budgets (M4, 1080p output, 60 fps)
| Item | Budget |
|---|---|
| GPU frame | 13 ms, dynamic resolution between 50% and 100% keeps it there |
| Render worker CPU | 3 ms |
| Sim step | 5 ms average, 8 ms worst |
| GPU memory | 1 GB high, 400 MB low |
| JS + wasm memory | 700 MB |
| First playable download | 150 MB at full scope; the foundation build should be under 5 MB |
| Static instances resident | 100,000 |
| Full-AI people / simplified people | 40 / 300 |
| Active ragdolls | 8 |

A feature that breaks a budget ships behind a quality level or does not ship.

**Only sustained speed counts (measured 2026-12-22).** The target Mac has no fan. After five minutes the block held 59 presented frames/s at 50% internal scale
but only 20 at 75%, although a cold run measured 12 ms and page callbacks claimed 39/s. So: measure presented frames after five warm minutes, log
memory pressure, and aim for a cold GPU frame of 7-8 ms. Sharpness comes from reconstruction at 55-67% scale, not from brute force.

## Content rules
- **Chunks** are 64 m squares, addressed by `cx,cz`, loaded around the player and dropped with hysteresis.
- **Both eras live in the same chunk.** Every instance, light and collider has an era mask. The switch changes a uniform
  and a mask, so it is instant and needs no loading.
- **Generated or built, same format.** Procedural chunks and later artist-made ones produce identical `WorldChunk` data.
- **Missions, dialogue and cutscenes are data**, never engine code.

## Active ragdolls (the Euphoria-style layer)
Limp -> driven -> behaving. Bodies are joint chains with PD motors following a pose, each with a torque limit.
Balance compares the capture point with the feet: small errors are corrected by ankles and hips, larger ones by a step,
beyond that the body gives up and falls protectively. Behaviours (stagger, brace, clutch wound, protect head, get up)
set pose targets and strengths; they never set transforms. Physics takes over only after a disturbance.

## Simulation level of detail
Near: full behaviour, perception and collision. Mid: path following, no perception. Far: position along a lane or
pavement only. Promotion and demotion happen off-screen where possible, with a fixed per-tick budget.

## Measuring must not cost frames (found 2026-12-22)
Resolving, copying and mapping GPU timestamps every other frame made Smooth miss 7.3% of its frames (55.6/s). With only that switched off, the same scene presented
59.98/s with 0.03% missed over 60 s (headless Chrome, 55% scale). An empty page held 60.00. Rules: no GPU readback in normal play; measure with presented frames; use
timestamps only in tests or while the overlay is open. Always compare a performance fault with an empty page first, and suspect the instruments before the picture.
The switched-off part was the resolve/copy/map of timestamps **and** of indirect draw counters. Sparse reading (every 30 frames) missed 4.14%, but that run began at load average
21 against 2 for the clean one, so its cause is open; readback stays off in play. All earlier Smooth results and the failed Cinematic runs at 85% and native were taken with
readback and must be measured again; GPU ms per pass from then only show where work is, not what the game can hold.
A sustained run counts only if the machine is quiet: load average below 4 at the start and noted at the end, together with swap.

## Headroom (found 2026-12-22)
With readback off, Smooth at 55% gave 0% missed in one fresh page and 4.92% in the next, same work. The bad page showed device utilization 87% median / 99% p95 against 83 / 87.
The desktop alone (video wallpaper, browsers) uses 18% median with peaks of 56%. The game must share the GPU. **Gate for Smooth: three fresh pages, each under 0.5% missed, device
utilization p95 at most 80%.** Read it without sudo: `ioreg -r -d 1 -w 0 -c IOAccelerator` ("Device Utilization %"). One clean minute proves nothing.
