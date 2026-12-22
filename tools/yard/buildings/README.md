# New York street building yard

The compositions combine existing professional Poly Haven modules with fitted, original architectural parts. All units are metres. The street front is +Z and the masonry datum is Z = 0. The secondary corner front faces +X. The yard is independent of the game catalogue.

## Reference proportions

Approximate design dimensions inferred from the study images using doors and steps for scale. These are modelling dimensions, rather than survey measurements.

| Type | Floor to floor | Opening vs. bay | Recess and trim |
| --- | --- | --- | --- |
| Lower East Side tenement | 3.05–3.2 m upper, 3.6–3.9 m shop | 0.91–1.16 m openings in 1.85–2.45 m bays | 0.17–0.23 m reveals, 0.09–0.14 m sill projection, 0.30–0.48 m cornice |
| Park Slope / Harlem row house | 2.35 m garden level, 3.3 m parlour, about 2.9 m upper | 0.92–1.2 m tall openings, three bays above | 0.18–0.22 m returns, projecting stone hoods, 1.35–1.55 m main stoop rise |
| SoHo cast iron | 3.6 m upper, 4.15 m base | 65–78% of bay, iron pilasters between openings | Sash sits behind the columns, floor belts 0.12–0.2 m out |
| Brick loft | 3.4–3.7 m upper | 2.0–2.6 m steel bays, 60–75% of module | 0.20–0.25 m returns, deep masonry piers and expressed spandrels |
| Shop | 3.45–4.15 m overall | 0.30–0.52 m bulkhead with 1.7–2.05 m clear display glass | 0.42–0.65 m recessed entry, 0.56 m fascia, 0.20 m shutter box, 2.5–4 m interior |

The tenements borrow the reading of narrow masonry piers and broad, stacked landings from images 01, 13–15 and 18. Images 07, 09 and 16 establish the deep-set doors and heavy stoop stringers. Images 03–05 establish the column rhythm. Images 06, 08 and 17 establish the heavier brick loft bays. Images 02 and 10–12 establish storefront proportions.

## Build and review

Run the Python generators from `~/kade-build/assets/buildings` on the build host. The `../sources/polyhaven` directory supplies the registered CC0 meshes and 1K surfaces. If a source glTF's buffer was archived separately, put its original URI-named buffer in the matching `models/<asset>/` directory under the build directory. The generator re-skins geometry with the shared palette and needs no upstream image atlas. The first build needed the Factory Facade and Dining Chair buffers staged in this way.

```sh
TMPDIR="$PWD" nice -n 15 taskset -c 0-3 ../runtime/blender-4.5.16-linux-x64/blender \
  -b -t 4 --python-exit-code 1 --python build.py
```

Synchronize `out/` to `public/yard/buildings/` and run `python3 tools/yard/buildings/check.py public/yard/buildings` from the project root. The gallery is served at `http://localhost:5190/tools/yard/buildings/view.html`. The view selector offers the lineup, pavement, shop, LOD comparison and roof. The same views can be selected in GPU-lock captures with `yard(view, name, light)`. The resolved value reports the backend and triangle count.

`blender-review.py` loads the two pilot GLBs independently in Blender and renders their pavement views. `references.py` maintains the Commons study list. Its `--relay` option transfers photographs to the build host when that host cannot open Commons directly.

## Integration

Select one root per instance (`near`, `mid` or `far`). Loading the whole scene as a building would draw the three coincident LODs. Use the authored wall plane `0` for placement. Each sign anchor is a child of `near`, and the index also records its facing direction and dimensions. The mesh supplies the blank board. Its marker supplies the position for lettering.

Multiply the tiled base colour by `COLOR_0.rgb` and use `COLOR_0.a` for local occlusion and wear. The gallery does this explicitly, preserves blended glass, and uses `TEXCOORD_1.x` to vary room emission in night preview. `TEXCOORD_1.y` is the shop flag. The game catalogue and material handling are unchanged and need to opt into this contract when integrating the kit.
