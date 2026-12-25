// The cinematic camera on R: it films whoever is the subject while the player keeps playing.
// Rewritten small from the city's src/world/player-cinema.ts. It only asks the level questions; the drawing reads the result.
import data from "./data/cinema.json" with { type: "json" };
import { STEP } from "./loop.ts";
import { copy, set, v, type Physics, type Collider, type V } from "./physics.ts";

/** A man today, a horse or a boat later: where it is, where it heads, how fast, and what of it must stay in sight. */
export type Subject = { pos: V; yaw: number; speed: number; height: number; grounded: boolean; collider: Collider };
export const SHOTS = ["track", "pass", "wide", "orbit", "close", "high"] as const;
export type Shot = (typeof SHOTS)[number];
/** "chase" is the ordinary play camera, used while nothing better is clear. */
export type Cut = Shot | "chase";

export function createCinema() {
  return {
    on: false, shot: "chase" as Cut, last: "chase" as Cut, count: 0, t: 0, seconds: 0, hidden: 0, stairs: 0, side: 1,
    /** Where the subject is heading, turned slowly so that a shot does not whip round with him. */
    heading: 0, angle: 0, lastY: 0, rise: 0,
    eye: v(), at: v(), fov: 55, prevEye: v(), prevAt: v(), anchor: v(),
    /** The heading movement keys are read against while they stay held, or NaN. */
    hold: NaN,
    /** 1 just after switching off, falling to 0: the share of the last shot still to be blended away. */
    back: 0, fromEye: v(), fromAt: v(), fromFov: 55,
    startX: 0, startZ: 0, startYaw: 0,
  };
}
export type Cinema = ReturnType<typeof createCinema>;

const probe = v(), eye = v(), at = v();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What suits the moment, best first. `standing`, `stairs` and speed come from the subject, never from the keys. */
export function fitting(speed: number, stairs: boolean): readonly Shot[] {
  if (stairs && speed > data.stillUnder) return ["high", "pass", "wide", "track"];
  if (speed <= data.stillUnder) return ["orbit", "close", "wide"];
  return speed < data.fastOver ? ["track", "pass", "close", "wide"] : ["track", "pass", "wide"];
}

/** Where a shot puts the eye and what it looks at. `t` is seconds since the cut. */
function compose(c: Cinema, s: Subject, shot: Shot, t: number, vista: number) {
  const d = data.shots[shot], x = Math.sin(c.heading), z = Math.cos(c.heading), p = s.pos;
  // Right of the path. Staying on one side keeps his direction on screen the same from cut to cut.
  const rx = -z * c.side, rz = x * c.side;
  set(at, p.x + x * d.lead, p.y + s.height * d.look, p.z + z * d.lead);
  if (shot === "pass") copy(eye, c.anchor);
  else if (shot === "orbit") {
    const a = c.angle + c.side * data.orbitSpeed * t;
    set(eye, p.x + Math.sin(a) * d.side, p.y + s.height * d.up, p.z + Math.cos(a) * d.side);
  } else if (shot === "wide") {
    // From inland of him towards the open side, so he stands small against it.
    const vx = Math.sin(vista), vz = Math.cos(vista);
    set(eye, p.x - vx * d.along - vz * d.side * c.side, p.y + d.up, p.z - vz * d.along + vx * d.side * c.side);
  } else set(eye, p.x + x * d.along + rx * d.side, p.y + (shot === "high" ? d.up : s.height * d.up), p.z + z * d.along + rz * d.side);
}

/** Is the eye in open air, and can it see his head or chest past walls and the other people? */
function clear(P: Physics, s: Subject, from: V) {
  if (!P.free(from, data.radius) || from.y < data.lowest) return false;
  set(probe, s.pos.x, s.pos.y + s.height * .92, s.pos.z);
  if (P.sight(from, probe, s.collider)) return true;
  probe.y = s.pos.y + s.height * .62;
  return P.sight(from, probe, s.collider);
}

