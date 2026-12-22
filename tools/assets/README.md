# Approval-block assets

Run from the project root with `bash tools/assets/sync.sh <script> [arguments]`.
It syncs tools and the project contract, runs Blender on `imai-ssh.hiteshraj.com`
under `~/kade-build/assets`, and fetches finished packs. Source images and FBX
files stay on the server. The server uses portable Blender 4.5.16 LTS with
Pillow 12.0.0 and ispc_texcomp 1.0.1 for Python 3.11. Render and build jobs use
one Blender thread.

| Deliverable | Script and arguments |
| --- | --- |
| Stable source measurements | `planned.py` |
| Ground and facade scans | `build.py surfaces-block` |
| Apartment, street and yard | `kit.py yard` |
| Added street and yard dressing | `dressing.py` |
| Rocketbox heads, outfits and looks | `build.py people-kit` |
| Match the Rocketbox source against decoded KPK | `build.py match kade`, `build.py match mira`, `build.py match lineup` |
| Cracks, leaks and litter | `decals.py` |
| Rocketbox Shepherd | `dog.py` |
| KAN1 motion bank | `motion.py work/anim.kan` |
| Render the 40 looks | `build.py look-review` |
| Render Kade's motion strips | `build.py motion-review` |
| Render the yard set | `build.py yard-review` |

The motion command writes `work/anim.kan` on the server. Copy it to
`public/anim.kan` after validation. Source-staging commands print lines for the
license register. Add the verified registrations before importing. For a standalone
GLB, glTF, FBX or Blender file, use `build.py import` with its server path,
registered key, and JSON definition containing its name, stable mesh ID, a source
material name-to-material ID map, and optional scale or origin.

KPK hashes identify immutable files. The validator reloads each pack at
publication and checks binary ranges, alignment, LOD order, material partitions,
bounds, indices and weight sums. It also checks look recipes against the parts
present in the manifest. A complete 2048 BC7 A/B surface with mipmaps is
11,184,864 bytes before pack alignment and mesh data. The published packs use
1024 surfaces to fit the 8 MB cap. The server retains the original maps.

For a people release, stage the pack files and index outside `public/packs`.
Run `check_mips.py out` on the server and the independent
`scripts/check-packs.html` gate against the staged index in Chrome. The match
commands place the original FBX maps and decoded KPK under the same camera and
lighting, with both models in the shared rest pose. Verify the comparisons in
`review/`, copy the versioned pack files, then replace the live index last.

On the build server, run `bash tools/run.sh neck_fit.py <stage>` after the
final Rocketbox LOD pass. It fits every head and outfit in the staged release
to a shared, torso-weighted collar rim for its body type. Then run
`bash tools/run.sh neck_review.py <stage> <contact-sheet.png>`. The review
rasterizes each compatible pair at every head and outfit LOD combination in
five views and three poses. It defaults to Kade’s body type. Pass `--body-type all`
to include both. The review counts uncovered pixels inside the opening and
visible skin from below the fitted rim.

The dog uses its source standing pose. Animation needs a separate quadruped rig
contract, locomotion clips and four-foot contact handling. The 15-bone human
contract cannot represent it.

## Round 2 review and placement

Run stage commands on the build server with `bash tools/run.sh round2.py <action> <staging-directory>`.
The `hero`, `priority`, `lod`, `compact`, `facades` and `diner` actions build onto an isolated
copy of the previous manifest. Build `sedan` and `street` into empty directories, then run
`marks` on the street staging directory. Run `round2_budgets.py` on a copy of the diner
stage. Pass that result, the sedan directory and the street directory to `round2_unified.py`
to assemble the final live catalogue. The
`round2_review.py` script takes a review name, a baseline directory and a revised directory.
For `recovery`, give it the KAN file followed by the revised character directory.
Generate that KAN with `bash tools/run.sh motion.py work/round2-anim.kan extra recovery`.

- For apartment walls, the original identifiers are red brick. Append `@cream-brick` or
  `@stained-plaster` to `wall-standard-standard-01`, `wall-window-centered-large-01` or
  `wall-window-centered-small-01`. The bay and frame locations are unchanged. Insert
  `window-room-curtains` or `window-room-blinds` at the same bay datum as a large window.
  The `base-end-01` / `base-end-02` pieces close the skirting; centre the
  `stoop-three-tread` on the threshold, with negative Z toward the pavement.
