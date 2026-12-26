// Movement decides what each hero wants to do this step; physics below says how far it really got.
import movement from "./data/movement.json" with { type: "json" };
import { STEP } from "./loop.ts";
import { BODIES, v } from "./physics.ts";
import { SEA, swim, swimming } from "./swim.ts";
import { follow, traverse } from "./traverse.ts";
import { place, type Hero, type World } from "./world.ts";

const desired = v(), moved = v(), centre = v();
const turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);

/** Sent the other way while standing, he turns on the spot first, then sets off. */
function turning(h: Hero, amount: number) {
  const turn = h.turn;
  if (turn.t >= 1) {
    if (!h.grounded || h.intent.jump || amount <= .1 || Math.hypot(h.vel.x, h.vel.z) > .15) return false;
    let by = Math.atan2(h.intent.x, h.intent.z) - h.yaw;
    by = Math.atan2(Math.sin(by), Math.cos(by));
    if (Math.abs(by) < movement.turnFrom) return false;
    // Straight about is always to the left: that is the way the recorded turn goes.
    if (Math.abs(by) > 2.6 && by < 0) by += Math.PI * 2;
    turn.t = 0; turn.from = h.yaw; turn.by = by; turn.seconds = Math.abs(by) > 2.35 ? movement.turnAboutSeconds : movement.turnSeconds;
  }
  turn.t = Math.min(1, turn.t + STEP / turn.seconds);
  h.yaw = turn.from + turn.by * turn.t * turn.t * (3 - 2 * turn.t);
  h.vel.x = h.vel.z = 0; h.vel.y = 0;
  return true;
}
export function walk(w: World, h: Hero) {
  if (h.move.kind) return follow(h);
  const i = h.intent, amount = Math.hypot(i.x, i.z);
  if (swimming(h)) {
    if (amount > .1) h.yaw = turnTo(h.yaw, Math.atan2(i.x, i.z), movement.turn * STEP);
    return swim(w, h, amount);
  }
  if (turning(h, amount)) return;
  if (i.jump && h.grounded) {
    const dx = amount > .1 ? i.x / amount : Math.sin(h.yaw), dz = amount > .1 ? i.z / amount : Math.cos(h.yaw);
    if (traverse(w, h, dx, dz)) return;
    h.vel.y = movement.jumpSpeed; h.grounded = false;
  }
  const want = i.run ? movement.sprint : i.walk ? movement.walk : movement.jog;
  // The first step is at a walk. From there he gathers speed and eases out of it, so one gait grows into the next.
  const now = amount > .1 ? Math.max(h.pace, Math.min(want, movement.walk)) : Math.min(want, Math.hypot(h.vel.x, h.vel.z));
  h.pace = now < want ? Math.min(want, now + movement.gather * STEP) : Math.max(want, now - movement.ease * STEP);
  if (amount <= .1) h.pace = now;
  const speed = h.pace, way = amount > .01 ? speed * (h.water.mode === "wade" ? movement.water.wade : 1) / amount : 0;
  const wantX = i.x * way, wantZ = i.z * way;
  const gap = Math.hypot(wantX - h.vel.x, wantZ - h.vel.z);
  const current = Math.hypot(h.vel.x, h.vel.z);
  // Take the body's weight onto the first foot, and leave just enough travel for the last one.
  const brake = Math.max(movement.lastStepBrake, current * 3.6);
  const accel = amount <= .1 ? brake : current < movement.walk ? movement.firstStepAccel : movement.accel;
  const step = (h.grounded ? accel : movement.airAccel) * STEP;
  // In the air, letting go keeps the momentum.
  if (h.grounded || amount > .1) {
    const k = gap > step ? step / gap : 1;
    h.vel.x += (wantX - h.vel.x) * k; h.vel.z += (wantZ - h.vel.z) * k;
  }
  // Snapping keeps the feet on slopes and stairs. A push into the floor as well made the controller stand
  // still for a step now and then, which showed as a stutter.
  h.vel.y = h.grounded && h.vel.y <= 0 ? 0 : Math.max(-movement.maxFall, h.vel.y - movement.gravity * STEP);
  if (amount > .1) h.yaw = turnTo(h.yaw, Math.atan2(i.x, i.z), movement.turn * STEP);
}

export function collide(w: World, h: Hero) {
  if (h.move.kind) return;
  const { walk: controller, shape, body } = h.walker;
  desired.x = h.vel.x * STEP; desired.y = h.vel.y * STEP; desired.z = h.vel.z * STEP;
  const afloat = swimming(h);
  if (afloat) { controller.disableSnapToGround(); controller.disableAutostep(); }
  controller.computeColliderMovement(shape, desired, BODIES);
  controller.computedMovement(moved);
  if (afloat) { controller.enableSnapToGround(movement.snap); controller.enableAutostep(movement.autostep, .15, false); }
  // Whoever stands still stays put: the controller would otherwise let the other hero shove him away.
  if (h.grounded && !desired.x && !desired.z) moved.x = moved.z = 0;
  h.grounded = !afloat && controller.computedGrounded() && h.vel.y <= 0;
  if (h.vel.y > 0 && moved.y < desired.y * .5) h.vel.y = 0;
  body.translation(centre);
  centre.x += moved.x; centre.y += moved.y; centre.z += moved.z;
  body.setNextKinematicTranslation(centre);
  h.pos.x = centre.x; h.pos.y = centre.y - h.height / 2; h.pos.z = centre.z;
  const speed = Math.hypot(moved.x, moved.z) / STEP;
  h.action = !h.grounded ? "air" : speed > (movement.walk + movement.jog) / 2 ? "run" : speed > .2 ? "walk" : "idle";
  if (afloat || h.grounded || (h.water.mode && h.pos.y < SEA)) { h.safe.x = h.pos.x; h.safe.y = h.pos.y; h.safe.z = h.pos.z; }
  if (h.pos.y < movement.fallLimit) { const s = w.area.spawns[h.name]; place(h, s.at[0], s.at[1], s.at[2], s.yaw); }
}
