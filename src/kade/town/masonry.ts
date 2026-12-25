// Cut stone, paving, stairs, arches and tiled roofs. Every block has its own edges, size and colour, because a
// wall drawn on a flat box reads as a box. Sizes come from the collision pieces, so what is seen is what is walked.
import { add, between, cross, one, rgb, shade, unit, type P, type Random, Shape } from "./shape.ts";

/** Warm and cool stone, mixed block by block. */
export const STONE = ["#e0d0b6", "#d8c6a8", "#cdc2b0", "#e8dbc4", "#c3b094", "#d3ccc0", "#dccbae"].map(rgb);
export const PAVING = ["#ecdec6", "#e4d3b8", "#d9cdbc", "#f0e4d2", "#d2c3aa", "#e7dac4"].map(rgb);
export const TILES = ["#b4603c", "#a5523a", "#bf7448", "#96492f", "#c2825a", "#a96a4c"].map(rgb);
export const JOINT = rgb("#302a26");

/** A flat face: `o` is its lower left corner seen from outside, `u` runs along it, `n` points out. */
export type Face = { o: P; u: P; v: P; n: P };
export const face = (o: P, yaw: number): Face => ({ o, u: [Math.cos(yaw), 0, -Math.sin(yaw)], v: [0, 1, 0], n: [Math.sin(yaw), 0, Math.cos(yaw)] });
export const at = (f: Face, u: number, v: number, d = 0): P => add(add(add(f.o, f.u, u), f.v, v), f.n, d);
/** An opening, in face coordinates. */
export type Hole = { u0: number; u1: number; v0: number; v1: number };

/** One dressed block: a face a little proud of the wall, chamfered back to it, sometimes with a corner knocked off. */
export function block(s: Shape, r: Random, f: Face, u0: number, u1: number, v0: number, v1: number, depth: number, colour: P, recessed = false) {
  s = s.flat ?? s;
  const j = .012, bevel = Math.min(.035, (u1 - u0) / 4, (v1 - v0) / 4);
  const corner = (u: number, v: number) => [u + between(r, -j, j), v + between(r, -j, j)];
  const base = [corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1)];
  const inward = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const top = base.map((c, i) => [c[0] + inward[i][0] * bevel * between(r, .5, 1.6), c[1] + inward[i][1] * bevel * between(r, .5, 1.6)]);
  const d = base.map(() => depth * between(r, .55, 1.15));
  const paint = { colour, tone: "stone" as const, uv: [r(), r()] };
  const B = base.map((c) => at(f, c[0], c[1])), T = top.map((c, i) => at(f, c[0], c[1], d[i]));
  if (r() < .22 && u1 - u0 > .3) {
    // A broken corner: the face becomes five sided and the break catches its own light.
    const i = Math.floor(r() * 4), prev = (i + 3) % 4, next = (i + 1) % 4, k = between(r, .18, .45);
    const mix = (a: number[], b: number[], t: number) => at(f, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, depth * .8);
    const p = mix(top[i], top[prev], k * .6), q = mix(top[i], top[next], k * .6);
    s.tri(p, at(f, top[i][0], top[i][1], .002), q, { ...paint, colour: shade(colour, .86) }, f.n);
    const ring = [...T.slice(0, i), p, q, ...T.slice(i + 1)];
    for (let n = 1; n + 1 < ring.length; n++) s.tri(ring[0], ring[n], ring[n + 1], paint, f.n);
  } else s.quad(T[0], T[1], T[2], T[3], paint, f.n);
  const out: P[] = [[-f.v[0], -f.v[1], -f.v[2]], f.u, f.v, [-f.u[0], -f.u[1], -f.u[2]]];
  for (let i = 0; i < 4; i++) {
    // The recess on large dressed faces reads as ink. Only the exposed arrises catch light.
    if (recessed && (i === 0 || i === 3)) continue;
    const n = (i + 1) % 4;
    s.quad(B[i], B[n], T[n], T[i], paint, add(out[i], f.n, .5));
  }
}

