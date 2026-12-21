import { CHUNK_SIZE } from "../shared/contract.ts";

export interface Want { cx: number; cz: number; d: number }

/** Chunks whose centre is within `radius` chunks of the focus point, nearest first. */
export function wantedChunks(fx: number, fz: number, radius: number): Want[] {
  const px = fx / CHUNK_SIZE - 0.5, pz = fz / CHUNK_SIZE - 0.5;
  const out: Want[] = [];
  const r = Math.ceil(radius);
  const bx = Math.round(px), bz = Math.round(pz);
  for (let cz = bz - r; cz <= bz + r; cz++) for (let cx = bx - r; cx <= bx + r; cx++) {
    const d = Math.hypot(cx - px, cz - pz);
    if (d <= radius) out.push({ cx, cz, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Distance from the focus point to a chunk's centre, in chunks. */
export function chunkDistance(fx: number, fz: number, cx: number, cz: number): number {
  return Math.hypot(cx + 0.5 - fx / CHUNK_SIZE, cz + 0.5 - fz / CHUNK_SIZE);
}
