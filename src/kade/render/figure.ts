// @ts-nocheck
// Kade's model in the game, one for each hero, posed by figure/pose.ts. The model is replaceable: any GLB with
// the same Bip01 skeleton and detail groups marked `extras.lod` (near, middle, far) can stand at this path.
import * as THREE from "three/webgpu";
import { color, dot, mix, smoothstep, texture, vec3 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import movement from "../data/movement.json" with { type: "json" };
import { readMoves } from "../figure/moves.ts";
import { createPoser, groundRay, ledgeOf } from "../figure/pose.ts";
import { skinSilhouette } from "./shadow.ts";
import { skinned } from "./materials.ts";

/** Ink materials for the model. Halvar wears the same clothes dyed, so the two cannot be confused. */
function dress(root, dyed, cache) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const s = o.material, key = s.name + (dyed ? "*" : "");
    if (!cache.has(key)) {
      let c = s.map ? texture(s.map).rgb.mul(color(s.color)) : color(s.color);
      const light = dot(c, vec3(.3, .6, .1)), face = s.name === "Skin" || s.name === "Eyes";
      c = mix(vec3(light), c, .84);
      if (dyed && !face && s.name !== "Teeth") c = s.name.startsWith("Hair") ? mix(c, color(0x8a7a5a), .6) : mix(c, color(0x2b4a7a).mul(light.mul(1.6).add(.45)), .65);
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

export async function createFigures(world, model, clips, ktx) {
  const gltf = await new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder).parseAsync(model, "");
  const moves = readMoves(clips), materials = new Map(), ground = groundRay(world.physics);

  // Copied before any is dressed, or the copies would inherit the first one's materials.
  const roots = world.heroes.map((_, i) => (i ? clone(gltf.scene) : gltf.scene));
  return world.heroes.map((hero, i) => {
    const root = roots[i], lods = new Map();
    root.traverse((o) => { if (o.userData.lod) lods.set(o.userData.lod, o); });
    dress(root, hero.name === "halvar", materials);
    const silhouette = lods.has("far") && skinSilhouette(lods.get("far"));
    if (silhouette) for (const level of lods.values()) level.traverse((mesh) => { mesh.castShadow = false; });
    root.scale.setScalar(hero.height / movement.heroes.kade.height);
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
        if (Math.hypot(x - at.x, y - at.y, z - at.z) > 1.5) poser.reset();
        at.x = x; at.y = y; at.z = z;
        at.yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
        poser.update(at, hero.anim, k, dt, ground, ledgeOf(hero, ledge));
      },
      /** All detail levels at once, only while materials are being built. */
      warm(on: boolean) { if (on) { for (const group of lods.values()) group.visible = true; } else { level = ""; detail("middle"); } },
      /** `far` metres from the eye. Under a metre there is nothing to see but the inside of him. */
      seen(far) { detail(far < 1.4 ? "near" : far < 9 ? "middle" : "far"); },
    };
  });
}
