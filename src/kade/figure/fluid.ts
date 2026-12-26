// Weight in the joints. A clip moves every joint at once; a body starts in the hips and arrives at the hands.
// Damped springs, softer from the chest outwards, add what is missing after the clip: the chest gives way when he
// sets off or stops, arms trail and swing on, the head leads a turn and stays level, knees take a landing, blows
// run through him. It is drawing only: hits are measured on a figure without it.
import { Object3D, Quaternion, Vector3 } from "three";
import { attackOf } from "../fight/state.ts";
import type { V } from "../physics.ts";
import type { Hero } from "../world.ts";
import { twist } from "./ik.ts";

type Spring = { x: number; v: number; hertz: number; damping: number };
const spring = (hertz: number, damping: number): Spring => ({ x: 0, v: 0, hertz, damping });
/** Small fixed steps keep a soft spring steady whatever the frame rate. */
function pull(s: Spring, to: number, dt: number) {
  const w = s.hertz * Math.PI * 2, n = Math.max(1, Math.ceil(dt / .009)), h = dt / n;
  for (let i = 0; i < n; i++) { s.v += (w * w * (to - s.x) - 2 * s.damping * w * s.v) * h; s.x += s.v * h; }
}
const clamp = (x: number, by: number) => Math.max(-by, Math.min(by, x));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
// A raw pose or a new contact may move in one sample. The displayed joints need time to get there.
const JOINT_SPEED = 17.4;

