// @ts-nocheck
// Both heroes share the Bip01 rig and detail groups marked `extras.lod` (near, middle, far).
import * as THREE from "three/webgpu";
import { color, dot, mix, smoothstep, texture, vec3 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import movement from "../data/movement.json" with { type: "json" };
import { readMoves } from "../figure/moves.ts";
import { createPoser, groundRay, ledgeOf } from "../figure/pose.ts";
import { skinSilhouette } from "./shadow.ts";
import { createCloak } from "./cloak.ts";
import { skinned } from "./materials.ts";

function dress(root, cache) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const s = o.material, key = s;
    if (!cache.has(key)) {
      let c = s.map ? texture(s.map).rgb.mul(color(s.color)) : color(s.color);
      const light = dot(c, vec3(.3, .6, .1)), face = s.name === "Skin" || s.name === "Eyes";
      c = mix(vec3(light), c, .84);
      const m = skinned(c, smoothstep(.015, .28, light).mul(.14).add(.86), face ? .22 : .73);
      m.side = s.side;
      // Light from all round, just past the print pass's shadow step: the side turned from the sun is hatched
      // colour instead of a black cut-out.
      m.emissiveNode = vec3(.14);
      cache.set(key, m);
    }
    o.material = cache.get(key);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
  });
}

export async function createFigures(world, files, ktx) {
  const loader = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  const roots = await Promise.all(world.heroes.map(async (hero) => (await loader.parseAsync(files[hero.name], "")).scene));
  const moves = readMoves(files.moves), materials = new Map(), ground = groundRay(world.physics);

  return world.heroes.map((hero, i) => {
    const root = roots[i], lods = new Map();
    root.traverse((o) => { if (o.userData.lod) lods.set(o.userData.lod, o); });
    dress(root, materials);
    const silhouette = lods.has("far") && skinSilhouette(lods.get("far"));
    if (silhouette) for (const level of lods.values()) level.traverse((mesh) => { mesh.castShadow = false; });
    const height = hero.name === "halvar" ? 1.86 : hero.height;
    root.scale.setScalar(height / movement.heroes.kade.height);
    const cloak = createCloak(root);
    const poser = createPoser(root, moves);
    const at = { x: 0, y: 0, z: 0, yaw: 0 }, ledge = { x: 0, y: 0, z: 0, dx: 0, dz: 0, t: 0, climb: false };
    let level = "";
    const detail = (next) => {
      if (next === level) return;
      level = next;
      for (const [name, group] of lods) group.visible = name === next;
    };
    detail("middle");
    return {
      root,
      /** After one or more steps of the game: stand where the body is, between the last two steps. */
      update(k, dt) {
        const x = hero.prev.x + (hero.pos.x - hero.prev.x) * k, y = hero.prev.y + (hero.pos.y - hero.prev.y) * k, z = hero.prev.z + (hero.pos.z - hero.prev.z) * k;
        const travel = Math.hypot(x - at.x, z - at.z), rise = Math.abs(y - at.y);
        if (Math.hypot(travel, rise) > 1.5) { poser.reset(); cloak?.reset(); }
        at.x = x; at.y = y; at.z = z;
        at.yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
        const grip = ledgeOf(hero, ledge);
        poser.update(at, hero.anim, k, dt, ground, grip);
        cloak?.update(Math.min(8, travel / Math.max(dt, 1e-3)), !!grip, dt);
      },
      /** All detail levels at once, only while materials are being built. */
      warm(on: boolean) { if (on) { for (const group of lods.values()) group.visible = true; } else { level = ""; detail("middle"); } },
      /** `far` metres from the eye. Under a metre there is nothing to see but the inside of him. */
      seen(far) { detail(far < 1.4 ? "near" : far < 9 ? "middle" : "far"); },
    };
  });
}
