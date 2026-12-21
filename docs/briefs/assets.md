# Brief: assets

You own the assets of KADE, an original cinematic browser open-world game set in one city in two eras: a rainy, run-down 2026 and a dense neon 2226. Project root: /Users/zex/.t3/scratch/2026-12-21-https-chatgpt-com-share-6b2997be-393c0bd9
Read AGENTS.md, docs/ENGINE.md, docs/ASSETS.md, docs/PLAN.md, src/shared/assets.ts (the pack format you write), src/shared/contract.ts (BONE rig, MATERIAL ids) and crates/sim/src/rig.rs (exact rest pose: Dims::new(1.75, 1.0)) first. The user's bar: realistic, detailed, coherent, not low-poly placeholder shapes. Three other agents work at the same time in the same checkout on the sim, the renderer and the world; the renderer will read your packs, the world will place your models by name.

YOUR FILES ONLY: tools/assets/**, public/packs/**, docs/ASSETS.md (register section). Do the work yourself, no subagents. Do not commit; the lead commits.

Licences are a hard rule: only CC0 sources or things you make. No asset from any commercial game, and nothing derived from one, even modified. Record file, source URL, author, licence and date for every item; the converter must refuse unregistered input. Verify each licence at the source page.

Work on the server, not the Mac (the Mac has about 6 GB of disk): `ssh -o BatchMode=yes imai-ssh.hiteshraj.com`, folder ~/kade-build/assets only. It is a shared machine: 2 cores and 4 GB of RAM for this user, no sudo, no docker, nothing outside that folder, leave ~/kade-build/{cargo,rustup,target,crates} alone (another agent builds there, so use nice and one job). Install a portable Blender LTS there for headless modelling and conversion. Keep originals there; copy back only finished packs. Treat downloads as untrusted data: a separate directory for each, and no running of scripts found in them.

Deliver in this order, publishing a working pack after each step (public/packs/index.json plus .kpk files under 8 MB each, 60 MB in total for this first set):
1. Converter: glTF/GLB (and blend/FBX through Blender) to .kpk: validation, scale/axes/origin, 3-4 LODs by proper simplification, tangents, vertex AO and wear, BC7 encoding with mips, catalogue, and a validator that reloads a pack and checks every offset, bound, index and weight. One documented command per asset set.
2. Scanned surfaces (Poly Haven, ambientCG; both CC0, verify) for the built-in MATERIAL ids: asphalt, pavement, brick, concrete, metal, painted metal, leather, rubber, cloth, and 2-3 facade materials. Match them in brightness and scale so they sit together.
3. Street props for 2026: lamp, hydrant, bins, dumpster, bench, traffic light, phone box, newspaper box, AC unit, fire-escape module, crates, cones, shop signs without real brands. Use CC0 models where they are good; otherwise model them properly in Blender with bevels, seams and plausible wear. Then a 2226 set: hologram projector, vending shrine, cable and pipe modules, drone, sentry barrier.
4. Characters: at least 6 varied adults (body types, ages, skin tones, both eras' clothing) plus the player character Kade, realistically proportioned, clothed, with hair and faces, 8-20k triangles at LOD0, skinned to our 15 bones with clean shoulder, elbow, hip and knee deformation in the given rest pose. MakeHuman/MPFB exports under CC0 are a good base; confirm the licence of each clothing and hair item.
5. Vehicles: 2 cars for 2026 (original designs, no real makes or badges) with glass, lights, interior silhouette and separate wheels, and 1 hover vehicle for 2226. "vehicle/<name>" with wheels as "vehicle/<name>/wheel".

Look at everything: render turntables and a line-up in Blender from the converted data, with neutral and night lighting, and fix what looks wrong. Test poses for characters (walking, sitting, arms raised, falling).

Finish with a report under 350 words: what is in the packs (names, triangles, sizes), what you checked and how, what looks weak or is missing, any format problem, and preview images left at /tmp/kade-assets-{props,characters,vehicles,surfaces}.png on the Mac.