/** Courses of blocks over a face, leaving the openings free. `back` draws the dark mortar behind them. */
export function ashlar(s: Shape, r: Random, f: Face, width: number, height: number, holes: Hole[] = [], options: { course?: number; back?: boolean; stain?: number; colours?: P[] } = {}) {
  const recessed = width * height > 13;
  const course = options.course ?? .36, gap = .014, colours = options.colours ?? STONE;
  const cuts = [...new Set([0, height, ...holes.flatMap((h) => [h.v0, h.v1]).filter((v) => v > 0 && v < height)])].sort((a, b) => a - b);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const span = cuts[c + 1] - cuts[c], rows = Math.max(1, Math.round(span / course));
    const weights = Array.from({ length: rows }, () => between(r, .75, 1.3)), total = weights.reduce((a, b) => a + b, 0);
    let v = cuts[c];
    for (let row = 0; row < rows; row++) {
      const v1 = v + span * weights[row] / total;
      let free: number[][] = [[0, width]];
      for (const h of holes) if (h.v0 < v1 - .01 && h.v1 > v + .01) free = free.flatMap(([a, b]) => [[a, Math.min(b, h.u0)], [Math.max(a, h.u1), b]].filter(([x, y]) => y - x > .04));
      for (const [a, b] of free) {
        if (options.back !== false) s.quad(at(f, a, v, -.012), at(f, b, v, -.012), at(f, b, v1, -.012), at(f, a, v1, -.012), { colour: JOINT, tone: "none" }, f.n);
        let u = a;
        while (u < b - .02) {
          let w = course * between(r, 1.1, 2.9);
          if (b - u - w < course * .9) w = b - u;
          let colour = shade(one(r, colours), between(r, .92, 1.06));
          if (r() < (options.stain ?? .07)) colour = shade(colour, .76);
          // Splashed and trodden at the foot of a wall.
          if (v < .2) colour = shade(colour, .84);
          block(s, r, f, u + gap / 2, u + w - gap / 2, v + gap / 2, v1 - gap / 2, .03, colour, recessed);
          u += w;
        }
      }
      v = v1;
    }
  }
}

/** A run of flat stones along the top of a wall, each a little different in length, height and seat. */
export function coping(s: Shape, r: Random, from: P, to: P, width: number, thick = .1) {
  const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
  let u = 0;
  while (u < length - .02) {
    let w = between(r, .55, 1.15);
    if (length - u - w < .4) w = length - u;
    const k = (u + w / 2) / length;
    const colour = shade(one(r, PAVING), between(r, .93, 1.05));
    slab(s, r, [from[0] + dx * k, from[1], from[2] + dz * k], width * between(r, .97, 1.05), thick * between(r, .85, 1.2), w - .018, yaw + between(r, -.015, .015), colour);
    u += w;
  }
}
/** A stone lying flat, with broken edges. `at` is the middle of its underside. */
export function slab(s: Shape, r: Random, at_: P, w: number, h: number, d: number, yaw: number, colour: P, sides = true) {
  const c = Math.cos(yaw), sn = Math.sin(yaw), j = .016, bevel = .03;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [x * w / 2 + between(r, -j, j), z * d / 2 + between(r, -j, j), x, z, between(r, -.006, .006)]);
  const p = (x: number, y: number, z: number): P => [at_[0] + x * c + z * sn, at_[1] + y, at_[2] - x * sn + z * c];
  const paint = { colour, tone: "stone" as const, uv: [r(), r()] };
  const top = corners.map(([x, z, sx, sz, y]) => p(x - sx * bevel, h + y, z - sz * bevel));
  const rim = corners.map(([x, z, , , y]) => p(x, h - bevel + y, z));
  const foot = corners.map(([x, z]) => p(x, 0, z));
  s.quad(top[0], top[1], top[2], top[3], paint, [0, 1, 0]);
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4, mx = corners[i][2] + corners[n][2], mz = corners[i][3] + corners[n][3], out: P = [mx * c + mz * sn, .7, -mx * sn + mz * c];
    s.quad(rim[i], rim[n], top[n], top[i], paint, out);
    if (sides) s.quad(foot[i], foot[n], rim[n], rim[i], paint, [out[0], 0, out[2]]);
  }
}

