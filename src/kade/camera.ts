// Third-person camera. The arm is swept as a ball, so the eye and its near plane stay outside walls.
import data from "./data/camera.json" with { type: "json" };
import { swimming, SEA } from "./swim.ts";
import { crabFraming, crabOn } from "./crab/state.ts";
import { living } from "./fight/round.ts";
import { STEP } from "./loop.ts";
import { copy, RAPIER, set, v, type V } from "./physics.ts";
import { active, type Hero, type World } from "./world.ts";

const head = v(), side = v(), dir = v(), up = v(0, 1, 0);
let ball: InstanceType<typeof RAPIER.Ball> | undefined, small: typeof ball;

/** The eye that belongs to a pivot, two angles, a sideways offset and an arm length. Returns `out`. */
export function eye(out: V, pivot: V, yaw: number, pitch: number, shoulder: number, arm: number) {
  const s = Math.sin(yaw), c = Math.cos(yaw), flat = Math.cos(pitch) * arm;
  return set(out, pivot.x - c * shoulder - s * flat, pivot.y - Math.sin(pitch) * arm, pivot.z + s * shoulder - c * flat);
}
type Shot = World["camera"]["prev"];
/** Where the camera stands and a point it looks through, for a state or a blend of two. */
export function pose(from: V, to: V, s: Shot) {
  eye(from, s.pivot, s.yaw, s.orbitPitch, s.shoulder, s.arm);
  from.y += s.lift;
  const pitch = s.pitch + s.tilt + (s.orbitPitch - s.pitch) * .7, flat = Math.cos(pitch);
  set(to, from.x + Math.sin(s.yaw) * flat, from.y + Math.sin(pitch), from.z + Math.cos(s.yaw) * flat);
}
/** Swaps to another hero with a short glide, or a cut if a wall stands between them. */
export function glide(w: World, to: Hero) {
  const cam = w.camera, p = cam.pivot, x = to.pos.x - p.x, y = to.pos.y + data.pivot - p.y, z = to.pos.z - p.z, far = Math.hypot(x, y, z);
  const open = far < .01 || w.physics.ray(p.x, p.y, p.z, x / far, y / far, z / far, far) >= far;
  copy(cam.from, p); cam.blend = open ? 1 : 0; cam.cut = !open;
}
/** Out to the shoulder, then back from there, so neither leg can pass through a wall. */
function reach(w: World, cam: World["camera"], extra: number) {
  const step = cam.cut ? Infinity : data.outSpeed * STEP;
  // A short arm brings the camera in over the head, or the hero slides out of the side of the picture.
  const wanted = data.shoulder * Math.min(1, cam.arm / data.squeeze);
  set(dir, -Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
  const room = w.physics.sweep(cam.pivot, dir, data.shoulder, ball!);
  cam.shoulder = Math.min(room, wanted, cam.cut ? Infinity : cam.shoulder + step);
  eye(side, cam.pivot, cam.yaw, cam.orbitPitch, cam.shoulder, 0);
  eye(dir, side, cam.yaw, cam.orbitPitch, 0, 1);
  set(dir, dir.x - side.x, dir.y - side.y, dir.z - side.z);
  const target = w.fight.finisher >= 0 ? 2.45 : w.fight.mode === "active" ? data.distance + .45 + extra : data.distance;
  const length = w.physics.sweep(side, dir, target, ball!);
  cam.arm = Math.min(length, cam.cut ? length : cam.arm + step);
}
/** How long the arm would be if the view stood at this yaw. */
function armAt(w: World, cam: World["camera"], yaw: number, pitch = cam.orbitPitch, pivot = cam.pivot, arm = data.distance) {
  set(dir, -Math.cos(yaw), 0, Math.sin(yaw));
  const shoulder = w.physics.sweep(pivot, dir, cam.shoulder, ball!);
  eye(side, pivot, yaw, pitch, shoulder, 0);
  eye(dir, side, yaw, pitch, 0, 1);
  set(dir, dir.x - side.x, dir.y - side.y, dir.z - side.z);
  return w.physics.sweep(side, dir, arm, ball!);
}
const TURNS = [.5, 1, 1.57, 2.1, 2.6];
/**
 * With his back to a wall there is no picture behind him. While he stands and the view is left alone,
 * it swings along the wall, where the arm has room and he is seen against the world instead of the floor.
 */
function swing(w: World, cam: World["camera"]) {
  const c = w.commands, h = active(w);
  // Never while keys are held: they are camera relative, and turning the view would turn him.
  if (w.cinema.on || c.lookX || c.lookY || Math.hypot(h.intent.x, h.intent.z) > .1 || h.move.kind || cam.blend > 0) { cam.still = 0; cam.swing = NaN; return; }
  if ((cam.still += STEP) < data.swingAfter) return;
  if (Number.isNaN(cam.swing)) {
    if (cam.arm >= data.swingUnder) return;
    let best = Math.min(data.swingArm, cam.arm + .5);
    for (let i = 0; i < TURNS.length; i++) for (let sign = 1; sign >= -1; sign -= 2) {
      const yaw = cam.yaw + TURNS[i] * sign, room = armAt(w, cam, yaw);
      // The first turn that is enough wins; otherwise the roomiest one.
      if (room > best && (Number.isNaN(cam.swing) || best < data.swingArm)) { best = room; cam.swing = yaw; }
    }
    if (Number.isNaN(cam.swing)) { cam.still = 0; return; }
  }
  const gap = cam.swing - cam.yaw, step = data.swingSpeed * STEP;
  if (Math.abs(gap) <= step) { cam.yaw = cam.swing; cam.swing = NaN; cam.still = 0; }
  else cam.yaw += Math.sign(gap) * step;
}
export function look(w: World, seconds: number) {
  const cam = w.camera, c = w.commands, h = active(w), prev = cam.prev;
  prev.yaw = cam.yaw; prev.pitch = cam.pitch; prev.orbitPitch = cam.orbitPitch; prev.shoulder = cam.shoulder; prev.arm = cam.arm; prev.lift = cam.lift; prev.tilt = cam.tilt; copy(prev.pivot, cam.pivot);
  // While the cinema films, the mouse must not turn the unseen play camera.
  if (!w.cinema.on) {
    cam.yaw -= c.lookX;
    cam.pitch = Math.max(data.minPitch, Math.min(data.maxPitch, cam.pitch - c.lookY));
  }
  const below = Math.max(0, Math.min(1, (SEA - h.pos.y - h.height * .94 - .04) * 3));
  const pivotHeight = swimming(h) ? h.height * .88 + .26 - below * .75 : data.pivot;
  set(head, h.pos.x, h.pos.y + pivotHeight, h.pos.z);
  const f = w.fight, focus = f.finisher >= 0 ? f.finisher : f.turn >= 0 ? f.turn : f.lock;
  const boss = crabOn(w.crab);
  let extra = 0;
  ball ??= new RAPIER.Ball(data.radius);
  if (!h.water.mode && f.mode === "active" && (living(w, focus) || boss)) {
    const target = boss ? w.crab.pos : w.guards[focus].pos;
    const dx = target.x - h.pos.x, dz = target.z - h.pos.z;
    const gap = Math.hypot(dx, dz), bearing = Math.atan2(dx, dz);
    const frame = boss && !w.cinema.on ? crabFraming(w.crab, gap) : 0;
    const pitch = (boss ? w.crab.move === "entrance" ? -.105 : -.255 : -.34) - frame * .15;
    const follow = Math.min(.32, .65 / Math.max(.1, gap));
    head.x += dx * follow; head.z += dz * follow;
    let offset = boss ? -.58 : .56;
    if (frame > 0) {
      const flank = w.crab.move === "snap" ? .56 : -.71;
      offset += (flank - offset) * frame;
      extra = frame * .93;
      const arm = data.distance + .45 + extra;
      if (armAt(w, cam, bearing + offset, pitch, head, arm) < 2.5) {
        const alternate = -flank * frame;
        const room = armAt(w, cam, bearing + alternate, pitch, head, arm);
        if (room > armAt(w, cam, bearing + offset, pitch, head, arm) + .55) offset = alternate;
      }
    }
    const yaw = bearing + offset, difference = Math.atan2(Math.sin(yaw - cam.yaw), Math.cos(yaw - cam.yaw));
    cam.yaw += difference * Math.min(1, 12 * STEP);
    cam.pitch += (pitch - cam.pitch) * 6 * STEP;
  }
  if (cam.blend > 0) {
    cam.blend = Math.max(0, cam.blend - STEP / seconds);
    const k = cam.blend * cam.blend * (3 - 2 * cam.blend);
    set(head, head.x + (cam.from.x - head.x) * k, head.y + (cam.from.y - head.y) * k, head.z + (cam.from.z - head.z) * k);
  } else if (!cam.cut) {
    // Stairs move the capsule in small jumps; the camera rides over them.
    head.y = cam.pivot.y + (head.y - cam.pivot.y) * Math.min(1, data.riseSpeed * STEP);
    if (Math.abs(head.y - h.pos.y - pivotHeight) > .5) head.y = h.pos.y + pivotHeight;
  }
  if (!h.water.mode) head.y = Math.max(head.y, w.physics.deckRim(h.pos.x, h.pos.y, h.pos.z) + data.radius + .04);
  // Keep the orbit close to the swimmer's depth as the player aims through the surface.
  cam.orbitPitch = swimming(h)
    ? Math.min(.04, cam.pitch + Math.max(0, -.08 - cam.pitch) * below)
    : cam.pitch;
  copy(cam.pivot, head);
  // A new view has no arm length yet, so it is measured once with the full shoulder first.
  if (cam.cut) { cam.arm = data.distance; reach(w, cam, extra); cam.still = 0; cam.swing = NaN; }
  else if (!swimming(h) && f.mode !== "active") swing(w, cam);
  reach(w, cam, extra);
  // While the arm has nowhere to go: rise just over his head and keep looking ahead, never down at the floor.
  const squeeze = Math.max(0, 1 - cam.arm / data.squeeze);
  eye(side, cam.pivot, cam.yaw, cam.orbitPitch, cam.shoulder, cam.arm);
  const want = squeeze * data.rise, headroom = want > 0 ? w.physics.sweep(side, up, want, small ??= new RAPIER.Ball(data.radius * .8)) : 0;
  cam.lift = Math.min(headroom, cam.cut ? want : cam.lift + Math.max(-data.liftSpeed * STEP, Math.min(data.liftSpeed * STEP, want - cam.lift)));
  cam.tilt = Math.min(0, data.squeezePitch - cam.pitch) * (data.rise ? cam.lift / data.rise : 0);
  settleSwimView(w, h);
  if (cam.cut) { prev.lift = cam.lift; prev.tilt = cam.tilt; prev.yaw = cam.yaw; prev.pitch = cam.pitch; prev.orbitPitch = cam.orbitPitch; prev.shoulder = cam.shoulder; prev.arm = cam.arm; copy(prev.pivot, cam.pivot); cam.cut = false; }
}

const desiredEye = v(), travel = v(), escape = v(), proposed = v(), previousAim = v();
const glideClearance = .015;
function moveEye(w: World, from: V, target: V, cap: number, out: V) {
  set(travel, target.x - from.x, target.y - from.y, target.z - from.z);
  const distance = Math.hypot(travel.x, travel.y, travel.z);
  if (distance < .0001) { copy(out, from); return 0; }
  set(travel, travel.x / distance, travel.y / distance, travel.z / distance);
  const length = Math.min(cap, distance);
  const room = w.physics.sweep(from, travel, length, ball!);
  const step = room === length ? length : Math.max(0, room - glideClearance);
  set(out, from.x + travel.x * step, from.y + travel.y * step, from.z + travel.z * step);
  return step;
}

function settleSwimView(w: World, h: Hero) {
  const cam = w.camera, view = cam.swimView, was = view.on;
  const wet = swimming(h), m = h.move;
  const rim = m.kind === "climb"
    ? w.physics.deckRim(m.x + m.dx * m.land, m.landY, m.z + m.dz * m.land)
    : -Infinity;
  const boarding = Number.isFinite(rim);
  view.on = wet || boarding || (was && !cam.cut);
  view.beforeTrack = view.track;
  view.track = cam.cut ? 0 : view.track + ((boarding ? 1 : 0) - view.track) * Math.min(1, STEP * (boarding ? 9 : 7));
  if (!view.on) return;

  eye(desiredEye, cam.pivot, cam.yaw, cam.orbitPitch, cam.shoulder, cam.arm);
  desiredEye.y += cam.lift;
  if (boarding) {
    // Stay on the water side of the ledge until the body has crossed it, with room to see his hands.
    const amount = view.track;
    desiredEye.x += (m.x - m.dx * 1.46 + m.dz * .62 - desiredEye.x) * amount;
    desiredEye.z += (m.z - m.dz * 1.46 - m.dx * .62 - desiredEye.z) * amount;
    desiredEye.y += (Math.max(rim + .45, h.pos.y + 1.12) - desiredEye.y) * amount;
  }
  if (!was || cam.cut) {
    if (cam.cut) copy(view.at, desiredEye); else pose(view.at, previousAim, cam.prev);
    // Starting a saved dive inside a gunwale has no previous clear frame. Find room above the rim.
    if (!w.physics.free(view.at, data.radius - glideClearance, true)) {
      for (let i = 1; i <= 12; i++) {
        set(escape, desiredEye.x, desiredEye.y + i * .25, desiredEye.z);
        if (w.physics.free(escape, data.radius, true)) { copy(view.at, escape); break; }
      }
    }
  }
  copy(view.from, view.at);
  if (cam.cut) return;

  const limit = 12 * STEP;
  const moved = moveEye(w, view.from, desiredEye, limit, view.at);
  // Slide along the obstruction when the direct route crosses the bow or quay wall.
  if (moved < limit * .45 && Math.hypot(desiredEye.x - view.at.x, desiredEye.y - view.at.y, desiredEye.z - view.at.z) > limit) {
    const sx = Math.cos(cam.yaw), sz = -Math.sin(cam.yaw);
    let best = moved;
    for (let i = -1; i <= 1; i++) {
      set(escape, desiredEye.x + i * sx * .9, desiredEye.y + (i === 0 ? .9 : 0), desiredEye.z + i * sz * .9);
      const alternate = moveEye(w, view.from, escape, limit, proposed);
      if (alternate > best + .01) { best = alternate; copy(view.at, proposed); }
    }
    // The arm may be on the far side of a boat. Follow the swimmer with a closer view until it clears.
    if (best < limit * .45) {
      const close = moveEye(w, view.from, cam.pivot, limit, proposed);
      if (close > best + .01) { best = close; copy(view.at, proposed); }
    }
    // During the climb, rise alongside the hull before trying to cross its rim.
    if (!wet && best < limit * .45 && desiredEye.y > view.from.y) {
      set(escape, view.from.x, desiredEye.y, view.from.z);
      const climb = moveEye(w, view.from, escape, limit, proposed);
      if (climb > best + .01) { best = climb; copy(view.at, proposed); }
    }
    if (best < limit * .45 && Math.abs(desiredEye.y - view.from.y) > .55
      && w.physics.skirtDeck(escape, view.from, data.radius)) {
      if (moveEye(w, view.from, escape, limit, proposed) > best + .005) copy(view.at, proposed);
    }
  }
  if (!wet && !boarding && view.track < .015
    && Math.hypot(desiredEye.x - view.at.x, desiredEye.y - view.at.y, desiredEye.z - view.at.z) < .001) view.on = false;
}

/** Follow the swept segment between steps so interpolation cannot cut back through the hull. */
export function swimPose(from: V, at: V, view: World["camera"]["swimView"], fraction: number, focus?: V) {
  if (!view.on) return;
  const start = view.from, end = view.at;
  const dx = start.x + (end.x - start.x) * fraction - from.x;
  const dy = start.y + (end.y - start.y) * fraction - from.y;
  const dz = start.z + (end.z - start.z) * fraction - from.z;
  set(from, from.x + dx, from.y + dy, from.z + dz);
  set(at, at.x + dx, at.y + dy, at.z + dz);
  const track = view.beforeTrack + (view.track - view.beforeTrack) * fraction;
  if (focus && track > .001) {
    const x = focus.x - from.x, y = focus.y - from.y, z = focus.z - from.z, gap = Math.hypot(x, y, z);
    if (gap > .05) set(at, at.x + (from.x + x / gap - at.x) * track,
      at.y + (from.y + y / gap - at.y) * track, at.z + (from.z + z / gap - at.z) * track);
  }
}
