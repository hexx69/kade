// Picks where the player starts: on the pavement across the avenue from the diner, looking at it, with room to see the sign.
import { COLLIDER_WORDS, C, SHAPE } from "../shared/contract.ts";
import type { WorldChunk } from "../shared/contract.ts";
import { generateChunk } from "./gen/city.ts";
import { planBlock } from "./gen/layout.ts";
import { faceFrame } from "./gen/pal.ts";

/** True if a vertical capsule at (x, z) with this radius, spanning y0..y1, touches any collider of the chunk. */
export function touchesCollider(colliders: ArrayBuffer, x: number, z: number, radius: number, y0: number, y1: number): boolean {
  const f = new Float32Array(colliders), u = new Uint32Array(colliders);
  for (let o = 0; o + COLLIDER_WORDS <= f.length; o += COLLIDER_WORDS) {
    const cy = f[o + C.POS + 1], hy = f[o + C.HALF + 1];
    if (cy + hy < y0 || cy - hy > y1) continue;
    const dx = x - f[o + C.POS], dz = z - f[o + C.POS + 2];
    if (u[o + C.SHAPE] === SHAPE.CYLINDER) {
      const r = f[o + C.HALF] + radius;
      if (dx * dx + dz * dz < r * r) return true;
    } else {
      // Rotate the offset into the box's frame (yaw only: the quaternion is (0, sin, 0, cos)).
      const s = 2 * f[o + C.ROT + 1] * f[o + C.ROT + 3], c = 1 - 2 * f[o + C.ROT + 1] * f[o + C.ROT + 1];
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < f[o + C.HALF] + radius && Math.abs(lz) < f[o + C.HALF + 2] + radius) return true;
    }
  }
  return false;
}

/** x, y, z, yaw. Deterministic for a seed. */
export function computeSpawn(seed: number, chunkFor?: (cx: number, cz: number) => WorldChunk): [number, number, number, number] {
  const get = chunkFor ?? ((cx: number, cz: number) => generateChunk(seed, cx, cz).chunk);
  const plan = planBlock(seed, 0, 0);
  const diner = plan.diner ?? plan.plots[0];
  const { f, wd } = faceFrame(diner, diner.face);
  const front = [f.x(0, 0), f.z(0, 0)];
  // The pavement ring of the block across the street is the walkable line facing the diner.
  const across = planBlock(seed, 0, -1).ring;
  const near = [get(0, -1), get(0, 0), get(-1, -1), get(-1, 0)].map((c) => c.colliders);
  const lateral = [wd * 0.30, -wd * 0.30, wd * 0.15, -wd * 0.15, wd * 0.5, 0, wd, -wd];
  // Prefer the far curb. Alternate the lateral and longitudinal offsets before using the diner's own pavement.
  for (const pz of [across.z1 + 1.22, across.z1 + .85, across.z1, across.z1 - .35, plan.ring.z0]) {
    const ring = pz < plan.ring.z0 ? across : plan.ring;
    for (const lat of lateral) {
      const px = f.x(lat, 0);
      if (px < ring.x0 + 1 || px > ring.x1 - 1) continue;
      if (near.some((c) => touchesCollider(c, px, pz, .8, .12, 1.9))) continue;
      return [px, .05, pz, Math.atan2(px - front[0], pz - front[1])];
    }
  }
  throw new Error("The diner block has no clear pavement spawn.");
}
