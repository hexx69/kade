// @ts-nocheck
// The hound's model: the clips dog.ts chose, at the times it chose, and on top of them a head that keeps an eye
// on the hero, ears that turn and a tail that will not lie still.
import * as THREE from "three/webgpu";
import { color, dot, smoothstep, texture, vec3 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { DOG_CLIPS } from "../dog.ts";
import { active } from "../world.ts";
import { skinSilhouette } from "./shadow.ts";
import { skinned } from "./materials.ts";

export async function createDogModel(world, buffer, ktx) {
  const gltf = await new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  const model = gltf.scene, root = new THREE.Group(), lods = [], materials = new Map();
  root.add(model);
  model.traverse((o) => {
    const lod = /^Hound_LOD([012])$/.exec(o.userData.name ?? o.name);
    if (lod) lods[Number(lod[1])] = o;
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    const source = o.material;
    if (!materials.has(source)) {
      const base = source.map ? texture(source.map).rgb : color(source.color);
      const tone = source.map ? smoothstep(.025, .53, dot(base, vec3(.3, .6, .1))).mul(.5).add(.5) : 1;
      const m = skinned(base, tone, .6);
      m.side = THREE.DoubleSide;
      // As for the heroes: the side turned from the sun is hatched colour, not a black cut-out.
      m.emissiveNode = vec3(.14);
      materials.set(source, m);
    }
    o.material = materials.get(source);
  });

  const silhouette = lods[2] && skinSilhouette(lods[2]);
  if (silhouette) for (const level of lods) level.traverse((mesh) => { mesh.castShadow = false; });

  const mixer = new THREE.AnimationMixer(model);
  const actions = DOG_CLIPS.map((name) => {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name);
    if (!clip) throw Error(`hound.glb has no clip ${name}`);
    const action = mixer.clipAction(clip);
    action.play(); action.setEffectiveWeight(0);
    return action;
  });
  const bone = (name) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  const neck = ["Neck.1", "Neck.2", "Neck.3", "Skull"].map(bone).filter(Boolean), ears = ["EarRoot.L", "EarRoot.R"].map(bone).filter(Boolean), tail = ["Tail.1", "Tail.3", "Tail.5"].map(bone).filter(Boolean);
  const up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), parent = new THREE.Quaternion(), axis = new THREE.Vector3();
  /** Turns a bone about an axis of the world, on top of what the clip gave it. */
  const twist = (b, about, angle) => {
    b.parent.getWorldQuaternion(parent).invert();
    b.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(about).applyQuaternion(parent), angle));
  };
  const side = new THREE.Vector3();
  // Cached poses are restored before evaluating the mixer, including on a paused frame.
  const animated = [...neck, ...ears, ...tail];
  const clean = animated.map((b) => b.quaternion.clone());
  let level = -1, head = 0, clock = 0;
  const detail = (next) => {
    if (next === level) return;
    level = next;
    lods.forEach((g, i) => { g.visible = i === next; });
  };
  detail(1);

  return {
    root,
    update(k, dt) {
      const d = world.dog, h = active(world);
      root.position.set(d.prev.x + (d.pos.x - d.prev.x) * k, d.prev.y + (d.pos.y - d.prev.y) * k, d.prev.z + (d.pos.z - d.prev.z) * k);
      const yaw = d.prevYaw + Math.atan2(Math.sin(d.yaw - d.prevYaw), Math.cos(d.yaw - d.prevYaw)) * k;
      // The model looks along its own +x.
      root.rotation.set(0, yaw - Math.PI / 2, 0, "YXZ");
      model.rotation.z = d.prevPitch + (d.pitch - d.prevPitch) * k;
      animated.forEach((b, i) => b.quaternion.copy(clean[i]));
      for (let i = 0; i < actions.length; i++) {
        const length = actions[i].getClip().duration, from = d.wasTime[i], to = d.time[i];
        // A cycle that wrapped between the two steps is blended forwards, not backwards.
        const gap = to - from;
        actions[i].time = from + (Math.abs(gap) > length / 2 ? gap - Math.sign(gap) * length : gap) * k;
        if (actions[i].time < 0) actions[i].time += length;
        actions[i].time = Math.min(length, actions[i].time);
        actions[i].setEffectiveWeight(d.wasWeight[i] + (d.weight[i] - d.wasWeight[i]) * k);
      }
      mixer.update(0);
      animated.forEach((b, i) => clean[i].copy(b.quaternion));
      clock += dt;
      // The head turns to the hero as far as a neck goes, and now and then elsewhere.
      let want = Math.atan2(h.pos.x - root.position.x, h.pos.z - root.position.z) - yaw;
      want = Math.atan2(Math.sin(want), Math.cos(want));
      if (Math.abs(want) > 2.2 || d.mood === "sniff" || d.speed > 2) want = Math.sin(clock * .7) * .25;
      head += (Math.max(-1.1, Math.min(1.1, want)) - head) * Math.min(1, dt * 3);
      root.updateMatrixWorld(true);
      for (const b of neck) { twist(b, up, head / neck.length); b.updateMatrixWorld(true); }
      side.set(Math.sin(yaw), 0, Math.cos(yaw));
      ears.forEach((b, i) => {
        const flick = Math.max(0, Math.sin(clock * 1.7 + i * 2.3) * Math.sin(clock * .53 + i)) ** 3;
        twist(b, side, (i ? -1 : 1) * flick * .55);
      });
      tail.forEach((b, i) => twist(b, up, Math.sin(clock * (d.speed > .5 ? 7 : 2.4) - i * .9) * (d.mood === "sit" ? .04 : .11)));
    },
    /** `far` metres from the eye. Close enough to see inside it, it steps out of the picture. */
    seen(far) {
      root.visible = far > .75;
      detail(far < (level === 0 ? 4.4 : 4) ? 0 : far < (level === 2 ? 11.5 : 13) ? 1 : 2);
    },
    warm(on) { if (on) lods.forEach((g) => { g.visible = true; }); else { level = -1; detail(1); } },
  };
}
