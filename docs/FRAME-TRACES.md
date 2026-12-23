# Comparing KADE frame times

Capture on an idle dedicated host under AGENTS.md. Use a fixed render scale and record the actual pixel ratio. Choose a route before changing the build. Match the camera, crowd seed, vehicle, weather, time, display refresh, power mode and browser. Separate cold launches, warm launches and first runs after updates. Do not include background tabs or pauses in a route. Keep unexpected long frames.

Repeat each route three times for at least 90 seconds after warm-up. Include a stationary wall orbit, a sprint into a populated shop and a drive across a district boundary and back. For the wall baseline see [driving audit](DRIVING-AUDIT.md). Compare each matched pair and include the worst run.

Save two JSON objects outside the repository, one per file. Each needs a nonempty scenario, device, preset and build string, numeric width and height in CSS pixels, pixelRatio and framesMs, an array of positive elapsed milliseconds between consecutive presented animation callbacks. Include browser, seed, cacheState and autoSharpness for stronger matching. Record actual resolution changes separately. Matching final pixel ratios cannot prove a fixed scale throughout a run.

    node tools/profile-compare.mjs before.json after.json

The command rejects mismatched conditions and fewer than 100 intervals. It returns nearest-rank p50, p95, p99 and worst milliseconds, the count above 50 ms and hitches per minute. Deltas are candidate minus baseline. Positive values mean slower frames or more hitches. A warning is a reason to investigate. Frame intervals alone do not distinguish CPU, GPU, display scheduling or network stalls.

Report startup bytes, first controllable frame, peak memory and retained resources after each return alongside the timing report. Check the actual UI and physical contacts at the same settings. Keep raw traces outside the web bundle.

## Recording a gameplay trace

Open the game with `?profile=tallow-drive&res=1`. Use the same viewport, renderer pixel ratio and picture settings on both builds. Set the desired preset before starting. Once the opening view has warmed up, run `world.resetProfile()` in the browser console and take the route. Export from Chrome DevTools with `copy(JSON.stringify(world.profile("tallow-drive", "M4 Air 16 GB")))`, then save the clipboard as a JSON file. Pass the actual machine label in place of the example. On the remote host, pass `JSON.stringify(world.profile(...))` as part of a shot evaluation or log the JSON from the route script.

The snapshot includes unclamped animation callback intervals in chronological order, nearest-rank p50, p95 and p99, and the number of intervals over 50 ms. It also includes viewport and canvas dimensions, device and renderer pixel ratios, load milestones, draw calls, triangles and Three.js tracked resource counts and bytes. Frame intervals are presentation cadence estimates. The memory numbers cover allocations tracked by Three.js and the draw statistics describe the sampled frame. The first playable milestone is the first render submission after the gameplay UI releases control.

Recording starts only with `profile` in the URL. Pauses and hidden-tab gaps are excluded. A resolution or settings change starts a new buffer so one trace does not combine two configurations. The buffer keeps its latest 32,768 intervals.
