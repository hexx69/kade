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

The dog uses its source standing pose. Animation needs a separate quadruped rig
contract, locomotion clips and four-foot contact handling. The 15-bone human
contract cannot represent it.
