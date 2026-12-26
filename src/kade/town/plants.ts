// Leaves and flowers as real little shapes, not textured cards: they cost no overdraw, throw their own shadows,
// and a few clumps repeated thousands of times make a bougainvillea, ivy, a cypress or grass in the joints.
import type { Place } from "./house.ts";
import { add, between, cross, one, rgb, shade, sub, unit, type P, type Random, Shape } from "./shape.ts";

const RED = ["#dd2f24", "#c8201f", "#e8433a", "#ab1a22", "#e2352c"].map(rgb);
const LEAF = ["#47592f", "#5a6f38", "#3b4b29", "#66793c"].map(rgb);
const IVY = ["#4a6236", "#5c7340", "#38492b"].map(rgb);
const CYPRESS = ["#38502f", "#2e442a", "#465b32"].map(rgb);
const DRY = ["#a8a25e", "#8c8d4c", "#bcae6e", "#77804a"].map(rgb);

const scatter = (r: Random, radius: number): P => {
  for (;;) {
    const p: P = [between(r, -1, 1), between(r, -1, 1), between(r, -1, 1)];
    if (Math.hypot(...p) <= 1) return [p[0] * radius, p[1] * radius, p[2] * radius];
  }
};
/** A leaf or petal from `base` to its tip, `wide` across, with a normal borrowed from the clump it is part of. */
function blade(s: Shape, base: P, tip: P, wide: number, normal: P, colour: P, sway: number) {
  const along: P = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
  const side = unit(cross(along, normal)), mid = add(base, along, .45);
  const a = add(mid, side, wide / 2), b = add(mid, side, -wide / 2);
  const paint = { colour, tone: "none" as const, sway };
  // One normal for the whole clump side keeps the light in masses instead of a sparkle of black and white.
  s.tri(base, a, tip, paint, undefined, [normal, normal, normal]);
  s.tri(base, tip, b, paint, undefined, [normal, normal, normal]);
}
/** A folded midrib and two shoulders let the papery edge catch the light at arm's length. */
function foldedBlade(s: Shape, base: P, tip: P, wide: number, normal: P, colour: P, sway: number, bract: boolean) {
  const along = sub(tip, base), side = unit(cross(along, normal));
  const ridge = add(add(base, along, .47), normal, wide * (bract ? .13 : .19));
  const bend = add(base, along, bract ? .33 : .26), shoulder = add(base, along, bract ? .69 : .63);
  for (let edge = -1; edge <= 1; edge += 2) {
    const inner = add(bend, side, edge * wide * (bract ? .46 : .34));
    const outer = add(shoulder, side, edge * wide * (bract ? .34 : .45));
    const tint = bract ? (edge === 1 ? .91 : 1.12) : (edge === 1 ? .79 : 1.08);
    const paint = { colour: shade(colour, tint), tone: "none" as const, sway };
    const normals = [normal, normal, normal];
    s.tri(base, inner, ridge, paint, normal, normals);
    s.tri(ridge, inner, outer, paint, normal, normals);
    s.tri(ridge, outer, tip, { ...paint, colour: shade(colour, tint * 1.06) }, normal, normals);
  }
}

function clump(r: Random, radius: number, leaves: number, flowers: number, greens: P[], sway: number) {
  const s = new Shape();
  const normalAt = (p: P) => unit([p[0], p[1] + radius * .7, p[2]]);
  for (let i = 0; i < leaves; i++) {
    const p = scatter(r, radius), d = scatter(r, .11);
    foldedBlade(s, p, add(p, [d[0], d[1] - .035, d[2]]), between(r, .06, .09), normalAt(p), one(r, greens), sway, false);
  }
  for (let i = 0; i < flowers; i++) {
    const p = scatter(r, radius * 1.05), n = normalAt(p), colour = one(r, RED);
    const side = unit(cross(n, [.31, .12, .94])), up = cross(n, side), turn = r() * 6.28, size = between(r, .05, .075);
    // Three papery bracts round a heart.
    for (let k = 0; k < 3; k++) {
      const a = turn + k * 2.09;
      const tip = add(add(add(p, side, Math.cos(a) * size * 1.42), up, Math.sin(a) * size * 1.42), n, .03);
      foldedBlade(s, p, tip, size * .88, n, colour, sway, true);
      const throat = add(add(p, side, Math.cos(a) * .009), up, Math.sin(a) * .009);
      const heart = add(throat, n, .018);
      s.tri(add(heart, side, -.006), add(heart, side, .006), add(heart, up, .010),
        { colour: rgb(k === 0 ? "#eee1ab" : "#d5be89"), tone: "none", sway }, n);
    }
  }
  return s;
}

