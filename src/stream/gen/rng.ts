// Deterministic hashing. Every random choice in the generator comes from here and is keyed by integers, so two chunks
// that need the same fact (a road position, a plot edge) compute it independently and agree exactly.

function mix(h: number, v: number): number {
  h = Math.imul(h ^ v, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function hashN(a: number, b = 0, c = 0, d = 0, e = 0): number {
  let h = 0x811c9dc5;
  h = mix(h, a | 0);
  h = mix(h, b | 0);
  h = mix(h, c | 0);
  h = mix(h, d | 0);
  h = mix(h, e | 0);
  return h;
}

/** Uniform in [0, 1). */
export function hf(a: number, b = 0, c = 0, d = 0, e = 0): number {
  return hashN(a, b, c, d, e) / 4294967296;
}

/** Smooth value noise on an integer lattice, in [0, 1]. Used for slowly varying district character. */
export function valueNoise(seed: number, salt: number, x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hf(seed, salt, xi, zi), b = hf(seed, salt, xi + 1, zi);
  const c = hf(seed, salt, xi, zi + 1), d = hf(seed, salt, xi + 1, zi + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** Small sequential generator (mulberry32) for the many decisions inside one block or chunk. */
export class Rng {
  s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  /** Integer in [a, b). */
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}
