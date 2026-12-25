// Triangles with everything the town's ink material reads: flat colour, a channel of the tone map, coordinates in
// metres and how far the wind moves them. No drawing objects, so the town can be built and counted in a test.
import { Color } from "three";

export type P = [number, number, number];
export type Tone = "stone" | "plaster" | "wood" | "none";
/** Metres of surface that one tile of the tone map covers; the same as tools/assets/town/pack.mjs. */
export const TILE: Record<Tone, number> = { stone: 2.4, plaster: 3, wood: 1.3, none: 1 };
const PICK: Record<Tone, number[]> = { stone: [1, 0, 0, 0], plaster: [0, 1, 0, 0], wood: [0, 0, 1, 0], none: [0, 0, 0, 0] };

export type Random = () => number;
export function random(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const between = (r: Random, a: number, b: number) => a + (b - a) * r();
export const one = <T>(r: Random, list: readonly T[]) => list[Math.floor(r() * list.length) % list.length];

const colours = new Map<string, P>();
/** A colour as written on a palette, turned into the linear light the shader works in. */
export function rgb(hex: string): P {
  let c = colours.get(hex);
  if (!c) { const k = new Color(hex); colours.set(hex, (c = [k.r, k.g, k.b])); }
  return c;
}
export const shade = (c: P, k: number): P => [c[0] * k, c[1] * k, c[2] * k];

export const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: P): P => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export type Paint = { colour: P; tone?: Tone; sway?: number | number[]; uv?: number[] };

export class Shape {
  position: number[] = []; normal: number[] = []; uv: number[] = []; color: number[] = []; pick: number[] = []; sway: number[] = [];
  get triangles() { return this.position.length / 9; }
  /**
   * Where the facing of a wall or roof goes: drawn and shaded, but left out of the shadow map, because the
   * mortar and boards behind it throw the same shadow with a hundredth of the triangles.
   */
  flat?: Shape;

  vertex(p: P, n: P, u: number, v: number, colour: P, tone: Tone, sway = 0) {
    this.position.push(p[0], p[1], p[2]); this.normal.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.color.push(colour[0], colour[1], colour[2]); this.pick.push(...PICK[tone]); this.sway.push(sway);
  }
  /** One triangle, wound so that it faces `out`. Texture coordinates follow the face, in metres. */
  tri(a: P, b: P, c: P, paint: Paint, out?: P, normals?: P[]) {
    let n = cross(sub(b, a), sub(c, a));
    const flip = !!out && dot(n, out) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    n = unit(n);
    const tone = paint.tone ?? "stone", size = TILE[tone], x = Math.abs(n[0]), y = Math.abs(n[1]), z = Math.abs(n[2]), shift = paint.uv;
    const corners = flip ? [a, c, b] : [a, b, c], order = flip ? [0, 2, 1] : [0, 1, 2];
    for (let i = 0; i < 3; i++) {
      const p = corners[i], sway = paint.sway;
      const u = y > x && y > z ? p[0] : x > z ? p[2] : p[0], v = y > x && y > z ? p[2] : p[1];
      this.vertex(p, normals?.[order[i]] ?? n, u / size + (shift?.[0] ?? 0), v / size + (shift?.[1] ?? 0), paint.colour, tone, Array.isArray(sway) ? sway[order[i]] : sway ?? 0);
    }
  }
  quad(a: P, b: P, c: P, d: P, paint: Paint, out?: P) {
    const s = paint.sway;
    this.tri(a, b, c, Array.isArray(s) ? { ...paint, sway: [s[0], s[1], s[2]] } : paint, out);
    this.tri(a, c, d, Array.isArray(s) ? { ...paint, sway: [s[0], s[2], s[3]] } : paint, out);
  }
  /** A box with its own yaw; `at` is the middle of its underside. The underside is left open unless asked for. */
  box(at: P, w: number, h: number, d: number, yaw: number, paint: Paint, under = false) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (x: number, y: number, z: number): P => [at[0] + x * w / 2 * c + z * d / 2 * s, at[1] + y * h, at[2] - x * w / 2 * s + z * d / 2 * c];
    const right: P = [c, 0, -s], front: P = [s, 0, c], minus = (a: P): P => [-a[0], -a[1], -a[2]];
    this.quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1), paint, front);
    this.quad(p(-1, 0, -1), p(1, 0, -1), p(1, 1, -1), p(-1, 1, -1), paint, minus(front));
    this.quad(p(1, 0, -1), p(1, 0, 1), p(1, 1, 1), p(1, 1, -1), paint, right);
    this.quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1), paint, minus(right));
    this.quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), paint, [0, 1, 0]);
    if (under) this.quad(p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1), paint, [0, -1, 0]);
  }
  /** A tube along points, for trunks, branches, ropes and poles. */
  tube(points: P[], r0: number, r1: number, sides: number, paint: Paint) {
    const rings = points.map((p, i) => {
      const along = unit(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(0, i - 1)]));
      const side = unit(cross(along, Math.abs(along[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, along);
      const r = r0 + (r1 - r0) * i / (points.length - 1);
      return Array.from({ length: sides }, (_, k) => {
        const a = k / sides * Math.PI * 2, n = add(add([0, 0, 0], side, Math.cos(a)), up, Math.sin(a));
        return { p: add(p, n, r), n };
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][(k + 1) % sides], d = rings[i + 1][k];
      this.tri(a.p, b.p, c.p, paint, a.n, [a.n, b.n, c.n]); this.tri(a.p, c.p, d.p, paint, a.n, [a.n, c.n, d.n]);
    }
  }
}