export function createFluid(root: Object3D, hero: Hero, seed = 0, companion?: Hero) {
  const get = (name: string) => root.getObjectByName("Bip01_" + name)!;
  const waist = get("Spine1"), chest = get("Spine2"), head = get("Head");
  const arms = ["L", "R"].map((s) => ({ upper: get(s + "_UpperArm"), lower: get(s + "_Forearm"), hand: get(s + "_Hand") }));
  const touched = [waist, chest, head, ...arms.flatMap((a) => [a.upper, a.lower, a.hand])], clean = touched.map((b) => b.quaternion.clone());
  const joints: { bone: Object3D; shown: Quaternion; sampled: Quaternion }[] = [];
  root.traverse(bone => {
    if (bone.name === "Bip01" || bone.name.startsWith("Bip01_")) joints.push({ bone, shown: bone.quaternion.clone(), sampled: bone.quaternion.clone() });
  });
  // Pitch, roll and yaw of each group.
  const trunk = [spring(2.7, .62), spring(2.4, .62), spring(2.6, .7)], limb = [spring(1.9, .42), spring(1.7, .42)], fore = spring(1.6, .38);
  const skull = [spring(3.2, .85), spring(3.2, .85)], open = spring(1.8, .5), knees = spring(2.5, .55);
  const hair = [spring(3.8, .43), spring(3.1, .48)], brace = spring(2.9, .68);
  const all = [...trunk, ...limb, fore, ...skull, open, knees, ...hair, brace];
  const right = new Vector3(), ahead = new Vector3(), up = new Vector3(0, 1, 0), q = new Quaternion();
  const last = { x: 0, y: 0, z: 0, yaw: 0, hp: hero.fight.hp, balance: hero.fight.balance, struck: 0 };
  let companionHp = companion?.fight.hp ?? 0;
  let seen = false, applied = false, following = false, vx = 0, vz = 0, ax = 0, az = 0, rate = 0, fall = 0, air = false, breath = seed * 2, effort = 0, share = 1;
  const turn = (bone: Object3D, axis: Vector3, angle: number) => { if (Math.abs(angle) > 1e-4) twist(bone, q.setFromAxisAngle(axis, angle)); };
  return {
    /** How far the knees give, in metres. The feet are placed after it. */
    get dip() { return Math.max(0, Math.min(.2, knees.x)) * share; },
    get hairSide() { return clamp(hair[0].x, 1); },
    get hairBack() { return clamp(hair[1].x, 1); },
    reset() {
      seen = following = false; for (const s of all) s.x = s.v = 0; vx = vz = ax = az = rate = fall = 0;
      companionHp = companion?.fight.hp ?? 0;
    },
    /** The mixer rewrites only what its clip changed, so the last frame's bend is taken out first. */
    before() {
      if (applied) {
        for (const { bone, sampled } of joints) bone.quaternion.copy(sampled);
        touched.forEach((b, i) => b.quaternion.copy(clean[i]));
      }
      applied = false;
    },
    /** `frozen` is the held moment of a hit: everything holds with it. */
    step(at: V & { yaw: number }, dt: number, frozen: boolean) {
      const f = hero.fight, state = hero.anim.state;
      if (!seen) { Object.assign(last, { x: at.x, y: at.y, z: at.z, yaw: at.yaw }); seen = true; }
      if (dt <= 0 || frozen) return;
      const soft = 1 - Math.exp(-dt / .05), nx = (at.x - last.x) / dt, nz = (at.z - last.z) / dt, ny = (at.y - last.y) / dt;
      const ox = vx, oz = vz;
      vx += (nx - vx) * soft; vz += (nz - vz) * soft;
      ax += ((vx - ox) / dt - ax) * soft; az += ((vz - oz) / dt - az) * soft;
      rate += (clamp(wrap(at.yaw - last.yaw) / dt, 12) - rate) * soft;
      const s = Math.sin(at.yaw), c = Math.cos(at.yaw), forward = clamp(ax * s + az * c, 14), side = clamp(ax * c - az * s, 14), speed = Math.hypot(vx, vz);
      // A landing: the speed he came down with goes into the knees, then the chest.
      const flying = !hero.grounded && !hero.water.mode && !hero.move.kind;
      if (flying) fall = Math.min(fall, ny);
      else if (air && fall < -1.5) { const hit = Math.min(1, -fall / 9); knees.v += 2.5 * hit; trunk[0].v += 2.6 * hit; open.v -= 3.4 * hit; }
      if (!flying) fall = 0;
      air = flying;
      // A blow taken, on the body or on the shield, runs through him the way it came.
      const lost = Math.max(0, last.hp - f.hp) + .6 * Math.max(0, last.balance - f.balance);
      if (lost > 1) {
        const by = Math.min(1, lost / 26) * 4.2;
        const side = f.recoil.x * c - f.recoil.z * s, front = f.recoil.x * s + f.recoil.z * c;
        trunk[0].v += front * by; trunk[1].v += side * by; knees.v += .22 * by;
        hair[0].v -= side * by * 5; hair[1].v -= front * by * 5;
        limb[0].v -= by * .5;
      }
      if (companion) {
        const hurt = companionHp - companion.fight.hp;
        const nearby = Math.hypot(at.x - companion.pos.x, at.y - companion.pos.y, at.z - companion.pos.z);
        if (hurt > 1 && nearby < 6 && state !== "climb" && state !== "vault") brace.v += Math.min(1, hurt / 16) * 5.8 * (1 - nearby / 7);
        companionHp = companion.fight.hp;
      }
      // A blade that bites kicks back into the arm.
      if (f.struck && !last.struck) { limb[0].v -= 1.6; fore.v -= 2.2; trunk[2].v -= .8; }
      last.hp = f.hp; last.balance = f.balance; last.struck = f.struck;
      last.x = at.x; last.y = at.y; last.z = at.z; last.yaw = at.yaw;

      const held = state === "climb" || state === "vault" || f.move === "fall", busy = !!attackOf(f.move) || f.move === "takedown" || f.move === "dodge";
      share += ((held ? 0 : hero.water.mode === "swim" ? .45 : busy ? .55 : 1) - share) * (1 - Math.exp(-dt * 11));
      effort = Math.max(0, Math.min(1, effort + dt * (busy ? .22 : speed > 4 ? .1 : -.09)));
      breath += dt * (1.5 + 3.4 * effort);
      pull(trunk[0], forward * .013, dt); pull(trunk[1], side * .009, dt); pull(trunk[2], clamp(rate * .035, .22), dt);
      pull(limb[0], -forward * .021, dt); pull(limb[1], clamp(-rate * .045, .26), dt); pull(fore, forward * .017, dt);
      pull(open, flying ? Math.min(.5, .1 + Math.max(0, -ny) * .06) : 0, dt);
      pull(hair[0], -side * .025 + rate * .022, dt); pull(hair[1], -forward * .025, dt);
      pull(brace, 0, dt);
      // Stopping sinks into the knees a little; setting off comes out of them.
      pull(knees, Math.max(0, -forward) * .0035, dt);
    },
    /** `look` is what he pays attention to, if anything but himself. */
    apply(at: V & { yaw: number }, dt: number, look: V | null) {
      touched.forEach((b, i) => clean[i].copy(b.quaternion)); applied = true;
      right.set(Math.cos(at.yaw), 0, -Math.sin(at.yaw)); ahead.set(Math.sin(at.yaw), 0, Math.cos(at.yaw));
      let yaw = clamp(rate * .085, .5), nod = 0;
      if (look) {
        const to = wrap(Math.atan2(look.x - at.x, look.z - at.z) - at.yaw), gap = Math.hypot(look.x - at.x, look.z - at.z);
        // He does not look over his own back.
        if (Math.abs(to) < 1.9 && gap > .4) { yaw = clamp(to, .85); nod = clamp(Math.atan2(at.y + hero.height * .92 - look.y, gap), .3); }
      }
      const flinch = Math.max(0, brace.x);
      if (companion && flinch > .005) {
        const to = wrap(Math.atan2(companion.pos.x - at.x, companion.pos.z - at.z) - at.yaw);
        yaw += (clamp(to, 1) - yaw) * Math.min(1, flinch * 6);
      }
      if (dt > 0) { pull(skull[0], yaw, dt); pull(skull[1], nod, dt); }
      const k = share, air = Math.sin(breath) * (.009 + .02 * effort) * k, lean = hero.anim.lean;
      turn(waist, right, trunk[0].x * .45 * k); turn(waist, ahead, -trunk[1].x * .45 * k); turn(waist, up, trunk[2].x * .4 * k);
      turn(chest, right, (trunk[0].x * .55 - air + flinch * .46) * k); turn(chest, ahead, -trunk[1].x * .55 * k); turn(chest, up, trunk[2].x * .6 * k);
      // The head gives back what the chest took, so that the eyes stay level. On this skeleton the arms hang from
      // the neck, so only the head itself may look round.
      turn(head, right, (skull[1].x - trunk[0].x * .8) * k + air); turn(head, ahead, (trunk[1].x * .7 + lean * .6) * k); turn(head, up, (skull[0].x - trunk[2].x * .7) * k);
      arms.forEach((a, i) => {
        const out = i ? 1 : -1;
        // While a blade is moving its arm belongs to the cut.
        const free = attackOf(hero.fight.move) || hero.fight.move === "takedown" || hero.fight.move === "guard" ? .3 * k : k;
        turn(a.upper, right, -limb[0].x * free); turn(a.upper, up, limb[1].x * free); turn(a.upper, ahead, (open.x + air * .5) * out * free);
        turn(a.lower, right, -(fore.x + limb[0].x * .35) * free); turn(a.hand, right, -fore.x * .6 * free);
      });
      for (const { bone, shown, sampled } of joints) {
        sampled.copy(bone.quaternion).normalize();
        if (!following || dt <= 0) shown.copy(sampled);
        else shown.rotateTowards(sampled, JOINT_SPEED * dt);
        bone.quaternion.copy(shown);
      }
      following = true;
      root.updateMatrixWorld(true);
    },
  };
}
