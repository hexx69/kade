# Furniture yard review

The review uses the exported near meshes, a 1.5 m eye height, warm low sun and cool sky fill. Blender Cycles ran on the build host CPU, in a 4 GB scope with three-core affinity. The server furniture directory contains 14 attributed Commons studies. The photographs stayed on the build host, with temporary contact sheets used for visual comparison.

| File | Contents |
| --- | --- |
| `build.py` | 40-piece catalogue, sizing, collision AABBs, weights and export |
| `fixtures.py`, `pavement.py` | Fitted fixtures, roadway inserts, furniture, cart and roof pieces |
| `mesh.py` | Source-model reduction, UVs, wear, vertex occlusion and GLB writing |
| `review.py`, `contact.py` | CPU Cycles item and Orchard Deli pavement review, with labelled sheets |
| `check.py`, `run.sh` | Independent GLB validator and constrained Blender launcher |
| `CREDITS.md`, `references.py` | Commons study credits and reproducible image relay |
| `index.json`, `materials.json`, `tex/` | Catalogue, six material names and six shared 1K maps |

## Comparisons and changes

| Comparison | Observed in the first export | Change and recheck |
| --- | --- | --- |
| Road fixtures and wire basket against the Inwood and East Harlem street studies | Neutral metal read as brown wood under the building-yard map. The candidate lamp was a traditional lantern. | Desaturated and levelled the CC0 metal diffuse. Replaced the lantern with an original swept pole and low-profile cobra housing. The second lamp and signal frames show the new silhouettes and neutral metal. |
| Union Square and Jackson Avenue bicycle racks | The wheels read at the right scale against the rack. Frame tubes and locking hardware look simpler than the photographs. | Preserved the open wheels and spokes. Added a visible lock around the rack and frame in the close LOD. |
| Shelter frames in the South Beach and storefront photographs | Roof depth and the transparent panels read in silhouette. Roof edges and bench thickness stood out more than in the photographs. | Kept the roof drainage slope and separate poster faces. Reframed the second pass to include the roof and feet in the same shot. |
| Bronx manholes and sidewalk frames | Circular casting and raised ribs read clearly. The first inspection floor sat below the flange. | Kept the GLB top at y = 0 and added a cutout to the final review layout. |
| 47th Street cart and Lower East Side pavement | The cart had the right street height, but the counter was sparse and the umbrella too regular. Cardboard and bag folds read better than the cart sides. | Added counter bottles and a tray in the next build. The cart uses the registered chassis with an original food-service top and canopy. |
| East Harlem hydrant | The second export still shows breakup on the cast barrel and bonnet. | Allocated most of the close-mesh budget to the cast body and excluded the scan's loose chain in the next build. |
| Construction drums, soil and cast vent | Raking light exposed flat facets, a tray-like patch of soil and an overly conical vent. | The third build adds radial smoothing, an irregular soil surface, curved vent ribs and short-range vertex occlusion. |

## Verification status

The first round rendered all 40 individual pieces and the combined Orchard Deli view. I inspected all four contact sheets and the pavement render. The intermediate export was validated and the traffic signal, lamp, news box and hydrant were visually rechecked. The third export passed validation on the host and after transfer. Its last confirmed combined frame had reached Cycles sampling. The server's SSH proxy then returned `websocket: bad handshake` on repeated reconnects, so the complete final picture set remains unverified.

The published pack contains the third export. Two later generator corrections still need a server export: grouping the pedestrian icons with their respective signal nodes and narrowing the shed feet so the complete model fits the 3 m repeat. The published shed roof and repeat pitch are 3 m. Its foot plates extend the overall bounds to 3.066 m.

## Remaining appearance limitations

The shared planar maps still look more even than close-up photographs. Bus shelter glazing has little fine dirt. Asphalt and pavement wear are mostly supplied by the scene around the fixtures. The cardboard colour and shape variation, turbine foils, bicycle drivetrain, and cart countertop equipment still read as simplified at close range. Small filigree and thin wire are deliberately reduced at distance.

