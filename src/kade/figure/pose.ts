// Puts a skeleton in the pose the gait asks for, then makes it meet the world: planted feet stay where they
// were put down, on stairs too, and hands hold the ledge. Only the figure changes, never the player's body.
import { AnimationMixer, LoopOnce, Object3D, Quaternion, Vector3 } from "three";
import data from "../data/anim.json" with { type: "json" };
import { CLIPS, type Gait } from "../gait.ts";
import { face, reach, reachLeg, twist } from "./ik.ts";
import type { Physics } from "../physics.ts";
import type { Hero } from "../world.ts";
import type { Moves } from "./moves.ts";

/** The ledge being climbed: the middle of its near top edge, the way into it, and how far the move is. */
export type Ledge = { x: number; y: number; z: number; dx: number; dz: number; t: number; climb: boolean };
export type Stance = { x: number; y: number; z: number; yaw: number };
/** Height of the ground under a point, or `y` itself where there is none near. */
export type Ground = (x: number, y: number, z: number) => number;

export const groundRay = (P: Physics): Ground => (x, y, z) => {
  const t = P.ray(x, y + .45, z, 0, -1, 0, 1.1);
  // Nothing below, or a wall right there: stay level with the body.
  return t <= 0 || t >= 1.1 ? y : y + .45 - t;
};
/** The edge the hero is going over, from the move the physics is making. */
export function ledgeOf(h: Hero, out: Ledge) {
  const m = h.move;
  if (!m.kind) return null;
  const face = m.hang + h.radius + .04;
  out.x = m.x + m.dx * face; out.y = m.crest - .1; out.z = m.z + m.dz * face;
  out.dx = m.dx; out.dz = m.dz; out.t = m.t; out.climb = m.kind === "climb";
  return out;
}

const UP = new Vector3(0, 1, 0), FORWARD = new Vector3(0, 0, 1), flat = new Vector3();
const a = new Vector3(), b = new Vector3(), sum = new Vector3(), q = new Quaternion(), tilt = new Quaternion();
const WALK = CLIPS.indexOf("walk"), SPRINT = CLIPS.indexOf("sprint");
const smooth = (from: number, to: number, x: number) => { const k = Math.max(0, Math.min(1, (x - from) / (to - from))); return k * k * (3 - 2 * k); };

