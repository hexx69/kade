// Ambient walkers share the level's static rectangles, and remain outside the combat/physics body lists.
import type { Solid } from "../area.ts";
import { v, type V } from "../physics.ts";

const CELL = .5, X = -19.5, Z = -29.5, WIDTH = 79, DEPTH = 119;
const SIZE = WIDTH * DEPTH;
const cell = (x: number, z: number) => Math.round((x - X) / CELL) + WIDTH * Math.round((z - Z) / CELL);
export const point = (i: number, y: number) => v(X + i % WIDTH * CELL, y, Z + Math.floor(i / WIDTH) * CELL);
type Block = { s: Solid; cos: number; sin: number };
export function ground(solids: Solid[], y: number, radius: number, height: number) {
  const blocks: Block[] = solids.filter(s => s.solid && s.y + s.hy > y + .08 && s.y - s.hy < y + height)
    .map(s => ({ s, cos: Math.cos(s.turn), sin: Math.sin(s.turn) }));
  const zMin = y === 0 ? -29.2 : .6, zMax = y === 0 ? -8.3 : 29.4;
  const free = (x: number, z: number) => {
    if (x < -19.5 || x > 19.5 || z < zMin || z > zMax) return false;
    for (const { s, cos, sin } of blocks) {
      const dx = x - s.x, dz = z - s.z;
      if (Math.abs(dx * cos - dz * sin) < s.hx + radius && Math.abs(dx * sin + dz * cos) < s.hz + radius) return false;
    }
    return true;
  };
  const open = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const p = point(i, y);
    open[i] = Number(free(p.x, p.z));
  }
  const queue = new Int32Array(SIZE);
  function field(target: V) {
    const targetCell = cell(target.x, target.z);
    let start = -1, best = Infinity;
    for (let i = 0; i < SIZE; i++) {
      if (!open[i]) continue;
      const x = i % WIDTH - targetCell % WIDTH, z = Math.floor(i / WIDTH) - Math.floor(targetCell / WIDTH);
      const d = x * x + z * z;
      if (d < best) { start = i; best = d; }
    }
    const next = new Int32Array(SIZE).fill(-1);
    next[start] = start;
    queue[0] = start;
    let tail = 1;
    const link = (at: number, i: number) => {
      if (open[i] && next[i] === -1) { next[i] = at; queue[tail++] = i; }
    };
    for (let head = 0; head < tail; head++) {
      const i = queue[head], x = i % WIDTH;
      if (x > 0) link(i, i - 1);
      if (x < WIDTH - 1) link(i, i + 1);
      link(i, i - WIDTH); link(i, i + WIDTH);
    }
    return { target, next };
  }
  return { open, free, field };
}
export type Ground = ReturnType<typeof ground>;
export type Destination = ReturnType<Ground["field"]>;
export function waypoint(route: Destination, p: V, out: V, map: Ground) {
  const dx = route.target.x - p.x, dz = route.target.z - p.z, length = Math.hypot(dx, dz);
  let clear = true;
  for (let d = .15; d < length; d += .15) {
    if (!map.free(p.x + dx * d / length, p.z + dz * d / length)) { clear = false; break; }
  }
  if (clear) { out.x = route.target.x; out.z = route.target.z; return; }
  const origin = cell(p.x, p.z);
  let nearest = -1, best = Infinity;
  for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const i = origin + j * WIDTH + k;
    if (!(route.next[i] >= 0)) continue;
    const x = X + i % WIDTH * CELL, z = Z + Math.floor(i / WIDTH) * CELL;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d >= best || !map.free((p.x + x) * .5, (p.z + z) * .5)) continue;
    best = d; nearest = i;
  }
  if (nearest < 0) { out.x = p.x; out.z = p.z; return; }
  const next = best < .03 ? route.next[nearest] : nearest;
  out.x = X + next % WIDTH * CELL;
  out.z = Z + Math.floor(next / WIDTH) * CELL;
}