/** A free standing wall or block: dressed stone all round, with a capping course. `at` is the middle of its foot. */
export function wall(s: Shape, r: Random, p: P, w: number, h: number, d: number, yaw: number, options: { cap?: boolean; course?: number } = {}) {
  const c = Math.cos(yaw), sn = Math.sin(yaw), cap = options.cap === false ? 0 : .11;
  const corner = (x: number, z: number): P => [p[0] + x * w / 2 * c + z * d / 2 * sn, p[1], p[2] - x * w / 2 * sn + z * d / 2 * c];
  // Faces set back by the depth of their blocks, so nothing stands outside what is walked into.
  const sides: [P, number, number][] = [[corner(-1, 1), yaw, w], [corner(1, -1), yaw + Math.PI, w], [corner(1, 1), yaw + Math.PI / 2, d], [corner(-1, -1), yaw - Math.PI / 2, d]];
  for (const [o, turn, width] of sides) {
    const f = face(o, turn);
    f.o = add(f.o, f.n, -.025);
    ashlar(s, r, f, width, h - cap, [], { course: options.course });
  }
  if (!cap) return;
  const long = w >= d, half = (long ? w : d) / 2 + .03, wide = (long ? d : w) + .09;
  const run: P = long ? [c, 0, -sn] : [sn, 0, c];
  const foot: P = [p[0], p[1] + h - cap, p[2]];
  if (wide > 1.3) paving(s, r, p[0] - w / 2, p[0] + w / 2, p[2] - d / 2, p[2] + d / 2, p[1] + h, .9);
  else coping(s, r, add(foot, run, -half), add(foot, run, half), wide, cap);
}

/** Slabs in uneven rows over a rectangle, with dark joints between them. */
export function paving(s: Shape, r: Random, x0: number, x1: number, z0: number, z1: number, y: number, size = 1.15, tile = (_x: number, _z: number) => s) {
  s.quad([x0, y - .035, z0], [x1, y - .035, z0], [x1, y - .035, z1], [x0, y - .035, z1], { colour: JOINT, tone: "none" }, [0, 1, 0]);
  let z = z0;
  while (z < z1 - .02) {
    let d = size * between(r, .65, 1.2);
    if (z1 - z - d < size * .5) d = z1 - z;
    let x = x0;
    while (x < x1 - .02) {
      let w = size * between(r, .7, 1.75);
      if (x1 - x - w < size * .6) w = x1 - x;
      let colour = shade(one(r, PAVING), between(r, .93, 1.05));
      const lane = Math.abs(x + w / 2 - 1.7 * Math.sin(z * .15)) < 1.55;
      if (r() < .07) colour = shade(colour, .8);
      else if (lane) colour = shade(colour, 1.06);
      const gap = between(r, .014, .04);
      const target = tile(x + w / 2, z + d / 2);
      // A few are cracked in two and settled differently.
      if (r() < .17 && w > size) {
        const k = between(r, .35, .65);
        slab(target, r, [x + w * k / 2, y - .075 + between(r, -.008, .008), z + d / 2], w * k - gap, .072, d - gap, between(r, -.02, .02), colour, false);
        slab(target, r, [x + w * (1 + k) / 2, y - .08, z + d / 2], w * (1 - k) - gap * .6, .072, d - gap, between(r, -.03, .03), shade(colour, .92), false);
      } else slab(target, r, [x + w / 2, y - .072 + between(r, -.01, .006), z + d / 2], w - gap, .072, d - gap, between(r, -.021, .021), colour, false);
      x += w;
    }
    z += d;
  }
}

/** A flight that climbs towards its own +z from `p`, the middle of its foot, matching the collision steps. */
export function stairs(s: Shape, r: Random, p: P, width: number, height: number, length: number, count: number) {
  const run = length / count, rise = height / count;
  for (let i = 0; i < count; i++) {
    const y = p[1] + rise * (i + 1), z = p[2] + run * i;
    let x = p[0] - width / 2;
    const end = p[0] + width / 2;
    while (x < end - .02) {
      let w = between(r, .8, 2.1);
      if (end - x - w < .7) w = end - x;
      // Worn pale down the middle, where everyone has trodden.
      const worn = 1.06 - .12 * Math.min(1, Math.abs(x + w / 2 - p[0]) / (width / 2));
      const colour = shade(one(r, PAVING), between(r, .93, 1.03) * worn);
      slab(s, r, [x + w / 2, y - .062, z + run / 2 - .012], w - .016, .062, run + .035, 0, colour);
      x += w;
    }
    // The riser stands back under the nosing and stays darker.
    s.quad([p[0] - width / 2, y - rise, z + .02], [p[0] + width / 2, y - rise, z + .02], [p[0] + width / 2, y - .05, z + .02], [p[0] - width / 2, y - .05, z + .02], { colour: shade(STONE[4], .82), tone: "stone" }, [0, 0, -1]);
  }
}

