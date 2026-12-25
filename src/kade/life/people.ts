import { createAnimals } from "./animals.ts";
import { createBirds } from "./birds.ts";
import config from "../data/life.json" with { type: "json" };
import type { Solid } from "../area.ts";
import { STEP } from "../loop.ts";
import { copy, v, type V } from "../physics.ts";
import type { World } from "../world.ts";
import { ground, waypoint } from "./ground.ts";

const mark = ([x, y, z]: number[]) => v(x, y, z);
const distance = (a: V, b: V) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (value: number, to: number, change: number) => value + Math.max(-change, Math.min(change, to - value));

function resident(spec: typeof config.people[number], solids: Solid[]) {
  const pos = mark(spec.route[0]), map = ground(solids, pos.y, .21, 1.76 * spec.scale[1]);
  return {
    spec, map, route: spec.route.map(p => map.field(mark(p))), shelter: map.field(mark(spec.shelter)),
    pos, prev: { ...pos }, aim: v(), yaw: spec.yaw, prevYaw: spec.yaw, gaze: 0,
    destination: null as import("./ground.ts").Destination | null, pace: 0, stride: 0, clock: spec.phase, hold: Math.max(1, spec.wait - spec.phase),
    index: 0, alarm: 0, gesture: 0, nextGesture: 0, decision: 0,
    action: spec.job, hidden: false, respect: 0,
  };
}
export function createLife(area: string, solids: Solid[]) {
  return { people: area === "terrace" ? config.people.map(p => resident(p, solids)) : [], birds: area === "terrace" ? createBirds() : [], animals: area === "terrace" ? createAnimals(solids) : null, cue: 0 };
}
export type Resident = ReturnType<typeof resident>;

function walk(p: Resident, x: number, z: number, speed: number, hero: V) {
  let dx = x - p.pos.x, dz = z - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < .027) return false;
  dx /= d; dz /= d;
  const hx = p.pos.x - hero.x, hz = p.pos.z - hero.z, near = Math.hypot(hx, hz);
  if (Math.abs(hero.y - p.pos.y) < 1.3 && near > .02 && near < 1.0 && hx * dx + hz * dz < .16) {
    const lean = hx * dz - hz * dx >= 0 ? 1 : -1;
    const side = (1 - near) * 2.2 * lean;
    const mx = dx + dz * side, mz = dz - dx * side, length = Math.hypot(mx, mz);
    dx = mx / length; dz = mz / length;
  }
  const stride = Math.min(d, speed * STEP);
  const tx = p.pos.x + dx * stride, tz = p.pos.z + dz * stride;
  if (!p.map.free(tx, tz)) return false;
  p.pos.x = tx; p.pos.z = tz;
  p.yaw += Math.max(-.14, Math.min(.14, angle(Math.atan2(dx, dz) - p.yaw)));
  p.stride += stride;
  return true;
}

export function stepPeople(w: World, danger: boolean) {
  const active = w.heroes[w.active].pos, partner = w.heroes[1 - w.active].pos;
  for (const p of w.life.people) {
    copy(p.prev, p.pos); p.prevYaw = p.yaw;
    const activeNear = Math.abs(active.y - p.pos.y) < 1.6 ? distance(active, p.pos) : Infinity;
    const partnerNear = Math.abs(partner.y - p.pos.y) < 1.6 ? distance(partner, p.pos) : Infinity;
    const hero = activeNear <= partnerNear || p.hidden ? active : partner;
    const near = Math.min(activeNear, partnerNear);
    p.alarm = danger ? 1.6 + p.spec.phase * .19 : Math.max(0, p.alarm - STEP);
    const hiding = p.alarm > 0;
    if (hiding) p.hold = 0;
    if (!hiding && w.speech.person === p) {
      p.yaw += Math.max(-.075, Math.min(.075, angle(Math.atan2(active.x - p.pos.x, active.z - p.pos.z) - p.yaw)));
      p.gaze = approach(p.gaze, 0, 3 * STEP);
      p.pace = approach(p.pace, 0, 9 * STEP);
      p.action = p.spec.job === "sit" ? "sit" : "idle";
      continue;
    }
    if (!hiding && p.respect > 0) {
      p.respect -= STEP;
      p.yaw += Math.max(-.075, Math.min(.075, angle(Math.atan2(active.x - p.pos.x, active.z - p.pos.z) - p.yaw)));
      p.pace = approach(p.pace, 0, 9 * STEP);
      p.action = "hide";
      continue;
    }
    const child = p.spec.id === "child", dog = w.dog.pos;
    const chasing = !hiding && child && p.clock % 12 < 3.4 && Math.abs(dog.y - p.pos.y) < .2 &&
      distance(dog, p.pos) < 5.5 && p.map.free(dog.x, dog.z);
    const destination = hiding ? p.shelter : p.route[p.index];
    const gap = distance(destination.target, p.pos);
    const speed = hiding ? 3.0 : child ? 2.45 : 1.23;
    let moving = false;
    if (chasing && distance(dog, p.pos) > 1.0) {
      p.destination = null;
      moving = walk(p, dog.x, dog.z, speed, hero);
      p.decision += STEP;
    } else if (gap > .055) {
      if (p.destination !== destination || distance(p.pos, p.aim) < .031) waypoint(destination, p.pos, p.aim, p.map);
      p.destination = destination;
      moving = walk(p, p.aim.x, p.aim.z, speed, hero);
    } else if (!hiding) {
      p.hold -= STEP;
      if (p.hold <= 0 && p.route.length > 1) {
        p.index = (p.index + 1) % p.route.length;
        p.hold = p.spec.wait;
      }
    }
    if (p.decision > 3) { p.hold = p.spec.wait; p.decision = 0; }
    p.hidden = hiding && gap < .12;
    if (near < 2.2 && !hiding && !moving && p.nextGesture <= 0) {
      p.gesture = 1.2; p.nextGesture = 11 + p.spec.phase;
    }
    p.gesture = Math.max(0, p.gesture - STEP);
    p.nextGesture -= STEP;
    const gaze = near < 5 || p.hidden ? angle(Math.atan2(hero.x - p.pos.x, hero.z - p.pos.z) - p.yaw) : 0;
    p.gaze = approach(p.gaze, Math.max(-.9, Math.min(.9, gaze)), 2.6 * STEP);
    if (!moving && !p.hidden) p.yaw += Math.max(-.048, Math.min(.048, angle(p.spec.yaw - p.yaw)));
    p.action = moving ? hiding || child ? "run" : p.spec.job === "carry" ? "carry" : "walk"
      : p.hidden ? "hide" : hiding ? "idle" : p.gesture > 0 && p.spec.job !== "sit" ? "greet" : p.spec.job;
    p.pace = approach(p.pace, moving ? speed : 0, 9 * STEP);
    p.clock += STEP;
  }
}

/** The distance-driven part of the resident's pose clock is shared with footstep contacts. */
export function residentCycles(person: Resident, motion: string) {
  if (person.pace <= .15 || (motion !== "carry" && motion !== "run" && motion !== "walk")) return -1;
  return person.stride / ((motion === "run" ? 1.98 : 1.22) * person.spec.scale[1]);
}

export function residentMotion(person: Resident, addressed: boolean) {
  if ((person.action === "carry" && person.pace < .15) || (addressed && person.spec.id === "carrier")) return "basket";
  return person.action === "goods" && person.clock % 12 > 8 ? "call" : person.action;
}