- The Second Shift exterior parts under `facade/second-shift/` are `window-bay`,
  `corner-entry`, `awning` and `second-shift-sign`. Their placement origin is at the
  bottom centre, except for the awning, where it is at the wall's upper attachment point.
  Window and entry parts include the transparent panes. The four furnishings are
  `prop/diner-counter/main`, `prop/diner-stool/main`, `prop/diner-booth/main` and
  `prop/diner-pendant/main`.
- Sedan colour recipes use instance RGB tint on the clearcoat paint material. The RGB
  values are sage `118,138,118`, oxblood `115,54,48`, navy `53,66,86`, smoke
  `106,105,102` and cream `181,164,133`. The body, doors, wheels, glazing and lights are
  packed separately as well as in the complete parked mesh.

Use `bash tools/assets/publish_round2.sh <server-stage> ...` on the Mac to gate each
revision and replace the live manifest only after its hashed pack files are present.
The script uses `scripts/gpu.sh assets` for the Chrome gate.

### Measured distance levels

On the build server, run `bash tools/run.sh lod_validate.py <stage> <strip.png>`
after composing the live manifest. It replaces the staged thresholds using
bidirectional vertex, mid-edge and face-centre distances against LOD0 and
checks consecutive projected geometry masks in eight views at the proposed
1080p switch. The closed parked-sedan proxy uses projected exterior masks
against both LOD0 and LOD2. Texture alpha and animation are outside this
geometry check. The 15-model strip shows the two meshes at the same pixel
scale and distance for each switch.

Run `bash tools/run.sh masonry_variants.py <stage> <atlas.png>` before the
distance pass. The street layout can append `@red-brick-variation` to red
wall names or `-variation` to existing cream brick and stained plaster
variants. Each alternate keeps its source wall dimensions and openings.
Place `decal/masonry-grime-large`, `decal/masonry-leak-large` and
`decal/masonry-repair-large` facing the street, with a small offset toward
the street from the wall plane. The decal origin is at the bottom centre.

### Street tree and sedan distance levels

Copy the source release into a fresh server staging directory, then run
`bash tools/run.sh street_lods.py <stage>`. Run
`bash tools/run.sh street_lod_review.py <source> <stage> <contact-sheet.png>`
to compare adjacent levels with the same switch-distance camera and inspect
tree coverage against sky and brick. The script needs the source tree pack
with its original geometry and crossed-card level. The four-slot contract
publishes the 300-triangle crown as the furthest level. A fifth visual slot is
needed to add the original crossed cards after it. The current renderer
chooses shadows from the visual levels.

### Round 5 release and motion handoff

The pack release uses `round5_collars.py`, `round5_shirt.py`, and
`round5_fringe.py` on a fresh copy of the previous release, then
`round5_cast.py` and `round5_tyres.py patch`. Build the approved props with
`round5_props.py build <stage> water_manhole_cover modular_street_seating metal_toolbox old_tyre storm-drain utility_box_02 CoffeeCart_01`.
Run the neck audit with `--body-type all`. Use the `contact` actions and
`round5_lineup.py` on the staged release before running the browser gate.

The resolved activity source candidates are Rocketbox static takes. Each
needs retargeting and contact work before it can ship as its own new `CLIP`.

| Activity | Source take to edit | Required contact |
| --- | --- | --- |
| Carry a box | `m_trolley_idle`, with the arm timing from neutral walking | Both hands on the box through the walk |
| Sleep on a bench | `m_sit_chair_idle_relaxed_01` for breathing | Head, shoulder and hip on the bench |
| Feed birds | `m_crouch_gestic` for the starting posture | A distinct low release and hand recovery |
| Lean on a sill | `m_work_table` for upper-body weight transfer | Forearm planted at the sill height |
| Hand something over | `m_documents_out` and `m_documents_take` | Shared release point and time |
| Sweep | `m_work_mid` for timing | Two hand grips and broom-tip floor contact |

The licensed and converted assets in this release are registered in
`docs/ASSETS.md`. The source comparison sheets are under
`tools/assets/review-round5`.

## Round 6 review

