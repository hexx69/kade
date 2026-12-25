import { set, v, type V } from "../physics.ts";
import type { Blade } from "./state.ts";

type Ray = (x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) => number;
const a = v(), b = v(), point = v();
const mix = (out: V, from: V, to: V, t: number) =>
  set(out, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t);
export function clearLine(ray: Ray, a: V, b: V) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, n = Math.hypot(x, y, z);
  return n < 1e-5 || ray(a.x, a.y, a.z, x / n, y / n, z / n, n) >= n - 1e-5;
}

/** Sample the ruled surface between two poses. Include both endpoints of every shaft. */
export function sweepBlade(
  previous: Blade, current: Blade, ray: Ray, out: V,
  visit: (point: V) => void,
) {
  const speed = Math.max(
    Math.hypot(previous.base.x - current.base.x, previous.base.y - current.base.y, previous.base.z - current.base.z),
    Math.hypot(previous.tip.x - current.tip.x, previous.tip.y - current.tip.y, previous.tip.z - current.tip.z));
  const steps = Math.max(1, Math.ceil(speed / .055));
  for (let t = 0; t <= steps; t++) {
    mix(a, previous.base, current.base, t / steps); mix(b, previous.tip, current.tip, t / steps);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, far = Math.hypot(dx, dy, dz);
    if (far < .001) continue;
    const wall = ray(a.x, a.y, a.z, dx / far, dy / far, dz / far, far), end = wall / far;
    for (let i = 0; i <= 12; i++) visit(mix(point, a, b, end * i / 12));
    if (wall < far - 1e-5) { mix(out, a, b, end); return true; }
  }
  return false;
}

export function inCapsule(p: V, feet: V, height: number, radius: number) {
  const y = Math.max(feet.y + radius, Math.min(feet.y + height - radius, p.y));
  return (p.x - feet.x) ** 2 + (p.y - y) ** 2 + (p.z - feet.z) ** 2 <= radius ** 2;
}
