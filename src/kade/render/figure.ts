// @ts-nocheck
// Both heroes share the Bip01 rig and detail groups marked `extras.lod` (near, middle, far).
import * as THREE from "three/webgpu";
import { color, dot, mix, smoothstep, texture, vec3 } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createCombatPose, SWORD_AXIS, SWORD_GRIP } from "../figure/combat.ts";
import { skeleton } from "../figure/moves.ts";
import { blade } from "../fight/state.ts";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import movement from "../data/movement.json" with { type: "json" };
import { readMoves } from "../figure/moves.ts";
import { createFluid } from "../figure/fluid.ts";
import { createPoser, groundRay, ledgeOf } from "../figure/pose.ts";
import { skinSilhouette } from "./shadow.ts";
import { createCloak } from "./cloak.ts";
import { createHair } from "./hair.ts";
import { skinned } from "./materials.ts";

function hoodOf(buffer) {
  const length = new DataView(buffer).getUint32(0, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buffer, 4, length / 4), 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, 4 + length), 1));
  geo.translate(0, -.026, -.008);
  geo.computeVertexNormals();
  return geo;
}

const TOOL_AXIS = new THREE.Vector3(0, 0, 1);
function toolGeometry() {
  const bar = new THREE.CylinderGeometry(.027, .032, .52, 7).rotateX(Math.PI / 2).translate(0, 0, .23);
  const pick = new THREE.CylinderGeometry(.012, .088, .24, 5).rotateZ(-Math.PI / 2).translate(.042, 0, .477);
  const collar = new THREE.CylinderGeometry(.047, .042, .16, 8).rotateX(Math.PI / 2).translate(0, 0, .105);
  const nose = new THREE.CylinderGeometry(.006, .028, .16, 5).rotateX(Math.PI / 2).translate(0, 0, .53);
  return mergeGeometries([bar, pick, collar, nose]);
}