/** The repeated shapes, made once from fixed seeds. */
export function plantParts(r: Random): Record<string, Shape> {
  const cypress = new Shape();
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, out = between(r, .035, .105), h = between(r, -.13, .06);
    const base: P = [Math.cos(a) * out, h, Math.sin(a) * out];
    const n = unit([Math.cos(a), .26, Math.sin(a)]);
    const rise: P = [n[0] * .12, between(r, .24, .39), n[2] * .12];
    const side = unit(cross(rise, n)), colour = one(r, CYPRESS);
    const tip = add(base, rise);
    blade(cypress, base, tip, .06, n, shade(colour, .76), .012);
    // Opposite pairs of small scale-leaf fans along the rising shoot.
    for (let pair = 0; pair < 4; pair++) for (const turn of [-1, 1]) {
      const t = .12 + pair * .155, root = add(base, rise, t), length = (1 - .59 * t) * between(r, .055, .095);
      const end = add(add(add(root, side, turn * length), rise, .22), n, .013);
      blade(cypress, root, end, length * .54, n, shade(colour, between(r, .89, 1.27)), .012);
    }
  }
  const tuft = new Shape();
  for (let i = 0; i < 8; i++) {
    const a = r() * 6.28, out = r() * .1, lean = between(r, .03, .16);
    const base: P = [Math.cos(a) * out, 0, Math.sin(a) * out];
    const tip: P = [base[0] + Math.cos(a) * lean, between(r, .11, .3), base[2] + Math.sin(a) * lean];
    blade(tuft, base, tip, between(r, .018, .03), unit([Math.cos(a) * .4, 1, Math.sin(a) * .4]), one(r, DRY), .018);
  }
  return {
    bloom: clump(r, .28, 10, 13, LEAF, .028), sprig: clump(r, .22, 13, 4, LEAF, .022),
    ivy: clump(r, .22, 13, 0, IVY, .016), cypress, tuft,
  };
}

/** A woody climber: stems along the points, leaves and flowers thick around them. */
export function climber(s: Shape, r: Random, places: Place[], spec: { path: P[]; spread: number; clumps: number; flowers?: number; stem?: number; hang?: number }) {
  const { path } = spec;
  if (spec.stem) {
    const wiggled: P[] = [];
    for (let i = 0; i + 1 < path.length; i++) for (let k = 0; k < 4; k++) {
      const t = k / 4;
      wiggled.push([0, 1, 2].map((a) => path[i][a] + (path[i + 1][a] - path[i][a]) * t + (k ? between(r, -.07, .07) : 0)) as P);
    }
    wiggled.push(path[path.length - 1]);
    const paint = { colour: rgb("#5c4633"), tone: "wood" as const };
    s.tube(wiggled, spec.stem, spec.stem * .35, 6, paint);
    s.tube(wiggled.map((p, i) => [p[0] + Math.sin(i) * .09, p[1], p[2] + Math.cos(i * 1.3) * .09] as P), spec.stem * .55, spec.stem * .2, 5, paint);
  }
  for (let i = 0; i < spec.clumps; i++) {
    // Thicker towards the far end, where the light is.
    const t = Math.pow((i + r()) / spec.clumps, .7) * (path.length - 1), k = Math.min(path.length - 2, Math.floor(t)), f = t - k;
    const p = [0, 1, 2].map((a) => path[k][a] + (path[k + 1][a] - path[k][a]) * f) as P;
    const o = scatter(r, spec.spread);
    o[1] -= r() < .3 ? r() * (spec.hang ?? .5) : 0;
    places.push({ part: r() < (spec.flowers ?? .75) ? "bloom" : "sprig", at: add(p, o), yaw: r() * 6.28, lean: between(r, -.5, .5), scale: between(r, .7, 1.2), vary: between(r, .85, 1.12) });
  }
}

/** Ivy over an edge: strands that start along `from`-`to` and hang down by up to `drop`. */
export function ivy(r: Random, places: Place[], from: P, to: P, drop: number, strands: number) {
  for (let i = 0; i < strands; i++) {
    const t = (i + r() * .8) / strands, top: P = [0, 1, 2].map((a) => from[a] + (to[a] - from[a]) * t) as P, length = between(r, .25, 1) * drop;
    for (let h = 0; h < length; h += .24) {
      const k = 1 - h / length * .55;
      places.push({ part: "ivy", at: [top[0] + between(r, -.08, .08) + Math.sin(h * 3 + i) * .08, top[1] - h - .15, top[2] + between(r, -.06, .06)], yaw: r() * 6.28, lean: between(r, -.3, .3), scale: k * between(r, .75, 1.1), vary: between(r, .85, 1.1) });
    }
  }
}

/** A cypress: a dark flame of small sprays on a short trunk, ragged at the edge. */
export function cypress(s: Shape, r: Random, places: Place[], at: P, height: number) {
  s.tube([at, [at[0], at[1] + height * .5, at[2]]], .16, .08, 7, { colour: rgb("#4a3a2c"), tone: "wood" });
  const radius = height * .085, count = Math.round(height * 15);
  for (let i = 0; i < count; i++) {
    const t = (i + r()) / count, y = .5 + t * (height - .9);
    const profile = Math.min(1, t * 4 + .35) * Math.pow(1 - t, .55);
    const a = i * 2.4 + r(), out = radius * profile * between(r, .52, 1.13);
    places.push({ part: "cypress", center: at, at: [at[0] + Math.cos(a) * out, at[1] + y, at[2] + Math.sin(a) * out], yaw: r() * 6.28, scale: between(r, .95, 1.35) * (t > .9 ? .65 : 1), vary: between(r, .8, 1.15) });
  }
}

/** Grass and thyme where two things meet: along a line, jittered. */
export function tufts(r: Random, places: Place[], from: P, to: P, count: number, side = .14) {
  for (let i = 0; i < count; i++) {
    const t = r(), p = [0, 1, 2].map((a) => from[a] + (to[a] - from[a]) * t) as P;
    places.push({ part: "tuft", at: [p[0] + between(r, -side, side), p[1] - .02, p[2] + between(r, -side, side)], yaw: r() * 6.28, scale: between(r, .5, 1.25), vary: between(r, .85, 1.12) });
  }
}
