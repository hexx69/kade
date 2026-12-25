import cfg from "../data/life.json" with { type: "json" };
import { STEP } from "../loop.ts";
import { copy, set, v } from "../physics.ts";
import type { World } from "../world.ts";

const TAU = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const orbit = (b: Bird, age: number, out: Bird["pos"]) => {
  const angle = age / b.spec.period * TAU, [x, y, z] = b.spec.orbit, [a, d] = b.spec.span;
  set(out, x + Math.cos(angle) * a, y + .8 * Math.sin(angle * 2 + b.spec.phase), z + Math.sin(angle) * d);
};
function bird(spec: typeof cfg.birds[number]) {
  const [x, y, z] = spec.perch;
  const b = {
    spec, pos: v(x, y, z), prev: v(x, y, z), start: v(x, y, z), target: v(), yaw: 0, bank: 0, pitch: 0,
    age: spec.phase, elapsed: 0, flap: 0, fold: 0, scared: 0,
    mode: (spec.kind === "gull" && spec.phase < 8 ? "perch" : "air") as "air" | "land" | "perch" | "takeoff",
  };
  if (b.mode === "air") orbit(b, b.age, b.pos);
  else b.fold = 1;
  copy(b.prev, b.pos);
  return b;
}
export type Bird = ReturnType<typeof bird>;
export const createBirds = () => cfg.birds.map(bird);
const close = (x: number, y: number, z: number, p: Bird["pos"], range: number) =>
  Math.abs(p.y - y) < range && (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2 < range * range;

export function stepBirds(w: World, danger: boolean) {
  const { life, fight } = w;
  const begin = Math.max(life.cue, fight.serial - fight.cue.length);
  const hero = w.heroes[w.active].pos, dog = w.dog.pos;
  for (const b of life.birds) {
    const swallow = b.spec.kind === "swallow";
    const [x, y, z] = b.spec.perch;
    b.scared = Math.max(0, b.scared - STEP);
    for (let i = begin; i < fight.serial; i++) {
      const e = fight.cue[i % fight.cue.length];
      if (e.sound === "bell" || e.sound === "stone" && (e.x - x) ** 2 + (e.z - z) ** 2 < 110) b.scared = 8;
    }
    const busy = danger || b.scared > 0 || close(x, y, z, hero, 3.5) ||
      close(x, y, z, w.heroes[1 - w.active].pos, 3.2) || close(x, y, z, dog, 2.25);
    copy(b.prev, b.pos);
    b.elapsed += STEP; b.age += STEP;
    const turn = b.age / b.spec.period * TAU;
    if (b.mode === "air") {
      orbit(b, b.age, b.pos);
      if (!swallow && !busy && b.elapsed > 11 + b.spec.phase % 6 &&
          (x - b.pos.x) ** 2 + (z - b.pos.z) ** 2 < 145) {
        b.mode = "land"; b.elapsed = 0; copy(b.start, b.pos);
      }
    } else if (b.mode === "perch") {
      const cycle = b.elapsed / 5.7, leap = Math.min(1, (cycle % 1) * 18);
      const hop = Math.sin(leap * Math.PI);
      const next = Math.floor(cycle);
      set(b.pos, x + .14 * mix(Math.sin(next), Math.sin(next + 1), smooth(leap)), y + hop * .105, z);
      if (busy || b.elapsed > 5 + b.spec.phase % 5) {
        b.mode = "takeoff"; b.elapsed = 0; copy(b.start, b.pos);
      }
    } else if (b.mode === "land") {
      const raw = Math.min(1, b.elapsed / 2.35), t = smooth(raw);
      set(b.pos, mix(b.start.x, x, t), mix(b.start.y, y, t) + Math.sin(raw * Math.PI) * .58, mix(b.start.z, z, t));
      if (busy || raw === 1) {
        b.mode = busy ? "takeoff" : "perch"; b.elapsed = 0; copy(b.start, b.pos);
      }
    } else {
      orbit(b, b.age, b.target);
      const raw = Math.min(1, b.elapsed / 2.7), t = smooth(raw);
      set(b.pos, mix(b.start.x, b.target.x, t), mix(b.start.y, b.target.y, t) + Math.sin(raw * Math.PI) * 1.35, mix(b.start.z, b.target.z, t));
      if (raw === 1) { b.mode = "air"; b.elapsed = 0; }
    }
    const dx = b.pos.x - b.prev.x, dy = b.pos.y - b.prev.y, dz = b.pos.z - b.prev.z;
    const forward = Math.hypot(dx, dz);
    if (forward > .005 && b.mode !== "perch") {
      const yaw = Math.atan2(dx, dz);
      const change = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw));
      b.yaw += Math.max(-.21, Math.min(.21, change));
      b.pitch += (-Math.max(-.45, Math.min(.55, Math.atan2(dy, forward))) - b.pitch) * .14;
      b.bank += (Math.max(-.43, Math.min(.43, -change * 3.7)) - b.bank) * .19;
    } else {
      b.pitch *= .9; b.bank *= .9;
    }
    b.fold += ((b.mode === "perch" ? 1 : b.mode === "land" ? .22 : 0) - b.fold) * .14;
    const beat = swallow || b.mode === "takeoff" || b.mode === "land";
    const glide = beat ? 1 : Math.max(0, Math.sin(turn * 4 + b.spec.phase));
    b.flap = (Math.sin(b.age * (swallow ? 47 : 15)) * .84 * glide + .095) * (1 - b.fold);
  }
  life.cue = fight.serial;
}
