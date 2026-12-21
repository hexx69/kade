# Brief: renderer

You own the WebGPU renderer of KADE, an original cinematic browser open-world game. Project root: /Users/zex/.t3/scratch/2026-12-21-https-chatgpt-com-share-6b2997be-393c0bd9
Read AGENTS.md, docs/ENGINE.md (threads, lessons, frame, light, budgets), docs/PLAN.md, src/shared/contract.ts and src/shared/assets.ts first. The user's bar is explicit: physically right shadows and light that visibly bounces, not "random polygons". The current goal is a free-roam SANDBOX for judging the look. Three other agents work at the same time in the same checkout: sim (crates/sim, src/sim), world and shell (src/stream, src/ui, src/main.ts, index.html), assets (tools/assets, public/packs).

YOUR FILES ONLY: src/render/** and render-test.html (a dev harness with its own test street, fake snapshots and lights, so you do not depend on the others). Do the work yourself, no subagents. No runtime dependencies. Port 5181. Do not commit; the lead commits.

An earlier agent wrote about 3,000 lines in src/render that have NEVER run; there is no worker.ts yet. Review critically, keep what is good, rewrite the rest. tsconfig uses erasableSyntaxOnly, so no parameter properties or enums.

Entry point: src/render/worker.ts, a module worker implementing ToRender/FromRender on an OffscreenCanvas. WGSL in files imported with ?raw; constants generated from contract.ts at startup. Get a correct image early, then deepen, always keeping it running:
1. Device with optional features, friendly fatal errors, device-loss reporting.
2. Built-in unit meshes with good normals and bevels; a car body that reads as a real sedan.
3. Static instances in one storage buffer with a free-list (100k); dynamic instances interpolated by ENTITY between the last two snapshots, with motion vectors; era filtering in culling.
4. GPU frustum and small-size culling, one indexed indirect draw per mesh and view; hierarchical-Z occlusion after that.
5. PBR with procedural, anti-aliased, world-space detail for every MATERIAL: wet asphalt with puddles and ripples, paving, brick, stained concrete, FACADE_OLD and FACADE_FUTURE with parallax interior rooms, neon and signs (procedural glyphs, no real text), holograms, clear-coat car paint, skin, cloth.
6. Clustered lights (1,024), spots, flicker. Physical falloff and units with one exposure.
7. Cascaded shadows for the key light with stable soft filtering; cached shadow maps for the 8-16 most important nearby local lights; screen-space contact shadows.
8. BOUNCED LIGHT as described in ENGINE.md: cascaded irradiance probes tracing a GPU-built voxel copy of the scene, multi-bounce, leak-resistant, reacting live to the era switch; plus half-res screen-space bounce/AO. Prove it with test shots: bounce on/off in an alley with one red sign.
9. Half-res screen-space reflections with roughness-aware denoising, falling back to the voxel trace, then the sky. Wet streets mirroring neon are the signature.
10. Froxel volumetric fog lit by local lights; GPU rain, splashes, drips.
11. TAA with upscaling and sharpening, bloom, auto exposure, filmic tonemap, restrained grain/vignette/aberration, optional depth of field for aiming. Dynamic resolution (50-100%) from GPU timestamps toward 13 ms.
12. Two art-directed eras blended by H.ERA_BLEND with a striking wave transition from the player.
13. ToRender "tune" (sandbox sliders and debug views) and quality levels.
14. Asset packs per assets.ts: BC7 texture arrays, static meshes with LOD selection in the cull shader, skinned characters driven by the BONE part instances (compute skinning or vertex pulling, with motion vectors and shadows), scanned surfaces overriding built-in MATERIALs with world mapping and blended with your wetness. The first real pack appears in public/packs while you work; until then make a tiny synthetic one. Skin needs a plausible subsurface approximation. Everything must also work with no packs.
Follow the lessons table: async pipelines warmed before "ready" with progress, static bind groups, no per-frame allocation, no waiting on the GPU in the frame loop. Fill STATS.

Verify constantly with scripts/shot.mjs and judge the images like an art director and lighting engineer: noise, leaks, flatness, plastic look, overexposure, shimmer, ghosting. Zero WebGPU validation errors. Test both eras, mid-switch, moving camera, and stress (50k static, 1,000 dynamic, 300 lights). Report GPU timestamp ms at 1920x1080. The budget (13 ms GPU, 3 ms CPU on this M4) is a hard requirement on "high" with dynamic resolution; cut cost before cutting bounced light or reflections. `pnpm check` must pass for your files. The Mac has 16 GB RAM and about 6 GB of disk; stop your servers and clean up.

Finish with a report under 350 words: what works, measured GPU/CPU ms per quality level, what is unfinished or looks weak, any contract problem, and screenshots left at /tmp/kade-render-{present,future,switch,bounce-on,bounce-off}.png.
