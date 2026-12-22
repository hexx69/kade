# New York street furniture yard

The yard contains 40 reusable pieces for the 2026 approval block, including three news-box finishes and four bag forms. Fitted designs establish the proportions. Registered Poly Haven meshes supply recognizable castings, creased bags, utility shells and cart running gear. The palette uses the same weathered metal and plaster sources as the building yard. The permanent outdoor pieces share muted greens and cast iron, while construction and traffic pieces retain stronger safety colours.

## Build and review

1. Sync this directory to `~/kade-build/assets/furniture`. Keep the registered models and shared textures in the sibling `sources/polyhaven` directory.
2. From the furniture directory run `./run.sh build.py -- --pass 3 --out round3`. The wrapper launches Blender 4.5.16 under a 4 GB systemd scope with swap disabled, nice level 15 and affinity to three cores. Set `KADE_FURNITURE_CPUS` to a three-core mask when the default host cores are busy.
3. Run `python3 check.py round3` for the independent binary checks. Transfer `round3/` to `public/yard/furniture/` with rsync.
4. Run `./run.sh review.py -- round3 views3 --street-layout` for the CPU Cycles review. It loads each exported GLB and selects its near root. Run `python3 contact.py views3` with Pillow to label the contact sheets. The review uses `../buildings/out/orchard-deli.glb` for the combined scene.

The generator assembles three triangle-budgeted levels in metres and publishes one indexed mesh per active material and functional node. Authoring, decimation and near contact-occlusion ray casts run offline. Integration can select an LOD root and batch its opaque draws by shared material. Validate the triangle totals and node paths with `check.py`, then compare the eye-level Cycles frames with the Commons studies.

## Import and placement

- Coordinates are metres, +Y up and +Z facing front. The anchor is at the foot. Place the manhole anchor at road height so its thickness extends below the road. Cut the road surface at its rim when placing it. Ground inserts include their depth in the bounds.
- Select exactly one of the three scene roots `near`, `mid` or `far`. Each root holds the body and its functional descendants. Drawing the complete scene overlays all three levels.
- The signal has separate `red`, `amber` and `green` meshes under each of `head_1` and `head_2`. `walk` and `hand` are pedestrian signal inserts. The lamp lens is `lamp`. The shelter has two blank faces `poster_1` and `poster_2`. Each blade bracket has a `sign` panel.
- The material table has six names. The six external files are two sets of three 1K surface maps. `COLOR_0.rgb` is linear tint. Use `COLOR_0.a` as local occlusion for the opaque surfaces. The glazing material uses its own blend factor. The shared base-colour maps are sRGB. Normal and ARM maps are linear.
- `index.json` records bounds and size in `[x,y,z]`, size class, estimated weight in kg or `fixed`, an AABB, exact exported triangle counts and functional node indices per LOD. The AABB is coarse placement data. Open structures such as the shelter and shed need post and roof colliders for walk-through gameplay.
- Extend the 3 m scaffold bay along X. The 3 m repeat is measured along the roof. Read the exported bounds for the base plate clearance. The tree guard is a three-sided section that aligns with the separate 1.5 m by 1.5 m tree pit.
- The review catalogue is standalone. The runtime still needs asset registration, material handling for occlusion and lens states, collision placement and per-asset LOD selection.

Photographs and full-size review frames are stored under `~/kade-build/assets/furniture/`. The published kit contains the meshes, manifest and shared surfaces. [Study and source credits](CREDITS.md)