/** A round column of two drums on a square foot, under a stepped capital. */
export function column(s: Shape, r: Random, p: P, height: number, radius = .23) {
  const paint = (k = 1) => ({ colour: shade(one(r, STONE), k), tone: "stone" as const, uv: [r(), r()] });
  s.box(p, radius * 2.7, .16, radius * 2.7, 0, paint(.9));
  s.box([p[0], p[1] + .16, p[2]], radius * 2.35, .1, radius * 2.35, 0, paint());
  const low = .26, high = height - .3, sides = 14;
  const drum = (y0: number, y1: number, r0: number, r1: number) => {
    const colour = paint(between(r, .96, 1.05));
    for (let k = 0; k < sides; k++) {
      const a = k / sides * Math.PI * 2, b = (k + 1) / sides * Math.PI * 2;
      const q = (t: number, y: number, rad: number): P => [p[0] + Math.cos(t) * rad, p[1] + y, p[2] + Math.sin(t) * rad];
      const n = (t: number): P => [Math.cos(t), 0, Math.sin(t)];
      s.tri(q(a, y0, r0), q(b, y0, r0), q(b, y1, r1), colour, n((a + b) / 2), [n(a), n(b), n(b)]);
      s.tri(q(a, y0, r0), q(b, y1, r1), q(a, y1, r1), colour, n((a + b) / 2), [n(a), n(b), n(a)]);
    }
  };
  const mid = low + (high - low) * between(r, .45, .6);
  drum(low, mid - .012, radius * 1.04, radius);
  drum(mid - .012, mid + .012, radius * .9, radius * .9);
  drum(mid + .012, high, radius, radius * .9);
  s.box([p[0], p[1] + high, p[2]], radius * 2.3, .1, radius * 2.3, 0, paint(), true);
  s.box([p[0], p[1] + high + .1, p[2]], radius * 2.75, .2, radius * 2.75, 0, paint(1.04), true);
}

/**
 * A wall pierced by one arch: `f` starts at the springing, `span` is between the columns, the wall rises to
 * `top` above the springing and is `thick` metres deep behind the face.
 */
export function arch(s: Shape, r: Random, f: Face, span: number, rise: number, top: number, thick: number) {
  const radius = span / 2, centre = span / 2, stones = 9, ring = .28;
  const point = (a: number, rad: number, d: number): P => at(f, centre - Math.cos(a) * rad, Math.sin(a) * rad * (rise / radius), d);
  for (let i = 0; i < stones; i++) {
    const a = i / stones * Math.PI + .006, b = (i + 1) / stones * Math.PI - .006;
    const colour = shade(one(r, STONE), i === 4 ? 1.08 : between(r, .9, 1.04)), proud = i === 4 ? .07 : between(r, .025, .045);
    const paint = { colour, tone: "stone" as const, uv: [r(), r()] };
    for (const [d, out] of [[proud, f.n], [-thick - proud, [-f.n[0], -f.n[1], -f.n[2]] as P]] as [number, P][]) {
      s.quad(point(a, radius, d), point(b, radius, d), point(b, radius + ring, d), point(a, radius + ring, d), paint, out);
      s.quad(point(a, radius + ring, d), point(b, radius + ring, d), point(b, radius + ring, -thick / 2), point(a, radius + ring, -thick / 2), paint, point((a + b) / 2, 1, 0).map((v, k) => v - point(0, 0, 0)[k]) as P);
    }
    // The underside of the arch, seen from below.
    const m = (a + b) / 2, inward = unit(add(add([0, 0, 0], f.u, Math.cos(m)), f.v, -Math.sin(m)));
    s.quad(point(a, radius, proud), point(b, radius, proud), point(b, radius, -thick - proud), point(a, radius, -thick - proud), { ...paint, colour: shade(colour, .9) }, inward);
  }
  // The stone above the ring, on both faces: courses cut to the curve.
  const outer = radius + ring, course = .34, rows = Math.max(1, Math.round(top / course)), h = top / rows;
  const back: Face = { o: at(f, span, 0, -thick), u: [-f.u[0], -f.u[1], -f.u[2]], v: f.v, n: [-f.n[0], -f.n[1], -f.n[2]] };
  for (const side of [f, back]) for (let row = 0; row < rows; row++) {
    const v = row * h, y = (v + h * .5) / (rise / radius), chord = y < outer ? Math.sqrt(outer * outer - y * y) : 0;
    const parts = chord ? [[-.22, centre - chord], [centre + chord, span + .22]] : [[-.22, span + .22]];
    for (const [a, b] of parts) {
      let u = a;
      while (u < b - .02) {
        let w = between(r, .35, .8);
        if (b - u - w < .25) w = b - u;
        block(s, r, side, u + .007, u + w - .007, v + .007, v + h - .007, .022, shade(one(r, STONE), between(r, .92, 1.05)));
        u += w;
      }
      s.quad(at(side, a, v, -.01), at(side, b, v, -.01), at(side, b, v + h, -.01), at(side, a, v + h, -.01), { colour: JOINT, tone: "none" }, side.n);
    }
  }
}