The work is an offline furniture pack. Game integration, collisions in motion, rainy-night appearance and GPU performance remain for the lead's review.

## Published GLBs

| File | Near | Mid | Far | KiB |
| --- | ---: | ---: | ---: | ---: |
| `traffic-signal.glb` | 2,648 | 1,004 | 288 | 286.9 |
| `cobra-lamp.glb` | 1,076 | 420 | 148 | 132.2 |
| `fire-hydrant.glb` | 1,473 | 368 | 58 | 182.1 |
| `wire-litter-basket.glb` | 1,868 | 388 | 56 | 160.2 |
| `news-box-ochre.glb` | 480 | 96 | 48 | 56.5 |
| `news-box-oxide.glb` | 480 | 96 | 48 | 56.5 |
| `news-box-green.glb` | 480 | 96 | 48 | 56.5 |
| `letter-box.glb` | 480 | 144 | 68 | 58.2 |
| `parking-meter.glb` | 368 | 96 | 44 | 41.2 |
| `locked-bicycle.glb` | 2,260 | 944 | 156 | 253.6 |
| `utility-cabinet.glb` | 4,404 | 1,130 | 190 | 401.6 |
| `fire-alarm-post.glb` | 560 | 160 | 80 | 55.7 |
| `bus-shelter.glb` | 1,080 | 312 | 192 | 139.7 |
| `park-bench.glb` | 750 | 470 | 76 | 111.6 |
| `park-railing.glb` | 744 | 156 | 96 | 80.2 |
| `tree-guard.glb` | 1,728 | 324 | 36 | 163.0 |
| `tree-pit.glb` | 2,372 | 60 | 60 | 212.2 |
| `cellar-hatch.glb` | 680 | 60 | 36 | 66.1 |
| `sidewalk-grate.glb` | 1,596 | 216 | 60 | 150.1 |
| `manhole-cover.glb` | 1,360 | 360 | 74 | 139.6 |
| `kerb-ramp.glb` | 1,814 | 68 | 14 | 134.6 |
| `construction-barrier.glb` | 4,799 | 1,150 | 194 | 323.7 |
| `traffic-cone.glb` | 520 | 192 | 48 | 45.2 |
| `traffic-drum.glb` | 486 | 234 | 53 | 49.3 |
| `dumpster.glb` | 1,712 | 292 | 72 | 163.6 |
| `rubbish-bag-1.glb` | 1,480 | 379 | 78 | 146.3 |
| `rubbish-bag-2.glb` | 1,480 | 379 | 78 | 144.2 |
| `rubbish-bag-3.glb` | 1,480 | 379 | 78 | 145.0 |
| `rubbish-bag-4.glb` | 1,480 | 379 | 78 | 141.5 |
| `rubbish-pile.glb` | 2,956 | 760 | 156 | 295.8 |
| `cardboard-boxes.glb` | 2,106 | 462 | 132 | 193.7 |
| `planter.glb` | 1,442 | 384 | 74 | 125.7 |
| `hot-dog-cart.glb` | 3,781 | 936 | 269 | 441.7 |
| `scaffold-shed-bay.glb` | 1,068 | 296 | 84 | 117.7 |
| `roof-water-tank.glb` | 2,512 | 748 | 256 | 238.6 |
| `roof-ventilator.glb` | 1,852 | 364 | 56 | 154.6 |
| `window-air-conditioner.glb` | 4,800 | 1,160 | 193 | 485.6 |
| `blade-sign-1.glb` | 400 | 112 | 64 | 50.1 |
| `blade-sign-2.glb` | 536 | 192 | 92 | 66.3 |
| `blade-sign-3.glb` | 416 | 104 | 64 | 51.7 |

GLBs total 6.17 MiB. The six maps total 1.80 MiB on disk.
The final validator printed `Validated 40 GLBs, 6 materials, 6 external 1K maps; totals [64007, 15870, 3995]`.
`pnpm check` passed. The existing Vite server returned HTTP 200 for both `/` and the furniture catalogue.
