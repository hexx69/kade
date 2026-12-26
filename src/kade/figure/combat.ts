import { Object3D, Quaternion, Vector3 } from "three";
import cfg from "../data/fight.json" with { type: "json" };
import { createSwordArm, reach, twist } from "./ik.ts";
import type { Ground } from "./pose.ts";
import type { Hero } from "../world.ts";
import { attackOf, blade, type Blade, type Move } from "../fight/state.ts";
import { cutBlade, cutOf, GRIP_TO_EDGE, SWORD_REACH } from "../fight/cuts.ts";
import type { Moves } from "./moves.ts";

export const SWORD_GRIP = new Vector3(-.217, 1.062, .092);
export const SWORD_AXIS = new Vector3(-.225, -1, -.22).normalize();
const UP = new Vector3(0, 1, 0);
const READY_AXIS = new Vector3(-.414, .629, .659).normalize();
const READY_SWORD = new Quaternion().setFromUnitVectors(SWORD_AXIS, READY_AXIS);
// Shield-idle wrist in the baked rig. This fixes the hilt and crossguard in the same palm space
// during the draw, the cut and the move that follows it.
const HAND_TO_SWORD = new Quaternion(-.07909086, -.297200835, -.790509730, .529632418).normalize().invert().multiply(READY_SWORD);
const SWORD_TO_HAND = HAND_TO_SWORD.clone().invert();
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A turn as axis times angle, the short way round. */
function rotation(out: Vector3, q: Quaternion) {
  const sign = q.w < 0 ? -1 : 1, s = Math.hypot(q.x, q.y, q.z);
  return s < 1e-7 ? out.set(0, 0, 0) : out.set(q.x, q.y, q.z).multiplyScalar(sign * 2 * Math.atan2(s, Math.abs(q.w)) / s);
}
/** Critically damped, to nothing. A tenth is left after .16 s. */
const SETTLE = 24;
function decay(x: Vector3, v: Vector3, dt: number) {
  const e = Math.exp(-SETTLE * dt);
  for (const n of ["x", "y", "z"] as const) {
    const c = v[n] + SETTLE * x[n];
    x[n] = (x[n] + c * dt) * e; v[n] = (v[n] - SETTLE * c * dt) * e;
  }
}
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
  const hand = root.getObjectByName("Bip01_R_Hand")!;
  const spine = root.getObjectByName("Bip01_Spine")!, shoulder = root.getObjectByName("Bip01_Spine2")!;
  const neck = root.getObjectByName("Bip01_Neck")!;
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
  const shown = bones.map(() => new Quaternion()), shownHip = new Vector3();
  // What is left of the last move, as a turn on top of the new one, and how fast it is still going.
  const rest = bones.map(() => new Vector3()), pace = bones.map(() => new Vector3()), going = bones.map(() => new Vector3());
  const restHip = new Vector3(), paceHip = new Vector3(), goingHip = new Vector3(), delta = new Quaternion(), way = new Vector3();
  const chest = new Vector3(), pelvis = new Vector3(), upright = new Vector3(), limitTurn = new Quaternion();
  const arms = ["L", "R"].map(side => ({
    upper: root.getObjectByName(`Bip01_${side}_UpperArm`)!,
    lower: root.getObjectByName(`Bip01_${side}_Forearm`)!,
    hand: root.getObjectByName(`Bip01_${side}_Hand`)!,
  }));
  let settling = 0, played = false;
  let lastCombat = false;
  const authored = blade(), cutGrip = new Vector3(), wrist = new Vector3(), cutAim = new Vector3();
  const sword = new Quaternion(), wristTurn = new Quaternion(), yawTurn = new Quaternion(), swing = new Quaternion();
  const swordArm = createSwordArm(arms[1].upper, arms[1].lower, hand);
  const bodyBasis = ["Bip01", "Bip01_Pelvis", "Bip01_Spine", "Bip01_Spine1", "Bip01_Spine2", "Bip01_Neck", "Bip01_R_Clavicle"].map(name => bones.indexOf(root.getObjectByName(name)!));
  const lastSword = new Quaternion(), lastGrip = new Vector3(), entrySword = new Quaternion(), entryGrip = new Vector3();
  let previousCut: Move = "idle", blendTime = 0, entryWeight = 0, lastWeight = 0, swordSeen = false;

  function weapon(t: number, yaw: number) {
    const s = hero.fight, a = attackOf(s.move);
    let heading = -.56, climb = .68;
    if (a) {
      const from = a.arc[0], to = a.arc[1];
      if (t < a.startup) {
        const k = ease(t / a.startup); heading = mix(heading, from, k); climb = mix(.68, s.move === "heavy" || s.move === "guardHeavy" ? 1.13 : .48, k);
      } else if (t <= a.startup + a.active) {
        const k = (t - a.startup) / a.active; heading = mix(from, to, k); climb = mix(s.move === "heavy" || s.move === "guardHeavy" ? 1.13 : .48, .02, k);
      } else {
        const k = ease((t - a.startup - a.active) / a.recovery); heading = mix(to, -.56, k); climb = mix(.02, .68, k);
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
    const cut = s.kind === 1 && cutOf(s.move);
    if (cut && a) {
      const base = poses.shieldIdle;
      for (const index of bodyBasis) bones[index].quaternion.fromArray(base.samples[index].evaluate(0));
      pelvis.fromArray(base.samples[bones.length].evaluate(0));
      bones[0].position.lerp(pelvis, .84);
      root.updateMatrixWorld(true);
      const wind = ease(t / a.startup), drive = ease((t - a.startup) / a.active);
      const settle = ease((t - a.startup - a.active) / a.recovery);
      const yaw = cut.coil * wind * (1 - 1.72 * drive) * (1 - settle);
      // The ribs wind before the stroke, then follow the wrist through it.
      twist(shoulder, limitTurn.setFromAxisAngle(UP, yaw));
      bendAxis.set(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y));
      twist(shoulder, limitTurn.setFromAxisAngle(bendAxis, (.14 * wind + .12 * drive) * (1 - settle)));
    } else root.updateMatrixWorld(true);
    if (s.kind === 1 && (a || s.move === "takedown")) {
      pelvis.setFromMatrixPosition(spine.matrixWorld);
      chest.setFromMatrixPosition(neck.matrixWorld).sub(pelvis).normalize();
      const angle = chest.angleTo(UP), limit = s.move === "heavy" || s.move === "takedown" ? .68 : .44;
      if (angle > limit) {
        upright.crossVectors(chest, UP).normalize();
        twist(spine, limitTurn.setFromAxisAngle(upright, angle - limit));
      }
    }
  }

  return {
    update(k: number, ground?: Ground, dt = 1 / 60) {
      const s = hero.fight;
      const combat = s.move !== "idle" || (s.drawn && hero.action === "idle");
      let caught = false;
      if (ground && played && (s.move !== lastMove || combat !== lastCombat)) {
        settling = .5; caught = true;
      }
      lastMove = s.move; lastCombat = combat;
      const yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
      // Outside a fight the walk has already placed him: leaning into the turn, riding the stairs, on the ledge.
      if (combat || !ground) {
        root.position.set(mix(hero.prev.x, hero.pos.x, k), mix(hero.prev.y, hero.pos.y, k), mix(hero.prev.z, hero.pos.z, k));
        root.rotation.set(0, yaw, 0);
      }
      const t = mix(s.previous, s.time, k);
      if (combat) sample(t);
      if (ground && settling > 0) {
        // The old movement is not cut off and faded: it runs on with the speed it had and dies away in the new one.
        for (let i = 0; i < bones.length; i++) {
          if (caught) {
            rotation(rest[i], delta.copy(bones[i].quaternion).invert().premultiply(shown[i]));
            pace[i].copy(going[i]).clampLength(0, 9);
          }
          decay(rest[i], pace[i], dt);
          const angle = rest[i].length();
          if (angle > 1e-5) bones[i].quaternion.premultiply(delta.setFromAxisAngle(way.copy(rest[i]).divideScalar(angle), angle));
        }
        if (caught) { restHip.copy(shownHip).sub(bones[0].position); paceHip.copy(goingHip).clampLength(0, 1.5); }
        decay(restHip, paceHip, dt);
        bones[0].position.add(restHip);
        settling -= dt;
        root.updateMatrixWorld(true);
      }
      if (ground && combat && s.move !== "dodge" && s.move !== "fall") {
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
      if (s.move === "takedown") {
        const weight = ease((t - .30) / .27) * (1 - ease((t - .68) / .48));
        for (const [i, arm] of arms.entries()) {
          if (!arm.upper || !arm.lower || !arm.hand) continue;
          target.set(s.contact.x, s.contact.y, s.contact.z);
          if (i === 1) target.addScaledVector(weapon(t, yaw), -.47);
          else target.addScaledVector(bendAxis.set(Math.cos(yaw), 0, -Math.sin(yaw)), .18);
          tmp.setFromMatrixPosition(arm.hand.matrixWorld);
          target.lerp(tmp, 1 - weight);
          bendAxis.set(Math.cos(yaw), 0, -Math.sin(yaw));
          reach(arm.upper, arm.lower, arm.hand, target, bendAxis);
        }
      }
      if (ground) {
        const known = played && dt > 1e-4;
        for (let i = 0; i < bones.length; i++) {
          if (known) rotation(going[i], delta.copy(shown[i]).invert().premultiply(bones[i].quaternion)).divideScalar(dt);
          shown[i].copy(bones[i].quaternion);
        }
        if (known) goingHip.copy(bones[0].position).sub(shownHip).divideScalar(dt);
        shownHip.copy(bones[0].position); played = true;
        if (!combat) for (const f of feet) f.planted = false;
      }
    },
    resetSword() { swordSeen = false; lastWeight = 0; blendTime = 0; },
    /** Solve the weapon arm after the display springs so a fast blade can lead the rest of the body. */
    driveSword(k: number, dt: number) {
      const s = hero.fight;
      if (s.kind !== 1) return;
      const cut = cutOf(s.move), a = attackOf(s.move);
      const t = mix(s.previous, s.time, k), yaw = root.rotation.y;
      grip.copy(handOffset).applyMatrix4(hand.matrixWorld);
      hand.getWorldQuaternion(sword).multiply(HAND_TO_SWORD);
      if (!swordSeen) {
        lastGrip.copy(grip).sub(root.position).applyAxisAngle(UP, -yaw);
        lastSword.copy(sword).premultiply(yawTurn.setFromAxisAngle(UP, -yaw));
        entryGrip.copy(lastGrip); entrySword.copy(lastSword);
        swordSeen = true;
        previousCut = s.move; blendTime = 0; entryWeight = lastWeight = 0;
      }
      if (s.move !== previousCut) {
        entryGrip.copy(lastGrip); entrySword.copy(lastSword);
        blendTime = .24; entryWeight = lastWeight; previousCut = s.move;
      }
      let weight = 0;
      if (cut && a) {
        const stopped = s.stoppedAt >= 0;
        cutBlade(cut, a, stopped ? s.stoppedAt : t, hero, k, authored);
        cutAim.set(authored.tip.x - authored.base.x, authored.tip.y - authored.base.y, authored.tip.z - authored.base.z).normalize();
        grip.set(authored.base.x, authored.base.y, authored.base.z).addScaledVector(cutAim, -GRIP_TO_EDGE);
        yawTurn.setFromAxisAngle(UP, yaw);
        swing.setFromUnitVectors(READY_AXIS, cutAim.applyAxisAngle(UP, -yaw)).multiply(READY_SWORD);
        sword.copy(swing).premultiply(yawTurn);
        const take = ease(t / (a.startup * .92));
        weight = mix(entryWeight, 1, take);
        if (take < 1) {
          cutGrip.copy(entryGrip).applyAxisAngle(UP, yaw).add(root.position);
          grip.lerp(cutGrip, 1 - take);
          sword.slerp(swing.copy(entrySword).premultiply(yawTurn), 1 - take);
        }
        if (stopped) weight *= 1 - ease((t - a.startup - a.active) / a.recovery);
      } else {
        if (s.move === "guard" || s.move === "takedown") {
          cutAim.copy(weapon(t, yaw));
          if (s.move === "takedown") {
            const p = s.contact, follow = ease((t - .36) / .21) * (1 - ease((t - .67) / .41));
            tmp.set(p.x, p.y, p.z).sub(grip).normalize();
            cutAim.lerp(tmp, follow).normalize();
          }
          yawTurn.setFromAxisAngle(UP, yaw);
          swing.setFromUnitVectors(READY_AXIS, cutAim.applyAxisAngle(UP, -yaw)).multiply(READY_SWORD).premultiply(yawTurn);
          weight = ease(t / .25);
          sword.slerp(swing, weight);
        }
        const keep = entryWeight * ease(blendTime / .24);
        if (keep > 0) {
          cutGrip.copy(entryGrip).applyAxisAngle(UP, yaw).add(root.position);
          grip.lerp(cutGrip, keep);
          sword.slerp(swing.copy(entrySword).premultiply(yawTurn.setFromAxisAngle(UP, yaw)), keep);
          weight = Math.max(weight, keep);
        }
      }
      blendTime = Math.max(0, blendTime - dt);
      if (weight > 0) {
        wristTurn.copy(sword).multiply(SWORD_TO_HAND);
        wrist.copy(handOffset).multiplyScalar(root.scale.x).applyQuaternion(wristTurn).negate().add(grip);
        swordArm(wrist, yaw, wristTurn, weight);
      }
      lastWeight = weight;
      lastGrip.copy(handOffset).applyMatrix4(hand.matrixWorld).sub(root.position).applyAxisAngle(UP, -yaw);
      hand.getWorldQuaternion(lastSword).multiply(HAND_TO_SWORD).premultiply(yawTurn.setFromAxisAngle(UP, -yaw));
    },
    mountSword(out: Blade, orientation: Quaternion) {
      grip.copy(handOffset).applyMatrix4(hand.matrixWorld);
      hand.getWorldQuaternion(orientation).multiply(HAND_TO_SWORD);
      direction.copy(SWORD_AXIS).applyQuaternion(orientation);
      const far = SWORD_REACH * root.scale.x;
      out.base.x = grip.x + direction.x * GRIP_TO_EDGE; out.base.y = grip.y + direction.y * GRIP_TO_EDGE; out.base.z = grip.z + direction.z * GRIP_TO_EDGE;
      out.tip.x = grip.x + direction.x * far; out.tip.y = grip.y + direction.y * far; out.tip.z = grip.z + direction.z * far;
      return grip;
    },
    blade(out: Blade, k = 1) {
      const t = mix(hero.fight.previous, hero.fight.time, k), yaw = hero.prevYaw + Math.atan2(Math.sin(hero.yaw - hero.prevYaw), Math.cos(hero.yaw - hero.prevYaw)) * k;
      const s = hero.fight, cut = s.kind === 1 && cutOf(s.move), a = attackOf(s.move);
      if (cut && a) {
        cutBlade(cut, a, t, hero, k, out);
        direction.set(out.tip.x - out.base.x, out.tip.y - out.base.y, out.tip.z - out.base.z).normalize();
        return grip.set(out.base.x, out.base.y, out.base.z).addScaledVector(direction, -GRIP_TO_EDGE);
      }
      grip.copy(handOffset).applyMatrix4(hand.matrixWorld);
      const dir = weapon(t, yaw);
      if (hero.fight.move === "takedown") {
        const p = hero.fight.contact, weight = ease((t - .36) / .21) * (1 - ease((t - .67) / .41));
        tmp.set(p.x, p.y, p.z).sub(grip).normalize();
        dir.lerp(tmp, weight).normalize();
      }
      const long = hero.fight.kind === 0 ? .61 : .759 * root.scale.x;
      out.base.x = grip.x + dir.x * .095; out.base.y = grip.y + dir.y * .095; out.base.z = grip.z + dir.z * .095;
      out.tip.x = grip.x + dir.x * long; out.tip.y = grip.y + dir.y * long; out.tip.z = grip.z + dir.z * long;
      return grip;
    },
  };
}