Work in a copy of the active catalogue under `work/` on the build server.
Run `round6_prune.py`, `round6_collars.py`, and `round6_outfits.py` in that order.
`round6_people_review.py <stage> collars|outfits` compares the source and
packed looks at two metres. Use `round6_hold.py <stage> <baseline> <mesh...>`
to restore the prior recipes for held outfits without changing mesh IDs of
the retained catalogue. Run `neck_review.py <stage> <sheet> --body-type all`
on the resulting stage.

`round6_windows.py <stage> rooms-only` keeps the existing window frame levels
and switches the curtains and blinds to their 44- and 54-triangle levels at
10 m. Pass `candidate` to build the four-level frames with source-baked
muntins. The third level uses 164 triangles at 25 m for the large frame
and 128 triangles at 22 m for the small frame. Run
`round6_windows.py <stage> audit` to check the 2 cm bound on a 12 mm
sample grid. `round6_windows.py <before> contact <stage>` compares both
frame variants at 25 m in late sun.

Use `round6_goods.py stage <names...>` to fetch the named Poly Haven
inputs. After adding their register entries, run
`round6_goods.py build <stage> <names...>` to pack the recipes, and
`round6_goods.py contact <stage> <names...>` for the two-metre comparison.
Provide an explicit selection. The recipe list contains held candidates.
Run `round6_iron.py build <stage>` for the manhole atlas correction.
`round6_iron.py contact <before> <after>` checks the scan, prior pack and
revised iron alongside the inlet and toolbox. Run
`round6_order.py <stage>` before each publication. It prioritises player,
terrain and opening street silhouettes in the first 60 MB. The remaining
packs follow in the sequential loader. Publish through
`publish_round2.sh <stage>` and check the production build.

### Activity attachments

Run `round6_motion.py stage` to register the Rocketbox donor takes, then
`round6_motion.py build <base.kan> <output.kan>`. The converter retains the
existing bank and validates all six added clips. The positions below are
metres in right-hand bone space, relative to the **hand centre** from the
sim snapshot. Use the right hand quaternion to rotate the offset, then add
the hand centre. The render tool `round6_motion_review.py <bank> <pack-stage>`
draws contact guides over the existing player mesh. The sleeping setup uses
a bench with a seat about 0.45 m above the ground.

| Clip | Point | Right-hand local XYZ |
| --- | --- | --- |
| CARRY | Centre of a 0.35 m wide, 0.21 m high, 0.24 m deep box | `(-0.175, -0.020, -0.040)` |
| SLEEP | Bench-seat plane near the right wrist, fixed to the actor origin for placement | `(0.120, 0.020, 0.000)` |
| FEED_BIRDS | Feed release from the fingertips around 48% of the loop | `(0.000, -0.041, 0.000)` |
| LEAN_SILL | Sill top contact under the right forearm | `(0.000, 0.180, 0.000)` |
| HAND_OVER | Handheld item's transfer point around 51% of the loop | `(0.000, -0.033, 0.000)` |
| SWEEP | Broom tip, nominally 0.012 m above floor, with both hands on the shaft | `(0.000, -0.930, 0.000)` |

For the left carry grip use `(+0.175, -0.020, -0.040)`. Set the sill top
near 1.10 m. The sweep's left grip is 0.25 m higher along the shaft.

### Opening sedan and neck finish

In a fresh copy of the published stage, run
`bash tools/run.sh opening_sedan.py <stage>` and
`bash tools/run.sh neck_finish.py <stage>`. The sedan stage retains all four
parked LODs and its original atlas. Its separately streamable movable parts
have local copies of the materials they use.

Run `neck_review.py <stage> <gap-sheet.png> --body-type all` for the
pose and mixed-LOD gap matrix. Run
`neck_raking_review.py <stage> <contact-sheet.jpg>` for the 1.5 m
front, three-quarter and side views of all published looks at matching
detail levels. The test limits the 95th-percentile skin-to-skin luma
step to 14 levels and the outward silhouette step to 2.5 mm.
Cloth-covered neck edges contribute to the outline check where the neck
tangent is visible. Inspect the sheet separately for hair and collar overlap.
Publish through the independent browser gate, then run
`python3 -I scripts/order-packs.py` and confirm the parked mesh's pack stays
within `first`.
