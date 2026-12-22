# Street dirt yard

The yard previews the street dressing on scanned brick, a roller shutter, wood backing, pavement and asphalt. The fixture has separate front, fence, road and approach cameras. The light button switches between low sun and a cooler, wetter night surrogate.

## Build and check

From the project root:

```sh
uv run --with numpy --with pillow python tools/yard/dirt/bake.py
node tools/yard/dirt/models.mjs
pnpm check
tools/yard/dirt/remote.sh dirt-review
```

The atlas baker needs the checked-in source art and the existing Poly Haven surface downloads under `public/yard/tex/`. The model tool takes `public/yard/dirt/pigeon.glb` and `clothesline.glb`. Their source copies are on the build host in `~/kade-build/assets/sources/mint/city-pigeon/` and `~/kade-build/assets/sources/grab3d/clothesline/`. The tool uses `sips` on macOS and Pillow on Linux. Publish only `atlas.json`, the three WebPs and `pigeon-lod.glb` and `washing-lod.glb` under `/yard/dirt/`. The other files in the ignored output are source copies or review scratch.

The remote script builds the production fixture and stages the resulting bundle in `~/kade-build/dirt-yard`. Chrome and the static server share a short, low-priority 3 GB scope on port 5393. Captures return to the ignored output directory. The optional second argument `dawn` selects an alternate Chrome configuration for diagnosing WebGPU adapter initialization. The page reports the backend, renderer, actual draw and triangle deltas, and update timing. `references.py` fetches comparison photos to a separate ignored folder.

## Wire into the approval block

Construct the layer during scene loading and include its root in the existing material warm-up. Update on the render owner before submission. The call accepts `base` as the yard root (for example `"/yard/"`), the `city.build()` result or the approval block's authored placement data, a deterministic seed and the shared night uniform.

```ts
const streetDirt = await dirt({ scene, base, city: { ...city, dirtAnchors, dirtCables }, houses, seed: 439, night: S.night });
// Before each render. Reuse the same array of player, traffic and walker positions.
streetDirt.update(dt, camera.position, nearbyMovers);
// When the block unloads.
streetDirt.dispose();
```

`houses` is an optional array of transformed surface anchors collected from placements of the authored house kit. The building index alone supplies dimensions and sign positions. Each anchor has a world-space `at: [x,y,z]`, a `kind`, and optional `yaw`, `width`, `height` and linear RGB `tint`. Wall anchors are on the receiving plane and measured at the center of the intended decal cluster. Yaw zero faces +Z. For floors, yaw zero orients the top of lettering toward −Z. The batch adds its own 4.5–7.3 mm offset. Use the actual sill, door, wall or metal plane and the actual kerb top. `fence` needs continuous wooden boards or a solid backing panel. `dirtCables` is a pair of world-space attachment points per span. Laundry uses the fire escape marker for its local position and facing.

The fallback reads `city.kerbs`, `city.trees`, `city.holes` and the road plan. For approval placement supply exact wall and shutter planes, solid fence bays, window and pole faces, door thresholds, bus stops, tree pits, drains and grates, parked-car bays, lane directions, overhead cable endpoints and escape rail positions. Use `grate` for active steam and `flock` to seed groups on open ground. The review fixture shows representative anchor types and spacing. The current game entry point is untouched.

## Source artwork

Paint, poster and sticker source sheets are original generated artwork. The final cuts, lettering refinements, two dry marker tags and wear masks are original. Asphalt, brick and leaf pixels come from the project's CC0 Poly Haven downloads. The model reductions use the CC0 sources already recorded in the asset register. Commons thumbnails are for visual study. [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Brick Wall 001](https://polyhaven.com/a/brick_wall_001), [Forest Leaves 03](https://polyhaven.com/a/forest_leaves_03), [Mint City Pigeon](https://mint.gg/free-3d-models/city-pigeon), [Grab3D clothesline](https://grab3d.com/models/props/clothesline/).
