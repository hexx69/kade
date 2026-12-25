import { Object3D, Quaternion, Vector3 } from "three";
import cfg from "../data/fight.json" with { type: "json" };
import { reach } from "./ik.ts";
import type { Ground } from "./pose.ts";
import type { Hero } from "../world.ts";
import { attackOf, type Blade } from "../fight/state.ts";
import type { Moves } from "./moves.ts";

export const SWORD_GRIP = new Vector3(-.217, 1.062, .092);
export const SWORD_AXIS = new Vector3(-.225, -1, -.22).normalize();
const UP = new Vector3(0, 1, 0);
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function segment(t: number, start: number, hit: number, recovery: number, first: number, last: number) {
  if (t < start) return mix(0, first, ease(t / start));
  if (t < start + hit) return mix(first, last, (t - start) / hit);
  return mix(last, 1, ease((t - start - hit) / recovery));
}

export function createCombatPose(root: Object3D, moves: Moves, hero: Hero) {
  const bones = moves.skeleton.map((b) => root.getObjectByName(b.name)!);
  const poses = Object.fromEntries(Object.entries(moves.clips).map(([name, m]) => [name, {
    ...m, samples: m.clip.tracks.map((t) => t.InterpolantFactoryMethodLinear()),
  }]));
  const saved = bones.map(() => new Quaternion()), hips = new Vector3(), hand = root.getObjectByName("Bip01_R_Hand")!;
  const spine = root.getObjectByName("Bip01_Spine")!, shoulder = root.getObjectByName("Bip01_Spine2")!;
  const grip = new Vector3(), direction = new Vector3(), tmp = new Vector3(), tilt = new Quaternion();
  const feet = ["L", "R"].map((side, i) => ({
    thigh: root.getObjectByName(`Bip01_${side}_Thigh`)!,
    calf: root.getObjectByName(`Bip01_${side}_Calf`)!,
    ankle: root.getObjectByName(`Bip01_${side}_Foot`)!,
    sole: new Vector3().fromArray(moves.sole[i].ball), planted: false, lock: new Vector3(),
  }));
  const bendAxis = new Vector3(), ankle = new Vector3(), sole = new Vector3(), target = new Vector3();
  let lastMove = hero.fight.move, contact = 0;
  const handOffset = new Vector3(.030, -.009, -.029);
  let changing = false;

  function weapon(t: number, yaw: number) {
    const s = hero.fight, a = attackOf(s.move);
    let heading = -.56, climb = .68;
    if (a) {
      const from = a.arc[0], to = a.arc[1];
      if (t < a.startup) {
        const k = ease(t / a.startup); heading = mix(heading, from, k); climb = mix(.68, s.move === "heavy" || s.move === "guardHeavy" ? 1.13 : .48, k);
      } else if (t <= a.startup + a.active) {
        const k = (t - a.startup) / a.active; heading = mix(from, to, k); climb = mix(.48, -.24, k);
      } else {
        const k = ease((t - a.startup - a.active) / a.recovery); heading = mix(to, -.56, k); climb = mix(-.24, .68, k);
      }
      if (s.stopped) { heading = to * .55; climb = .22; }
    } else if (s.move === "takedown") {
      heading = mix(-1.23, .12, ease((t - .31) / .24)); climb = mix(1.13, .06, ease((t - .31) / .24));
    } else if (s.move === "guard") { heading = -.24; climb = 1.14; }
    return direction.set(Math.sin(yaw + heading) * Math.cos(climb), Math.sin(climb), Math.cos(yaw + heading) * Math.cos(climb));
  }

  function sample(t: number) {
    const s = hero.fight, a = attackOf(s.move);
    let name = "shieldIdle", progress = (t % 2) / 2;
    if (a) { name = a.clip; progress = segment(t, a.startup, a.active, a.recovery, a.cut[0], a.cut[1]); }
    else if (s.move === "guard") { name = "block"; progress = Math.min(.43, .14 + t * 3); }
    else if (s.move === "draw") { name = "swordDraw"; progress = t / cfg.draw; }
    else if (s.move === "dodge") { name = s.dodgeClip; progress = t / cfg.dodge; }
    else if (s.move === "stagger") { name = "hit"; progress = t / .42; }
    else if (s.move === "broken") { name = "hit"; progress = .29 + .04 * Math.min(1, t); }
    else if (s.move === "fall") { name = "death"; progress = t / .92; }
    else if (s.move === "takedown") { name = "swordHeavy"; progress = segment(t, .49, .13, .73, .39, .75); }
    const m = poses[name] ?? poses.roll, moment = m.seconds * Math.min(1, Math.max(0, progress));
    contact = m.contact[Math.round(moment / m.seconds * (m.frames - 1))] ?? 0;
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.fromArray(m.samples[i].evaluate(moment));
    bones[0].position.fromArray(m.samples[bones.length].evaluate(moment));
    if (s.move === "stagger" || s.move === "broken") {
      const k = s.move === "broken" ? .32 : .38 * (1 - ease(t / .42));
      tmp.set(s.recoil.x, 0, s.recoil.z).applyAxisAngle(UP, -root.rotation.y);
      const bend = s.zone > .59 ? shoulder : spine;
      tilt.setFromAxisAngle(tmp.set(tmp.z, 0, -tmp.x).normalize(), k);
      bend.quaternion.premultiply(tilt);
    }
    root.updateMatrixWorld(true);
  }

  return {
    update(k: number, ground?: Ground) {
      const s = hero.fight;
      if (s.move !== lastMove) { for (const f of feet) f.planted = false; lastMove = s.move; }
      if (s.move === "idle" && !(s.drawn && hero.action === "idle")) {
        if (changing) { for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(saved[i]); bones[0].position.copy(hips); changing = false; }
        return false;
      }
      if (!changing) { for (let i = 0; i < bones.length; i++) saved[i].copy(bones[i].quaternion); hips.copy(bones[0].position); changing = true; }
      const yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
      root.position.set(mix(hero.prev.x, hero.pos.x, k), mix(hero.prev.y, hero.pos.y, k), mix(hero.prev.z, hero.pos.z, k));
      root.rotation.set(0, yaw, 0);
      sample(mix(s.previous, s.time, k));
      if (ground && s.move !== "dodge" && s.move !== "fall") {
        bendAxis.set(Math.cos(yaw), 0, -Math.sin(yaw));
        for (let i = 0; i < feet.length; i++) {
          const f = feet[i];
          if (!(contact & (1 << i))) { f.planted = false; continue; }
          ankle.setFromMatrixPosition(f.ankle.matrixWorld);
          sole.copy(f.sole).applyMatrix4(f.ankle.matrixWorld);
          if (!f.planted || Math.hypot(f.lock.x - sole.x, f.lock.z - sole.z) > .26) {
            f.planted = true; f.lock.copy(sole);
            f.lock.y = ground(sole.x, root.position.y, sole.z) + .018;
          }
          target.subVectors(ankle, sole).add(f.lock);
          reach(f.thigh, f.calf, f.ankle, target, bendAxis);
        }
      }
      return true;
    },
    blade(out: Blade, k = 1) {
      const t = mix(hero.fight.previous, hero.fight.time, k), yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
      grip.copy(handOffset).applyMatrix4(hand.matrixWorld);
      const dir = weapon(t, yaw), long = hero.fight.kind === 0 ? .61 : .759 * root.scale.x;
      out.base.x = grip.x + dir.x * .095; out.base.y = grip.y + dir.y * .095; out.base.z = grip.z + dir.z * .095;
      out.tip.x = grip.x + dir.x * long; out.tip.y = grip.y + dir.y * long; out.tip.z = grip.z + dir.z * long;
      return grip;
    },
  };
}