/** Cuts to the next shot that fits and is clear. Keeps to the same side unless nothing there works. */
function cut(c: Cinema, P: Physics, s: Subject, vista: number) {
  const list = fitting(s.speed, c.stairs > 0), own = c.side;
  c.heading = s.yaw;
  for (let pass = 0; pass < 2; pass++) {
    c.side = pass ? -own : own;
    for (let i = 0; i < list.length; i++) {
      const shot = list[(c.count + i) % list.length];
      if (shot === c.last) continue;
      // A fixed camera stands where he will walk by.
      if (shot === "pass") {
        const d = data.shots.pass, ahead = Math.max(2.5, s.speed * d.along), x = Math.sin(s.yaw), z = Math.cos(s.yaw);
        set(c.anchor, s.pos.x + x * ahead - z * c.side * d.side, s.pos.y + s.height * d.up, s.pos.z + z * ahead + x * c.side * d.side);
      }
      // The orbit starts in front of him and to the chosen side.
      c.angle = s.yaw - c.side * .7;
      compose(c, s, shot, 0, vista);
      if (!clear(P, s, eye)) continue;
      // It must still be clear a moment later, or the cut would be followed by another at once.
      set(probe, s.pos.x + Math.sin(s.yaw) * s.speed * .8, s.pos.y + s.height * .8, s.pos.z + Math.cos(s.yaw) * s.speed * .8);
      if (shot === "pass" && !P.sight(eye, probe, s.collider)) continue;
      c.shot = c.last = shot; c.count++; c.t = c.hidden = 0;
      // Between 3 and 6 seconds, different each time but the same on every run.
      c.seconds = data.minSeconds + (data.maxSeconds - data.minSeconds) * ((c.count * .618) % 1);
      c.fov = data.shots[shot].fov;
      copy(c.eye, eye); copy(c.at, at); copy(c.prevEye, eye); copy(c.prevAt, at);
      return true;
    }
  }
  c.side = own;
  return false;
}

export function start(c: Cinema, s: Subject, viewYaw: number, held: boolean) {
  c.on = true; c.shot = c.last = "chase"; c.t = c.seconds = c.hidden = c.stairs = c.back = c.rise = 0;
  c.heading = s.yaw; c.lastY = s.pos.y; c.startX = s.pos.x; c.startZ = s.pos.z; c.startYaw = viewYaw;
  if (held && Number.isNaN(c.hold)) c.hold = viewYaw;
}

/** The yaw of the current view on the ground. */
export const facing = (c: Cinema) => Math.atan2(c.at.x - c.eye.x, c.at.z - c.eye.z);

/** Leaves the cinema. Returns the yaw the play camera should take. `blend` is false for a plain cut. */
export function stop(c: Cinema, s: Subject, held: boolean, blend: boolean) {
  if (held && Number.isNaN(c.hold) && c.shot !== "chase") c.hold = facing(c);
  c.back = blend && c.shot !== "chase" ? 1 : 0;
  copy(c.fromEye, c.eye); copy(c.fromAt, c.at); c.fromFov = c.fov;
  c.on = false; c.shot = "chase";
  if (!Number.isNaN(c.hold)) return c.hold;
  return Math.hypot(s.pos.x - c.startX, s.pos.z - c.startZ) < .5 ? c.startYaw : s.yaw;
}

/** The heading movement keys are relative to: whatever they meant when pressed, until they are all released. */
export function steer(c: Cinema, held: boolean, playYaw: number) {
  if (!held) c.hold = NaN;
  if (!Number.isNaN(c.hold)) return c.hold;
  if (!c.on || c.shot === "chase") return playYaw;
  const yaw = facing(c);
  if (held) c.hold = yaw;
  return yaw;
}

/** A fall he cannot see the bottom of from where he is: the player needs the play camera back. */
export const danger = (P: Physics, s: Subject) => !s.grounded && P.ray(s.pos.x, s.pos.y + .1, s.pos.z, 0, -1, 0, data.drop) >= data.drop;

/** One step while it is on. */
export function direct(c: Cinema, P: Physics, s: Subject, vista: number) {
  // Stairs raise or lower him steadily while his feet stay down.
  c.rise += ((s.grounded ? (s.pos.y - c.lastY) / STEP : 0) - c.rise) * .08;
  c.lastY = s.pos.y;
  c.stairs = Math.abs(c.rise) > data.stairsRise ? data.stairsSeconds : Math.max(0, c.stairs - STEP);
  if (s.speed > data.stillUnder) c.heading += wrap(s.yaw - c.heading) * Math.min(1, data.headingRate * STEP);
  copy(c.prevEye, c.eye); copy(c.prevAt, c.at);
  c.t += STEP;
  if (c.shot === "chase") {
    if (c.t >= c.seconds && !cut(c, P, s, vista)) { c.t = 0; c.seconds = .5; }
    return;
  }
  if (c.t >= c.seconds && cut(c, P, s, vista)) return;
  compose(c, s, c.shot, c.t, vista);
  copy(c.at, at);
  if (P.free(eye, data.radius) && eye.y >= data.lowest) copy(c.eye, eye);
  else c.hidden = data.hiddenSeconds;
  c.hidden = clear(P, s, c.eye) ? 0 : c.hidden + STEP;
  if (c.hidden >= data.hiddenSeconds && !cut(c, P, s, vista)) { c.shot = "chase"; c.t = 0; c.seconds = .5; c.hidden = 0; }
}