/** One slope of clay tiles from the eave (`a` to `b`) up to the ridge. */
export function slope(s: Shape, r: Random, a: P, b: P, ridge: P) {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  const up: P = [ridge[0] - a[0], ridge[1] - a[1], ridge[2] - a[2]], length = Math.hypot(...up), v = unit(up);
  let n = unit(cross(u, v));
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  const p = (x: number, y: number, z: number): P => add(add(add(a, u, x), v, y), n, z);
  s.quad(p(0, 0, -.03), p(width, 0, -.03), p(width, length, -.03), p(0, length, -.03), { colour: shade(TILES[3], .35), tone: "none" }, n);
  s.quad(p(0, 0, -.09), p(width, 0, -.09), p(width, length, -.09), p(0, length, -.09), { colour: rgb("#6d5038"), tone: "wood" }, [-n[0], -n[1], -n[2]]);
  const across = Math.max(1, Math.round(width / .27)), w = width / across, rows = Math.max(1, Math.round(length / .34)), step = length / rows;
  for (let row = 0; row < rows; row++) for (let i = 0; i < across; i++) {
    const x = i * w + between(r, -.014, .014), y = row * step + between(r, -.02, .02), lift = between(r, .03, .055);
    // Now and then a tile is missing or has slid.
    if (r() < .012) continue;
    let colour = shade(one(r, TILES), between(r, .88, 1.12));
    if (r() < .06) colour = shade(colour, .65);
    const paint = { colour, tone: "plaster" as const, uv: [r(), r()] };
    const face = s.flat ?? s;
    const lip = p(x + w * .5, y - .03, .075 + lift);
    const left = p(x + .02 * w, y + step, 0), right = p(x + .98 * w, y + step, 0);
    face.tri(p(x + .02 * w, y - .03, lift), lip, left, paint, n);
    face.tri(lip, p(x + .98 * w, y - .03, lift), right, paint, n);
    face.tri(left, lip, right, paint, n);
    const front: P = [-v[0], -v[1], -v[2]], dark = { colour: shade(colour, .6), tone: "none" as const };
    (s.flat ?? s).tri(p(x + .02 * w, y - .03, 0), p(x + .98 * w, y - .03, 0), p(x + .5 * w, y - .03, .075 + lift), dark, front);
  }
}
/** Half round tiles along a ridge. */
export function ridge(s: Shape, r: Random, a: P, b: P) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), count = Math.max(1, Math.round(length / .42));
  for (let i = 0; i < count; i++) {
    const p = (k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + .06, a[2] + (b[2] - a[2]) * k];
    s.tube([p(i / count), p((i + .94) / count)], .11, .09, 7, { colour: shade(one(r, TILES), between(r, .9, 1.15)), tone: "plaster" });
  }
}
