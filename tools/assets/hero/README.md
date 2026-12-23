# Hero assets and integration

The build produces `raw/hero/player.glb`, `motion.json`, `motion-sources.json`, `action-sources.json` and licence notices. The preview loads these files directly from the repository. Keep the runtime names and contents when publishing them under `<base>/hero/`.

## Rebuild on the build server

Run in an isolated checkout or staging directory inside `~/kade-build`. Stage `raw/people/player.glb`, `raw/people/motions.glb`, and `raw/people/ROCKETBOX-LICENSE.md` from the existing people conversion. They provide the rig, meshes, UVs, and Rocketbox clips.

```sh
python3 tools/assets/people/fetch.py rocketbox player
python3 tools/assets/hero/fetch.py capture
../assets/runtime/blender-4.5.16-linux-x64/blender -b -t 4 --python-exit-code 1 \
  -P tools/assets/hero/look.py -- \
  rocketbox/Assets/Avatars/Adults/Male_Adult_07/Textures maps
PYTHONPATH=../assets/runtime/py python3 tools/assets/hero/encode.py maps
node tools/assets/hero/model.mjs raw/people/player.glb maps raw/hero
node tools/assets/hero/motion.mjs capture raw/hero/player.glb raw/people/motions.glb raw/hero
bash tools/assets/hero/fetch-cmu.sh capture/cmu
node tools/assets/hero/capture-actions.mjs capture/cmu raw/hero
cp tools/assets/hero/{100STYLE-NOTICE,CMU-NOTICE}.md raw/hero/
```

