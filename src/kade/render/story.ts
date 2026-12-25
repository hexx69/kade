import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { color } from "three/tsl";
import { readMoves } from "../figure/moves.ts";
import { has, mark, props, task, taskTarget } from "../story/mission.ts";
import type { World } from "../world.ts";
import { ink, unlit } from "./materials.ts";

export function createStoryProps(w: World, figures: readonly { root: THREE.Object3D }[], buffer: ArrayBuffer) {
  const root = new THREE.Group();
  if (!w.story.enabled) return { root, update(_compile: boolean) {} };
  const metal = ink(color(0x8b6131)), black = ink(color(0x38332a));
  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material = metal) => {
    const m = new THREE.Mesh(geometry, mat); root.add(m); return m;
  };
  const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
  const gearPieces: THREE.BufferGeometry[] = [new THREE.TorusGeometry(.14, .042, 5, 16)];
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI * 2 / 9;
    gearPieces.push(box(.08, .09, .068).translate(0, .171, 0).rotateZ(a));
  }
  const gear = mesh(mergeGeometries(gearPieces));
  gearPieces.forEach(g => g.dispose());
  const lever = mesh(box(.46, .05, .07), black);
  lever.position.set(props.lever.x, props.lever.y, props.lever.z);
  lever.rotation.set(0, -.7, .12);
  const ring = mesh(new THREE.TorusGeometry(.19, .037, 6, 16));
  ring.rotation.set(Math.PI * .31, 0, .3);
  const regulator = mesh(box(.31, .22, .21));
  const carried = {
    spool: mesh(new THREE.CylinderGeometry(.064, .064, .11, 8), black),
    gear: mesh(gear.geometry), lever: mesh(lever.geometry, black), ring: mesh(ring.geometry), regulator: mesh(regulator.geometry),
  };
  const top = new THREE.Mesh(box(.19, .07, .15), black);
  regulator.add(top); top.position.y = .14;
  const shaft = box(.13, 1.16, .09).translate(0, .48, 0);
  const stock = box(.69, .09, .13).rotateZ(.13).translate(0, .8, 0);
  const hook = new THREE.TorusGeometry(.37, .055, 5, 15, Math.PI).rotateZ(Math.PI);
  const crown = new THREE.TorusGeometry(.12, .029, 5, 10).translate(0, 1.11, 0);
  const anchor = mesh(mergeGeometries([shaft, stock, hook, crown]), black);
  [shaft, stock, hook, crown].forEach(g => g.dispose());
  if (w.story.ring) {
    const p = w.story.ring;
    ring.position.set(p.x, p.y, p.z);
    anchor.position.set(p.x - .68, p.y + .14, p.z - .48); anchor.rotation.set(-.78, .54, -.27);
  }
  const stroke = mesh(box(.23, .015, .025), unlit(color(0xe4cb87), {}));
  const moves = readMoves(buffer);
  const spins = ["kneel", "draw", "swimForward"] as const;
  const tracks = figures.slice(0, 2).map(({ root }) => Object.fromEntries(spins.map(name => {
    const clip = moves.clips[name === "draw" ? "swordDraw" : name].clip;
    return [name, clip.tracks.map((track, i) => {
      const joint = root.getObjectByName(moves.skeleton[Math.min(i, moves.skeleton.length - 1)].name);
      const target = track.name.endsWith(".position") ? root.getObjectByName(moves.skeleton[0].name) : joint;
      const make = track.InterpolantFactoryMethodLinear.bind(track);
      return { target, sample: make(), position: track.name.endsWith(".position") };
    })];
  })));
  const hands = figures.slice(0, 2).map(({ root }) => root.getObjectByName("Bip01_R_Hand"));
  const q = new THREE.Quaternion(), position = new THREE.Vector3();
  return { root, update(compile: boolean) {
    const p = props.gear;
    if (has(w, mark.seller)) gear.position.set(9.32, 1.18, -11.63);
    else gear.position.set(p.x, p.y, p.z);
    gear.visible = compile || !has(w, mark.gear);
    lever.visible = compile || !has(w, mark.lever);
    ring.visible = compile || !!w.story.ring && !has(w, mark.ring);
    anchor.visible = compile || !!w.story.ring;
    regulator.visible = compile || w.crab.won && !has(w, mark.regulator);
    regulator.position.set(w.crab.pos.x, w.crab.pos.y + .24, w.crab.pos.z);
    const h = w.heroes[w.active], key = task(w), target = taskTarget(w, key), t = w.steps / 60;
    stroke.visible = compile || !!target && Math.abs(h.pos.y - target.y) < 3 &&
      Math.hypot(h.pos.x - target.x, h.pos.z - target.z) < 8 && t % 2.5 < .48;
    if (stroke.visible && target) {
      const offset = key === "old" || key === "seller" || key === "child" || key === "fisher" || key === "trade" ? .95 : .25;
      stroke.position.set(target.x + Math.sin(t * 5) * .13, target.y + offset, target.z + .16);
      stroke.rotation.set(0, w.camera.yaw, .31);
    }
    for (const part in carried) carried[part as keyof typeof carried].visible = compile;
    const action = w.story.action;
    if (!action.clip || action.hero < 0) return;
    const a = action.elapsed / action.duration, m = moves.clips[action.clip === "draw" ? "swordDraw" : action.clip];
    const time = m.seconds * (action.clip === "draw" ? .16 + a * .63 : a), blend = Math.min(1, a * 5, (1 - a) * 5);
    for (const { target, sample, position: translate } of tracks[action.hero][action.clip]) {
      if (!target) continue;
      const value = sample.evaluate(time);
      if (translate) target.position.lerp(position.fromArray(value), blend);
      else target.quaternion.slerp(q.fromArray(value).normalize(), blend);
    }
    const hand = hands[action.hero];
    if (hand && a > .29 && a < .84 && action.part) {
      const piece = carried[action.part];
      hand.getWorldPosition(piece.position);
      hand.getWorldQuaternion(piece.quaternion);
      piece.visible = true;
    }
  } };
}