export function createPoser(root: Object3D, moves: Moves) {
  const bone = (name: string) => {
    const found = root.getObjectByName(name);
    if (!found) throw Error("The model has no bone " + name);
    return found;
  };
  const mixer = new AnimationMixer(root);
  const actions = CLIPS.map((name) => {
    const move = moves.clips[name], action = mixer.clipAction(move.clip);
    if (!move.loop) { action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; }
    action.play(); action.weight = 0;
    return action;
  });
  const hips = bone("Bip01"), spine = bone("Bip01_Spine"), chest = bone("Bip01_Spine1");
  const limb = (names: string[]) => names.map(bone) as [Object3D, Object3D, Object3D];
  const legs = ["L", "R"].map((s) => limb([`Bip01_${s}_Thigh`, `Bip01_${s}_Calf`, `Bip01_${s}_Foot`]));
  const arms = ["L", "R"].map((s) => limb([`Bip01_${s}_UpperArm`, `Bip01_${s}_Forearm`, `Bip01_${s}_Hand`]));
  // The mixer writes a bone only when the clip's value changes, so what was bent afterwards is put back first.
  const bent = [...legs.flat(), ...arms.flat(), spine, chest], clean = bent.map((o) => o.quaternion.clone()), cleanHips = hips.position.clone();
  let posed = false;

  const feet = moves.sole.map((sole) => ({
    heel: new Vector3().fromArray(sole.heel), ball: new Vector3().fromArray(sole.ball),
    /** Set while the clip has this foot on the ground. */
    planted: false, pivot: 0 as 0 | 1, lock: new Vector3(), heading: 0,
    /** A small step back under the body after a stop: how far through it, 1 when not stepping. */
    step: 1, from: new Vector3(),
    /** What planting and the terrain add to the clip's ankle, and the foot's final rotation. */
    offset: new Vector3(), target: new Vector3(), turn: new Quaternion(), ankle: new Vector3(),
    lastTurn: new Quaternion(), lastTarget: new Vector3(), carried: false,
  }));
  let drop = 0, weight = 0, height = NaN;

  /** Which way a foot with this rotation points, heel to ball. */
  const headingOf = (f: typeof feet[number], turn: Quaternion) => {
    a.copy(f.ball).sub(f.heel).applyQuaternion(turn);
    return Math.atan2(a.x, a.z);
  };
  /** How far along its own direction a foot must move so that heel and ball stand on the same step. */
  const tread = (f: typeof feet[number], ankle: Vector3, turn: Quaternion, at: number, scale: number, ground: Ground) => {
    sole(a, f, 0, ankle, turn, scale); sole(b, f, 1, ankle, turn, scale);
    const x = b.x - a.x, z = b.z - a.z, length = Math.hypot(x, z) || 1, dx = x / length, dz = z / length;
    for (let i = 0; i <= 8; i++) for (let sign = 1; sign >= -1; sign -= 2) {
      const by = i * .022 * sign;
      // A little beyond each end, so that neither sits right on the edge.
      const heel = ground(a.x + dx * (by - .015), at, a.z + dz * (by - .015)), ball = ground(b.x + dx * (by + .015), at, b.z + dz * (by + .015));
      if (Math.abs(heel - ball) < .03) return flat.set(dx * by, 0, dz * by);
      if (!i) break;
    }
    return flat.set(0, 0, 0);
  };
  /** The sole point a foot turns on, in the world, for a foot at `ankle` turned by `turn`. */
  const sole = (out: Vector3, f: typeof feet[number], pivot: number, ankle: Vector3, turn: Quaternion, scale: number) =>
    out.copy(pivot ? f.ball : f.heel).multiplyScalar(scale).applyQuaternion(turn).add(ankle);

  return {
    feet,
    /** Forget where the feet were: after a teleport or a switch. */
    reset() { for (const f of feet) { f.planted = false; f.offset.set(0, 0, 0); f.step = 1; f.carried = false; } drop = 0; height = NaN; },
    update(at: Stance, gait: Gait, k: number, dt: number, ground: Ground, ledge: Ledge | null, dip = 0) {
      if (posed) { bent.forEach((o, i) => o.quaternion.copy(clean[i])); hips.position.copy(cleanHips); }
      const lean = gait.wasLean + (gait.lean - gait.wasLean) * k, scale = root.scale.y;
      // Stairs move the capsule in small jumps; the figure rides over them.
      const level = gait.state === "idle" || gait.state === "gait" || gait.state.startsWith("turn");
      height = level && Math.abs(at.y - height) < .4 ? height + (at.y - height) * Math.min(1, 14 * dt) : at.y;
      // The physics carries the body a hand's width above the top it crosses; draw him down onto it.
      root.position.set(at.x, height - (ledge ? (ledge.climb ? .09 : .19) * smooth(.24, .52, ledge.t) * (1 - smooth(.68, .97, ledge.t)) : 0), at.z);
      root.quaternion.setFromAxisAngle(UP, at.yaw).multiply(tilt.setFromAxisAngle(FORWARD, -lean));
      let contact0 = 0, contact1 = 0, walkPhase = 0;
      for (let i = 0; i < CLIPS.length; i++) {
        const move = moves.clips[CLIPS[i]], w = gait.wasWeight[i] + (gait.weight[i] - gait.wasWeight[i]) * k;
        let step = gait.time[i] - gait.wasTime[i];
        // A loop that wrapped goes forward, not back through the whole cycle.
        if (move.loop && step < -move.seconds / 2) step += move.seconds;
        let time = gait.wasTime[i] + step * k;
        if (move.loop) time %= data.clips[CLIPS[i]].seconds;
        actions[i].weight = w; actions[i].time = time;
        if (i === WALK) walkPhase = time / move.seconds;
        const bits = move.contact[Math.round(time / move.seconds * (move.frames - 1))] ?? 0;
        contact0 += w * (bits & 1); contact1 += w * (bits >> 1 & 1);
      }
      mixer.update(0);
      bent.forEach((o, i) => clean[i].copy(o.quaternion)); cleanHips.copy(hips.position); posed = true;
      const walk = gait.wasWeight[WALK] + (gait.weight[WALK] - gait.wasWeight[WALK]) * k;
      hips.position.x += Math.cos(walkPhase * 2 * Math.PI) * .025 * walk;
      root.updateMatrixWorld(true);
      const sprint = gait.wasWeight[SPRINT] + (gait.weight[SPRINT] - gait.wasWeight[SPRINT]) * k;
      a.set(Math.cos(at.yaw), 0, -Math.sin(at.yaw));
      if (sprint > 0) twist(spine, tilt.setFromAxisAngle(a, -Math.PI / 18 * sprint));
      if (walk > 0) twist(chest, tilt.setFromAxisAngle(a, .025 * walk));

      // Climbing: the body is drawn where its hands meet the ledge, then comes home as the move ends.
      weight = !ledge ? 0 : ledge.climb ? smooth(0, .14, ledge.t) * (1 - smooth(.42, .7, ledge.t)) : smooth(.08, .3, ledge.t) * (1 - smooth(.49, .65, ledge.t));
      if (ledge && weight > 0) {
        a.setFromMatrixPosition(arms[0][2].matrixWorld); b.setFromMatrixPosition(arms[1][2].matrixWorld);
        sum.addVectors(a, b).multiplyScalar(.5);
        a.set(ledge.x, ledge.y + .04, ledge.z).sub(sum);
        if (ledge.climb) a.clampLength(0, 2.2);
        else a.set(0, Math.max(-.28, Math.min(0, a.y)), 0);
        root.position.addScaledVector(a, weight);
        root.updateMatrixWorld(true);
      }

      // Feet. Nothing is planted in the air or on a ledge.
      const walking = gait.state === "idle" || gait.state === "gait" || gait.state === "land" || gait.state.startsWith("turn");
      let need = 0, low = 0;
      for (let side = 0; side < 2; side++) {
        const f = feet[side], [, , foot] = legs[side];
        f.ankle.setFromMatrixPosition(foot.matrixWorld);
        foot.getWorldQuaternion(f.turn);
        const contact = side ? contact1 : contact0;
        // Standing with a foot left far from where it belongs: pick it up and put it back, one at a time.
        if (!walking) f.step = 1;
        else if (f.step >= 1 && f.planted && feet[1 - side].step >= 1 && Math.hypot(f.offset.x, f.offset.z) > .09) { f.step = 0; f.from.copy(f.offset); }
        const stepping = f.step < 1;
        const on = walking && contact > .5 && !stepping;
        // Heel first, then the ball as the heel lifts; never back again within one step.
        const heelY = sole(a, f, 0, f.ankle, f.turn, scale).y, ballY = sole(b, f, 1, f.ankle, f.turn, scale).y;
        const pivot = heelY < ballY - .004 && (!f.planted || f.pivot === 0) ? 0 : 1;
        if (stepping) {
          f.step = Math.min(1, f.step + dt / .28);
          const back = 1 - smooth(0, 1, f.step);
          f.planted = false;
          f.offset.set(f.from.x * back, ground(f.ankle.x + f.from.x * back, height, f.ankle.z + f.from.z * back) - height + Math.sin(Math.PI * f.step) * .07, f.from.z * back);
          f.target.copy(f.ankle).add(f.offset);
        } else if (on) {
          const now = headingOf(f, f.turn);
          if (!f.planted) {
            f.heading = now; f.pivot = pivot; f.planted = true;
            sum.copy(f.ankle).add(f.offset);
            sum.add(tread(f, sum, f.turn, height, scale, ground));
            sole(f.lock, f, pivot, sum, f.turn, scale);
          }
          // Keep the foot pointing where it was put down, whatever the body and the ankle do.
          f.turn.premultiply(q.setFromAxisAngle(UP, f.heading - now));
          if (f.carried && dt > 0) f.turn.copy(f.lastTurn.rotateTowards(f.turn, 12 * dt));
          if (pivot !== f.pivot) {
            // Hand over to the other end of the sole where the foot now is, so nothing jumps.
            sole(a, f, f.pivot, b.set(0, 0, 0), f.turn, scale);
            b.copy(f.lock).sub(a);
            sole(f.lock, f, pivot, b, f.turn, scale);
            f.pivot = pivot;
          }
          f.lock.y = ground(f.lock.x, height, f.lock.z);
          f.target.copy(f.lock).sub(sole(a, f, f.pivot, b.set(0, 0, 0), f.turn, scale));
          f.offset.copy(f.target).sub(f.ankle);
          // Too far from where the clip has it: a stop or a jolt. Put it down again.
          if (Math.hypot(f.offset.x, f.offset.z) > .4) { f.planted = false; f.step = 0; f.from.copy(f.offset); }
          else low = Math.min(low, f.lock.y - height);
        } else {
          f.planted = false;
          // A swinging foot lets go of its old spot and rises over the next step before it gets there.
          const fade = Math.exp(-dt / .07);
          f.offset.x *= fade; f.offset.z *= fade;
          let rise = 0;
          if (walking) {
            // Over stairs it also steers for a place where the whole sole will fit.
            const shift = tread(f, sum.copy(f.ankle).add(f.offset), f.turn, height, scale, ground);
            f.offset.addScaledVector(shift, Math.min(1, dt / .05));
            rise = Math.max(ground(f.ankle.x, height, f.ankle.z), ground(f.ankle.x + Math.sin(at.yaw) * .18, height, f.ankle.z + Math.cos(at.yaw) * .18)) - height;
          }
          f.offset.y += Math.max(-1.6 * dt, Math.min(2.4 * dt, rise - f.offset.y));
          f.target.copy(f.ankle).add(f.offset);
          if (walking) {
            // A swinging sole never sinks into the step under it and always clears it, or it would skate along.
            const clear = .019;
            sole(a, f, 0, f.target, f.turn, scale); sole(b, f, 1, f.target, f.turn, scale);
            const under = Math.min(a.y - ground(a.x, height, a.z), b.y - ground(b.x, height, b.z));
            if (under < clear) f.target.y += Math.min(.2, clear - under);
          }
        }
        if (walking && !f.planted && f.carried && dt > 0) {
          a.subVectors(f.target, f.lastTarget);
          const limit = (3.6 + 1.4 * gait.speed) * dt;
          if (Math.abs(a.y) < .11) f.target.copy(f.lastTarget).add(a.clampLength(0, limit));
          f.turn.copy(f.lastTurn.rotateTowards(f.turn, 12 * dt));
          sole(a, f, 0, f.target, f.turn, scale); sole(b, f, 1, f.target, f.turn, scale);
          const clear = Math.min(a.y - ground(a.x, height, a.z), b.y - ground(b.x, height, b.z));
          if (clear < .019) f.target.y += Math.min(.2, .019 - clear);
        }
      }

      // Lower the hips until every planted foot can be reached, and over a lower step.
      for (let side = 0; side < 2; side++) {
        const f = feet[side], [thigh, calf, foot] = legs[side];
        if (!f.planted) continue;
        a.setFromMatrixPosition(thigh.matrixWorld); b.setFromMatrixPosition(calf.matrixWorld);
        const length = a.distanceTo(b) + b.distanceTo(sum.setFromMatrixPosition(foot.matrixWorld));
        const far = length * .995, flat = Math.hypot(f.target.x - a.x, f.target.z - a.z);
        if (flat < far) need = Math.max(need, a.y - f.target.y - Math.sqrt(far * far - flat * flat));
      }
      // Down at once when a leg needs it, back up gently.
      drop = Math.max(Math.min(need, .4), drop + Math.max(-.6 * dt, Math.min(1.2 * dt, -low * .5 - drop)));
      const sink = drop + (ledge || !walking ? 0 : dip + walk * .023);
      if (sink > 0) { hips.position.y -= sink / scale; root.updateMatrixWorld(true); }
      for (let side = 0; side < 2; side++) {
        const f = feet[side], [thigh, calf, foot] = legs[side];
        if (walking) reachLeg(thigh, calf, foot, f.target, a.set(Math.cos(at.yaw), 0, -Math.sin(at.yaw)));
        else if (f.offset.lengthSq() > 1e-6) reach(thigh, calf, foot, f.target, a.set(Math.cos(at.yaw), 0, -Math.sin(at.yaw)));
        face(foot, f.turn);
        f.lastTarget.copy(f.target); f.lastTurn.copy(f.turn); f.carried = true;
      }

      if (ledge && weight > 0) {
        for (let side = 0; side < 2; side++) {
          const [upper, lower, hand] = arms[side], out = side ? -.19 : .19;
          // The figure's left is along (dz, -dx) when it faces (dx, dz).
          a.setFromMatrixPosition(hand.matrixWorld);
          b.set(ledge.x + ledge.dz * out + ledge.dx * .03, ledge.y + .03, ledge.z - ledge.dx * out + ledge.dz * .03);
          a.lerp(b, weight);
          reach(upper, lower, hand, a, sum.set(0, side ? -1 : 1, 0));
        }
      }
    },
  };
}
export type Poser = ReturnType<typeof createPoser>;
