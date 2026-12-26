// Blade positions are in Halvar's space. The first three values place the grip;
// the next three point toward the tip. The spline keeps the drawn sword at one length.
import type { Hero } from "../world.ts";
import type { Blade, Move } from "./state.ts";

type Key = readonly [number, number, number, number, number, number];
type Cut = { keys: readonly Key[]; coil: number; drive: number };
export const CUTS = {
  light1: { coil: -.43, drive: .24, keys: [
    [-.42, 1.63, .10, -.94, .50, -.33], [-.30, 1.42, .40, -.23, .31, 1], [.07, 1.15, .32, 1, -.39, .31],
  ] },
  light2: { coil: .36, drive: .25, keys: [
    [.16, 1.22, .34, .97, -.10, -.20], [-.12, 1.30, .40, .16, .11, 1], [-.48, 1.52, .18, -.99, .31, .23],
  ] },
  light3: { coil: -.40, drive: .22, keys: [
    [-.43, 1.12, .10, -.89, -.40, -.50], [-.24, 1.24, .33, -.19, -.26, 1], [.11, 1.51, .31, .85, .66, .32],
  ] },
  light4: { coil: .49, drive: .34, keys: [
    [.11, 1.40, .32, .85, .24, -.48], [-.10, 1.24, .40, .24, -.15, 1], [-.42, 1.15, .09, -1, -.18, .18],
  ] },
  heavy: { coil: -.28, drive: .39, keys: [
    [-.34, 1.71, .13, -.38, .74, -.65], [-.24, 1.56, .34, -.09, .63, .91],
    [-.18, 1.28, .41, .07, -.13, 1], [-.20, 1.06, .24, .17, -.88, .48],
  ] },
  thrust: { coil: -.28, drive: .46, keys: [
    [-.43, 1.20, .02, -.07, .09, 1], [-.31, 1.27, .24, .09, .05, 1], [-.18, 1.34, .44, .10, .03, 1],
  ] },
  running: { coil: -.47, drive: .49, keys: [
    [-.40, 1.34, .00, -.60, .48, -.68], [-.30, 1.39, .34, -.37, .16, 1], [.10, 1.45, .35, .91, .20, .34],
  ] },
  rising: { coil: -.33, drive: .28, keys: [
    [-.37, 1.13, .14, -.61, -.77, -.09], [-.23, 1.22, .31, -.13, -.28, 1], [-.14, 1.68, .30, .26, .91, .38],
  ] },
} as const satisfies Record<string, Cut>;
export type CutMove = keyof typeof CUTS;
export const cutOf = (move: Move): Cut | undefined => Object.hasOwn(CUTS, move) ? CUTS[move as CutMove] : undefined;
export const GRIP_TO_EDGE = .095, SWORD_REACH = .759;
const READY: Key = [-.31, 1.18, .21, -.51, .66, .70];
export const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function spline(a: number, b: number, c: number, d: number, t: number) {
  const m = (c - a) * .5, n = (d - b) * .5;
  return b + t * (m + t * (3 * (c - b) - 2 * m - n + t * (2 * (b - c) + m + n)));
}

type Timing = { startup: number; active: number; recovery: number };
export function cutValue(cut: Cut, a: Timing, time: number, field: number) {
  const { keys } = cut, last = keys.length - 1;
  if (time <= a.startup) return mix(READY[field], keys[0][field], smooth(time / a.startup));
  if (time >= a.startup + a.active) {
    const follow = (time - a.startup - a.active) / a.recovery;
    return mix(keys[last][field], READY[field], smooth((follow - .13) / .87));
  }
  const p = (time - a.startup) / a.active * last, i = Math.floor(p);
  return spline(keys[Math.max(0, i - 1)][field], keys[i][field], keys[i + 1][field], keys[Math.min(last, i + 2)][field], p - i);
}

/** The simulation and the drawing sample the same blade, including the grip-to-edge distance. */
export function cutBlade(cut: Cut, a: Timing, t: number, h: Hero, k: number, out: Blade) {
  const yaw = h.prevYaw + Math.atan2(Math.sin(h.yaw - h.prevYaw), Math.cos(h.yaw - h.prevYaw)) * k;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const side = cutValue(cut, a, t, 0), ahead = cutValue(cut, a, t, 2);
  const gx = mix(h.prev.x, h.pos.x, k) + side * c + ahead * s;
  const gy = mix(h.prev.y, h.pos.y, k) + cutValue(cut, a, t, 1);
  const gz = mix(h.prev.z, h.pos.z, k) - side * s + ahead * c;
  const u = cutValue(cut, a, t, 3), v = cutValue(cut, a, t, 4), w = cutValue(cut, a, t, 5);
  const n = Math.hypot(u, v, w);
  const x = (u * c + w * s) / n, y = v / n, z = (-u * s + w * c) / n;
  const far = SWORD_REACH * (1.86 / 1.75);
  out.base.x = gx + x * GRIP_TO_EDGE; out.base.y = gy + y * GRIP_TO_EDGE; out.base.z = gz + z * GRIP_TO_EDGE;
  out.tip.x = gx + x * far; out.tip.y = gy + y * far; out.tip.z = gz + z * far;
}

const flow = { cut: .09, dodge: .04, guard: .11, travel: .18 } as const;
export function cutFlows(a: Timing, time: number, into: keyof typeof flow) {
  return time >= a.startup + a.active + Math.min(flow[into], a.recovery);
}