For the CMU pass, place the three skeleton-only files from the [conversion dataset](https://huggingface.co/datasets/codepawl/cmu-mocap-glb) under `capture/cmu/` as `02_05.glb` (punch/strike), `127_24.glb` (dive over and roll) and `125_06.glb` (freestyle). The full dataset and source models are unnecessary. Pass the generated JSON as one library.

The motion tool logs the candidate cycles and writes their provenance. It supports MIT fallback poses if a take is missing or does not pass the contact and speed selection criteria. Record changes to the chosen cycles in the asset register before shipping.

On the build server, run `bash tools/assets/hero/review.sh 1` and repeat with rounds 2 and 3. Each round serves the strip on port 5394 and write captures and measurements to `out/`. Run each inside a user scope with `MemoryMax=3500M` and `AllowedCPUs=8-15`. The scripts use the existing WebGPU Chrome installation and the capture helper from `scripts/shot.mjs`. The `slow` round writes walk frames spaced for quarter-speed playback. The page also has a quarter-speed mode and a callable `heroReview.set({ time, angle, light, rate, mid, freeze })` for fixed frames or continuous playback.

## Game wiring

1. Include the output in the distribution map and the loading screen. Instantiate `Hero.load({ gl, base, scene, melt, ground })` with the existing GLTF loader. The hero materials own the four character surfaces. For `ground`, cast down against walkable geometry at the supplied `x, z`, searching around the root's ground height. Return the surface elevation or the root ground height when a cast misses. This callback is on the render path. Reuse the query objects.
2. Feed `Hero.update` the interpolated capsule base in metres. Supply actual world horizontal ground velocity from the displacement after Rapier resolves the requested motion. Keep the same mutable frame object. Supply `yaw` as body heading, `wantYaw` as its desired heading when stationary, and `look` as a world point. Game-specific camera and character headings can differ.
3. Make default movement 1.45 m/s. Bind fast walk, jog, run and sprint to the game's input states and feed their resulting ground speeds to the character. The target speeds are 1.45, 2.0, 3.2, 4.8 and 6.8 m/s. Animation never moves the gameplay capsule.
4. Set `hidden` for the first-person camera or when the hero is seated inside the car. Give entry and exit their own presentation interval and align the actor root to the left door before triggering `enterCar` or `exitCar`. These actions are staged seat transitions and need car-specific door and hand alignment. Send action events as one-frame pulses or clear them between repeats. Keep the actor visible throughout visible transitions.
5. Add the shipped Rocketbox and 100STYLE entries to `docs/ASSETS.md` with the project's release acknowledgement. The lead owns that file and the game wiring.

## Action state

Set `frame.action` to a reusable `HeroActionState` with `name`, `elapsed` in seconds, an optional world-space hand `target` and optional `steering` in radians. Inspect `HERO_ACTIONS[name].duration`, `.loop` and `.contact`. The lead owns transition order and detects contact when elapsed crosses the marker. A zero marks actions that begin in continuous contact or have no discrete contact. Clamp or wrap elapsed at the controller level if the controller uses it for simulation logic.

Give door actions the handle or latch point, obstacle and water exits the top edge midpoint, and driving the steering-wheel centre. Hero solves hands within arm reach and leaves gameplay collision and root travel to the controller. Supply door, dash, seat, water or traversal geometry when evaluating positions in game.

## Apply to the crowd

1. Retarget and bake two walk ranges and a jog using the existing crowd bake in `People.bake`. Prepare per-clip phase maps so left heel strike is 0 and right heel strike is 0.5. Blend poses at the same phase with a persistent `Stride` per nearby agent. Replace the `Person.play` phase reset for gait changes with `Stride.select` and keep `Stride.phase` advancing from actual ground travel.
2. Within the near crowd tier, store a second pair of sampled rows and one gait weight per actor. Sample temporal rows in each gait and interpolate their weighted skinning matrices in `People.pose`. Apply only the incoming two-gait blend while an actor is between speed anchors. For distant actors, retain the two row reads and choose the nearest gait at the same phase. Keep stride durations and leg lengths per body type.
3. In `Melt.person`, reuse the existing skin mask and normal array. Apply a low-amplitude warm grazing term by skin mask, lower skin roughness slightly, and keep cloth and hair on their existing inexpensive path. Keep the head normal maps at the crowd's existing resolution. Use the two-lobe physical material only on the hero.
4. Bake eye specular into the face atlas for distant actors. For close crowd actors, keep painted eyes in the same layer and bake an ordinary blink animation into the existing LUT. Use the eye bone weights to restrict eyes separately only when a close-up requires them. Avoid new draw calls for the whole crowd.

## Short haircut

After the hero material build, generate the original shared scalp and strand atlas with Pillow and apply it to the fitted head in the GLB. Pass a separate output path, then move the result into `raw/hero/player.glb`.

```sh
python3 tools/assets/hero/hair-atlas.py /tmp/hero-hair.png
node tools/assets/hero/hair.mjs raw/hero/player.glb /tmp/hero-hair.png /tmp/hero-hair.glb
```

The cap sits against the original scalp and the cards follow its contour. Both use the existing `m013_opacity` material slot and bind to `Bip01_Head`. The exact node hierarchy and skin bind matrices match the source GLB. `motion.json` still resolves each joint by name. The haircut carries new original KADE artwork and uses the existing Rocketbox MIT-licensed base character.

## Close-up build

Use the uncompressed hero GLB made by the earlier material build as the input. The pass reshapes the existing facial mesh, replaces the short hair, and adds geometry and motion weights to the existing jacket. It preserves the Rocketbox rig and the separate motion library. The image script needs Python with Pillow and NumPy.

```sh
mkdir -p work/hero/maps
node tools/assets/hero/closeup.mjs extract raw/hero/player.glb work/hero/maps
python3 tools/assets/hero/closeup-maps.py work/hero/maps
python3 tools/assets/hero/hair-atlas.py work/hero/maps/hair.png
node tools/assets/hero/hair.mjs raw/hero/player.glb work/hero/maps/hair.png work/hero/hair.glb
node tools/assets/hero/closeup.mjs build work/hero/hair.glb work/hero/maps work/hero/player.glb
```

Stage the generated `player.glb` as `raw/hero/player.glb` and run `pnpm ship hero/player.glb` with the normal KTX2 packer. Keep the existing `motion.json` and notices alongside it. The linear head and body normal maps store roughness in alpha. Preserve their `_normal_roughness` texture suffix so the runtime samples that channel. The five atlases fit within 2048 px. The packed GLB has 22,758 near triangles and 5,099 far triangles, with four material slots and four mesh primitives per tier.

The game switches to the far rig mesh outside 12 m and suspends updates for the hair, clothing and facial gestures. The close mesh uses post-skinning displacement with rooted hair tips and separate jacket hem, front and cuff masks. Pose-derived capsules reduce flare near the arms, thighs and torso. Knee and elbow bend accent existing folds. Teleporting or restoring visibility clears the spring history.

Open `tools/assets/hero/view.html` with a Vite server. Use `?base=/city/&still` to inspect the packed asset. `heroReview.set({time, angle, distance, step, light, action})` captures a pose. A `step` of `1 / 15` steps the clip at 15 Hz for low-frame-rate review. `heroReview.measure()`, `heroReview.verifyActions()`, and `heroReview.verifyTransitions()` cover movement update cost, action sampling and discontinuities.