function dress(root, cache, tint = null) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const s = o.material, key = s;
    if (!cache.has(key)) {
      let c = s.map ? texture(s.map).rgb.mul(color(s.color)) : color(s.color);
      if (tint && s.name === "Wardrobe") c = c.mul(color(tint));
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

  const actors = [...world.heroes, ...world.guards];
  for (const guard of world.guards) roots.push(clone(roots[1]));
  const samplers = actors.map((hero) => {
    const root = skeleton(moves);
    root.scale.setScalar((hero.name === "halvar" ? 1.86 : hero.height) / movement.heroes.kade.height);
    return createCombatPose(root, moves, hero);
  });
  world.fight.sampler = (index, out) => { samplers[index].update(1); samplers[index].blade(out); };
  const hood = hoodOf(files.hood);
  const guardTints = [0x92aeb2, 0xc99076, 0x9aa177];
  const figures = actors.map((hero, i) => {
    const root = roots[i], lods = new Map(), guard = i >= 2;
    root.traverse((o) => { if (o.userData.lod) lods.set(o.userData.lod, o); });
    if (guard) {
      const cloaks = [];
      root.traverse((o) => { if (o.name.startsWith("Cloak") || o.name.startsWith("Locks")) cloaks.push(o); });
      for (const o of cloaks) o.removeFromParent();
    }
    dress(root, guard ? new Map() : materials, guard ? guardTints[i - 2] : null);
    const silhouette = lods.has("far") && skinSilhouette(lods.get("far"));
    if (silhouette) for (const level of lods.values()) level.traverse((mesh) => { mesh.castShadow = false; });
    const height = hero.name === "halvar" ? 1.86 : hero.height;
    root.scale.setScalar(height / movement.heroes.kade.height);
    if (guard) {
      const head = root.getObjectByName("Bip01_Head");
      root.updateMatrixWorld(true);
      const mesh = new THREE.Mesh(hood, skinned(color(guardTints[i - 2]).mul(.37), color(0xdddddd).r, .86));
      mesh.scale.copy(root.scale);
      mesh.receiveShadow = true;
      head.attach(mesh);
    }
    const cloak = createCloak(root), hair = guard ? null : createHair(root);
    const poser = createPoser(root, moves), combat = createCombatPose(root, moves, hero);
    const fluid = createFluid(root, hero, i, guard ? undefined : world.heroes[1 - i]);
    const sheathed = [], shields = [];
    for (const group of lods.values()) group.traverse((o) => {
      if (o.isSkinnedMesh && o.name.startsWith("Sword")) sheathed.push(o);
      if (o.isSkinnedMesh && o.name.startsWith("Shield")) shields.push(o);
    });
    const src = sheathed[guard ? 2 : 1];
    const arm = new THREE.Mesh(src?.geometry ?? toolGeometry(),
      src?.material ?? skinned(color(0x6e5b4c), color(0xcacaca).r, .81));
    const shield = shields[guard ? 2 : 1];
    const heldShield = shield && new THREE.Mesh(shield.geometry, shield.material);
    const shieldHand = root.getObjectByName("ShieldHand");
    const weaponPoint = blade(), aim = new THREE.Vector3(), weaponOffset = new THREE.Vector3(), shieldPoint = new THREE.Vector3();
    const scale = root.scale.x, mounted = new THREE.Group();
    arm.scale.setScalar(scale); mounted.add(arm);
    if (heldShield) { heldShield.scale.setScalar(scale); mounted.add(heldShield); }
    let warm = false;
    const at = { x: 0, y: 0, z: 0, yaw: 0 }, ledge = { x: 0, y: 0, z: 0, dx: 0, dz: 0, t: 0, climb: false };
    let level = "";
    const detail = (next) => {
      if (next === level) return;
      level = next;
      for (const [name, group] of lods) group.visible = name === next;
    };
    detail(guard ? "far" : "middle");
    return {
      root, mounted,
      /** After one or more steps of the game: stand where the body is, between the last two steps. */
      update(k, dt, look: any = null) {
        // Hit stop presents the completed sweep as soon as the guard reacts.
        if (hero.fight.kind === 1 && hero.fight.struck && world.fight.freeze > 0) k = 1;
        const x = hero.prev.x + (hero.pos.x - hero.prev.x) * k, y = hero.prev.y + (hero.pos.y - hero.prev.y) * k, z = hero.prev.z + (hero.pos.z - hero.prev.z) * k;
        const travel = Math.hypot(x - at.x, z - at.z), rise = Math.abs(y - at.y);
        if (Math.hypot(travel, rise) > 1.5) { poser.reset(); cloak?.reset(); fluid.reset(); combat.resetSword(); }
        at.x = x; at.y = y; at.z = z;
        at.yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
        const grip = ledgeOf(hero, ledge);
        fluid.before();
        fluid.step(at, dt, world.fight.freeze > 0);
        poser.update(at, hero.anim, k, dt, ground, grip, fluid.dip);
        combat.update(k, ground, dt);
        fluid.apply(at, dt, look);
        hair?.(fluid.hairSide, fluid.hairBack);
        const drawn = !hero.water.mode && (hero.fight.drawn || (hero.fight.kind === 0 && hero.fight.move === "tool"));
        for (const mesh of sheathed) mesh.visible = !drawn;
        for (const mesh of shields) mesh.visible = !drawn;
        mounted.visible = root.visible;
        arm.visible = drawn || warm;
        if (hero.fight.kind === 1) {
          if (drawn) combat.driveSword(k, dt);
          else combat.resetSword();
        }
        if (arm.visible) {
          const hand = hero.fight.kind === 1 ? combat.mountSword(weaponPoint, arm.quaternion) : combat.blade(weaponPoint, k);
          if (hero.fight.kind !== 1) {
            aim.set(weaponPoint.tip.x - hand.x, weaponPoint.tip.y - hand.y, weaponPoint.tip.z - hand.z).normalize();
            arm.quaternion.setFromUnitVectors(src ? SWORD_AXIS : TOOL_AXIS, aim);
          }
          arm.position.copy(hand);
          if (src) arm.position.sub(weaponOffset.copy(SWORD_GRIP).multiplyScalar(scale).applyQuaternion(arm.quaternion));
        }
        if (heldShield) {
          heldShield.visible = drawn || warm;
          if (heldShield.visible) {
            shieldHand.getWorldPosition(shieldPoint);
            heldShield.rotation.set(0, at.yaw + (hero.fight.move === "guard" ? Math.PI : 1.82), 0);
            heldShield.position.copy(shieldPoint).sub(weaponOffset.set(-.027, 1.182, -.211).multiplyScalar(scale).applyQuaternion(heldShield.quaternion));
          }
        }
        cloak?.update(hero.water.mode === "swim" ? 1.1 : Math.min(8, travel / Math.max(dt, 1e-3)), !!grip || hero.water.mode === "swim", dt);
      },
      /** All detail levels at once, only while materials are being built. */
      warm(on: boolean) { warm = on; if (on) { for (const group of lods.values()) group.visible = true; } else { level = ""; detail(guard ? "far" : "middle"); } },
      /** Keep curls and cloth seams through conversations. Hysteresis holds the level as the camera bobs. */
      seen(distance, fov) {
        if (guard || warm) return;
        const apparent = distance * Math.tan(fov * Math.PI / 360) / Math.tan(55 * Math.PI / 360);
        detail(apparent < (level === "near" ? 5.8 : 5.3) ? "near"
          : apparent < (level === "far" ? 11.2 : 12.5) ? "middle" : "far");
      },
    };
  });
  return { figures, moves };
}
