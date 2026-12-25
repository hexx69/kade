// The picture of the terrace. Collision is terrace.json alone; each of its pieces says with `look` how it is
// drawn, and town.json adds what only has to be seen. Pure data in, triangles and places out, so it runs in a test.
import type { Area, Piece } from "../area.ts";
import { house, type House, type Place } from "./house.ts";
import { arch, ashlar, column, coping, face, paving, ridge, slope, stairs, STONE, PAVING, wall } from "./masonry.ts";
import { climber, cypress, ivy, plantParts, tufts } from "./plants.ts";
import { add, between, cross, one, random, rgb, shade, unit, type P, type Random, Shape } from "./shape.ts";

/** solid casts shadows; face is drawn only (paving, the dressed front of walls); cloth moves; far is the other shore. */
export type Kind = "face" | "solid" | "cloth" | "far";
export type Town = {
  /** Merged still geometry: one mesh per kind and 20 m tile. */
  chunks: Map<string, { kind: Kind; shape: Shape }>;
  /** Kit parts and plant clumps to stand somewhere. */
  places: Place[];
  /** The plant clumps made here; every other part name is in town.glb. */
  parts: Record<string, Shape>;
};
export type Decor = {
  houses: House[];
  arcade: { x: number; y: number; z: number[]; height: number; wall: number };
  props: Place[];
  climbers: { path: P[]; spread: number; clumps: number; flowers?: number; stem?: number; hang?: number }[];
  ivy: { from: P; to: P; drop: number; strands: number }[];
  cypresses: [number, number, number, number][];
  tufts: { from: P; to: P; count: number; side?: number }[];
  petals: { at: P; radius: number; count: number }[];
  awnings: { at: P; size: [number, number]; drop: number; colour: string; posts?: boolean }[];
  boats: { at: P; yaw: number; length: number; sail?: boolean }[];
  breakwater: { from: P; to: P }[];
  bases: { at: P; size: P }[];
};

const WOOD = ["#8a6445", "#7a5538", "#96704d", "#6c4a30"].map(rgb);

export function buildTown(area: Area, decor: Decor): Town {
  const chunks: Town["chunks"] = new Map(), places: Place[] = [];
  const shape = (kind: Kind, x: number, z: number) => {
    const key = kind === "far" ? kind : `${kind},${Math.floor((x + 20) / 20)},${Math.floor(z / 30)}`;
    let c = chunks.get(key);
    if (!c) {
      chunks.set(key, (c = { kind, shape: new Shape() }));
      if (kind === "solid") c.shape.flat = shape("face", x, z);
    }
    return c.shape;
  };
  const r = random(41), parts = plantParts(random(7));

  area.pieces.forEach((piece, i) => draw(piece, random(1000 + i), shape, places));

  // Houses.
  decor.houses.forEach((h, i) => house(shape("solid", h.at[0], h.at[2]), random(300 + i), h, places));
  // What they stand on where the ground of the level ends.
  for (const b of decor.bases) {
    const s = shape("solid", b.at[0], b.at[2]);
    wall(s, r, b.at, b.size[0], b.size[1], b.size[2], 0, { course: .55 });
  }

  // The arcade: columns, arches, and a lean-to roof back to the house behind it.
  {
    const { x, y, z, height, wall: back } = decor.arcade, s = shape("solid", x, z[0]), ra = random(77);
    for (const at of z) column(s, ra, [x, y, at], height);
    let crown = 0;
    for (let i = 0; i + 1 < z.length; i++) {
      const span = z[i + 1] - z[i] - .46, f = face([x - .17, y + height, z[i] + .23], -Math.PI / 2);
      const top = span / 2 + .28 + .28;
      arch(s, ra, f, span, span / 2, top, .34);
      crown = Math.max(crown, y + height + top);
    }
    const a: P = [x - .5, crown + .03, z[0] - .35], b: P = [x - .5, crown + .03, z[z.length - 1] + .35];
    slope(s, ra, a, b, [back, crown + .95, z[0] - .35]);
    coping(s, ra, [x, crown - .1, z[0] - .3], [x, crown - .1, z[z.length - 1] + .3], .46, .12);
    for (let at = z[0] - .1; at < z[z.length - 1] + .2; at += .7) s.box([(x + back) / 2, crown - .15, at], back - x + .4, .13, .12, 0, { colour: WOOD[1], tone: "wood" }, true);
    paving(shape("face", x, z[0]), ra, x - .3, back, z[0] - .35, z[z.length - 1] + .35, y + .012, .8);
  }

  for (const c of decor.climbers) climber(shape("solid", c.path[0][0], c.path[0][2]), r, places, c);
  for (const v of decor.ivy) ivy(r, places, v.from, v.to, v.drop, v.strands);
  for (const [x, y, z, h] of decor.cypresses) cypress(shape("solid", x, z), r, places, [x, y, z], h);
  for (const t of decor.tufts) tufts(r, places, t.from, t.to, t.count, t.side);
  places.push(...decor.props);

  // Fallen petals, thickest near the middle of each drift.
  for (const d of decor.petals) for (let i = 0; i < d.count; i++) {
    const a = r() * 6.28, out = d.radius * r() * r() * 1.6, p: P = [d.at[0] + Math.cos(a) * out, d.at[1] + .014 + r() * .008, d.at[2] + Math.sin(a) * out];
    const s = shape("face", p[0], p[2]), yaw = r() * 6.28, size = between(r, .035, .065);
    const q = (k: number, wide: number, up = 0): P => [p[0] + Math.cos(yaw) * k - Math.sin(yaw) * wide, p[1] + up, p[2] + Math.sin(yaw) * k + Math.cos(yaw) * wide];
    s.quad(q(-size, 0), q(0, -size * .6), q(size, 0, .012), q(0, size * .6), { colour: one(r, ["#d8332a", "#c02622", "#e4564a"].map(rgb)), tone: "none" }, [0, 1, 0]);
  }

  for (const a of decor.awnings) awning(shape, r, a);
  for (const b of decor.boats) boat(shape("solid", b.at[0], b.at[2]), shape("cloth", b.at[0], b.at[2]), r, b);
  for (const w of decor.breakwater) {
    const s = shape("solid", w.from[0], w.from[2]), dx = w.to[0] - w.from[0], dz = w.to[2] - w.from[2];
    wall(s, r, [w.from[0] + dx / 2, -2, w.from[2] + dz / 2], 1.7, 2.45, Math.hypot(dx, dz), Math.atan2(dx, dz), { course: .5 });
  }
  farShore(shape("far", 0, -200), random(5));
  return { chunks, places, parts };
}

type Shapes = (kind: Kind, x: number, z: number) => Shape;

function draw(p: Piece, r: Random, shape: Shapes, places: Place[]) {
  const [x, y, z] = p.at, [w, h, d] = p.size, turn = p.turn ?? 0, s = shape("solid", x, z), ground = shape("face", x, z);
  switch (p.look) {
    case "ground": case "quay": {
      const top = y + h;
      // Paved in pieces, so that what is behind the camera is not drawn, and round the stairs.
      for (let ax = x - w / 2; ax < x + w / 2 - .1; ax += 20) for (let az = z - d / 2; az < z + d / 2 - .1; az += 15) {
        paving(shape("face", ax + 10, az + 7), r, ax, Math.min(ax + 20, x + w / 2), az, Math.min(az + 15, z + d / 2), top, top > 1 && az >= 15 ? 1.25 : 1.05);
      }
      if (p.look === "quay") {
        // The quay wall down into the water.
        const f = face([x + w / 2, -1.9, z - d / 2], Math.PI);
        ashlar(shape("solid", x, z - d / 2), r, f, w, 1.9 + top - .04, [], { course: .5, stain: .2 });
        ashlar(shape("solid", x - w / 2, z), r, face([x - w / 2, -1.9, z - d / 2], -Math.PI / 2), d, 1.9 + top - .04, [], { course: .6 });
        ashlar(shape("solid", x + w / 2, z), r, face([x + w / 2, -1.9, z + d / 2], Math.PI / 2), d, 1.9 + top - .04, [], { course: .6 });
        break;
      }
      // The retaining wall towards the harbour, with a blind arch either side of the stairs.
      const front = z - d / 2;
      for (const side of [-1, 1]) {
        const s2 = shape("solid", side * 10, front), x0 = side < 0 ? x - w / 2 : 3.5, x1 = side < 0 ? -3.5 : x + w / 2;
        const holes = [side * 9, side * 15.5].map((centre) => ({ u0: x1 - centre - 1.1, u1: x1 - centre + 1.1, v0: 0, v1: 2.7 }));
        const f = face([x1, y, front], Math.PI);
        ashlar(s2, r, f, x1 - x0, h - .03, holes, { course: .42 });
        for (const hole of holes) {
          const inner = { ...f, o: add(add([x1 - hole.u0, y, front], [0, 1.6, 0]), f.n, .02) };
          arch(s2, r, inner, 2.2, 1.1, 1.15, .25);
          const depth = front + .55, a = x1 - hole.u0, b = x1 - hole.u1;
          s2.quad([a, y, depth], [b, y, depth], [b, y + 2.75, depth], [a, y + 2.75, depth], { colour: rgb("#1b1a1c"), tone: "none" }, [0, 0, -1]);
          for (const [edge, out] of [[a, -1], [b, 1]]) s2.quad([edge, y, front], [edge, y, depth], [edge, y + 1.7, depth], [edge, y + 1.7, front], { colour: STONE[4], tone: "stone" }, [out, 0, 0]);
          places.push({ part: "Door_8_Flat", at: [(a + b) / 2, y, depth - .08], yaw: Math.PI, fit: [1.3, 2.1], tint: "#4f6a4a" });
        }
      }
      // Behind the stairs and on the two ends.
      ashlar(s, r, face([3.5, y, front], Math.PI), 7, h - .03, [], { course: .42 });
      ashlar(shape("solid", x - w / 2, z), r, face([x - w / 2, y - 1.9, z - d / 2], -Math.PI / 2), d, h + 1.87, [], { course: .65 });
      ashlar(shape("solid", x + w / 2, z), r, face([x + w / 2, y - 1.9, z + d / 2], Math.PI / 2), d, h + 1.87, [], { course: .65 });
      break;
    }
    case "stairs": stairs(s, r, p.at, w, h, d, Math.round(h / .16)); break;
    case "none": break;
    case "lintel": case "wall": default: {
      // Long thin runs are cut into bays so that the coping and courses vary.
      wall(s, r, p.at, w, h, d, turn, { course: Math.min(.36, h / 3), cap: h > .5 });
      break;
    }
    case "kerb": {
      const long = w >= d;
      coping(s, r, long ? [x - w / 2, y, z] : [x, y, z - d / 2], long ? [x + w / 2, y, z] : [x, y, z + d / 2], long ? d : w, h);
      // Mooring stones along the edge.
      for (let bx = x - w / 2 + 2.5; long && bx < x + w / 2 - 1; bx += 5.5) {
        const lean = between(r, -.03, .03);
        s.tube([[bx, y + h - .02, z], [bx + lean, y + h + .42, z]], .15, .12, 8, { colour: one(r, STONE), tone: "stone" });
        s.tube([[bx + lean, y + h + .42, z], [bx + lean, y + h + .52, z]], .18, .1, 8, { colour: one(r, STONE), tone: "stone" });
      }
      break;
    }
    case "ruin": {
      // Full height at the ends, broken along the top, with a niche.
      wall(s, r, [x, y, z], w, h - .55, d, turn, { cap: false, course: .38 });
      let u = -w / 2;
      while (u < w / 2 - .1) {
        const wide = Math.min(between(r, .5, 1.1), w / 2 - u), tall = between(r, .25, .55) * (Math.abs(u + wide / 2) > w * .32 ? 1 : .8);
        wall(s, r, [x + u + wide / 2, y + h - .55, z], wide - .02, tall, d * .92, 0, { cap: false, course: .28 });
        u += wide;
      }
      break;
    }
    case "platform": {
      wall(s, r, p.at, w, h - .08, d, turn, { cap: false });
      paving(ground, r, x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h, .8);
      break;
    }
    case "ramp": {
      const rows = Math.round(d / .5);
      for (let i = 0; i < rows; i++) {
        const k0 = i / rows, k1 = (i + 1) / rows, z0 = z + d * k0, z1 = z + d * k1;
        let u = x - w / 2;
        while (u < x + w / 2 - .05) {
          let wide = between(r, .6, 1.4);
          if (x + w / 2 - u - wide < .5) wide = x + w / 2 - u;
          const c = shade(one(r, PAVING), between(r, .93, 1.04)), a = u + .012, b = u + wide - .012;
          ground.quad([a, y + h * k0 + .004, z0 + .014], [b, y + h * k0 + .004, z0 + .014], [b, y + h * k1 + .004, z1 - .014], [a, y + h * k1 + .004, z1 - .014], { colour: c, tone: "stone", uv: [r(), r()] }, [0, 1, 0]);
          u += wide;
        }
      }
      ground.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h - .008, z + d], [x - w / 2, y + h - .008, z + d], { colour: rgb("#4c4136"), tone: "none" }, [0, 1, 0]);
      for (const [edge, out] of [[x - w / 2, -1], [x + w / 2, 1]]) {
        s.tri([edge, y, z], [edge, y, z + d], [edge, y + h, z + d], { colour: STONE[1], tone: "stone" }, [out, 0, 0]);
      }
      break;
    }
    case "canopy": {
      // A tiled roof on timber posts, over the shady end of the terrace.
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
      for (let bz = z0; bz <= z1 + .01; bz += d / 6) s.box([x, y, bz], w, .14, .14, 0, { colour: one(r, WOOD), tone: "wood" }, true);
      for (const bx of [x0 + .1, x1 - .1]) s.box([bx, y + .12, z], .18, .18, d, 0, { colour: one(r, WOOD), tone: "wood" }, true);
      slope(s, r, [x0 - .3, y + .3, z1 + .2], [x0 - .3, y + .3, z0 - .2], [x1 + .1, y + 1.15, z1 + .2]);
      ridge(s, r, [x1 + .1, y + 1.1, z1 + .2], [x1 + .1, y + 1.1, z0 - .2]);
      break;
    }
    case "post": {
      s.box([x, y, z], w * 1.5, .18, d * 1.5, 0, { colour: STONE[2], tone: "stone" });
      s.tube([[x, y + .15, z], [x + .02, y + h * .5, z - .015], [x, y + h, z]], w * .46, w * .38, 8, { colour: one(r, WOOD), tone: "wood" });
      break;
    }
    case "deck": {
      // Timber staging on stone feet, for the jump across.
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) wall(s, r, [x + sx * (w / 2 - .25), y, z + sz * (d / 2 - .25)], .46, h - .24, .46, 0, { cap: false, course: .28 });
      for (let bx = x - w / 2; bx < x + w / 2 - .05; bx += .4) {
        const colour = shade(one(r, WOOD), between(r, .9, 1.15));
        s.box([bx + .2, y + h - .09 + between(r, -.012, 0), z + between(r, -.02, .02)], .375, .09, d - between(r, 0, .06), 0, { colour, tone: "wood", uv: [r(), r()] }, true);
      }
      for (const bz of [-d / 2 + .12, d / 2 - .12]) s.box([x, y + h - .26, z + bz], w, .17, .16, 0, { colour: WOOD[3], tone: "wood" }, true);
      break;
    }
    case "crate": places.push({ part: "Crate_Wooden", at: p.at, yaw: between(r, -.12, .12), scale: [w / .85, h / .93, d / .9], vary: between(r, .9, 1.1) }); break;
  }
}

/** A sagging cloth on poles, striped, that lifts in the wind. */
function awning(shape: Shapes, r: Random, a: Decor["awnings"][number]) {
  const [x, y, z] = a.at, [w, d] = a.size, cloth = shape("cloth", x, z), s = shape("solid", x, z);
  const colour = rgb(a.colour), pale = rgb("#e8dcc2"), nx = 12, nz = 8;
  const p = (i: number, k: number): P => {
    const u = i / nx, v = k / nz, sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * .22;
    return [x - w / 2 + w * u, y - a.drop * v - sag - (k === nz ? (i % 2) * .09 : 0), z - d / 2 + d * v];
  };
  const loose = (i: number, k: number) => Math.sin(i / nx * Math.PI) * Math.sin(k / nz * Math.PI) * .05 + (k === nz ? .035 : 0);
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    cloth.quad(p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1), { colour: Math.floor(i / 2) % 2 ? pale : colour, tone: "plaster", sway: [loose(i, k), loose(i + 1, k), loose(i + 1, k + 1), loose(i, k + 1)] }, [0, 1, 0]);
  }
  // The loose hem makes the canopy read from underneath, even across the square.
  for (let i = 0; i < nx; i++) {
    const a0 = p(i, nz), a1 = p(i + 1, nz);
    const lip = (v: P, n: number): P => [v[0], v[1] - .22 + .055 * (n % 2), v[2] + .045];
    cloth.quad(a0, a1, lip(a1, i + 1), lip(a0, i), { colour: Math.floor(i / 2) % 2 ? pale : colour, tone: "plaster", sway: [.035, .035, .09, .09] }, [0, 0, 1]);
  }
  if (a.posts === false) return;
  for (const side of [0, nz]) {
    s.tube([p(0, side), p(nx, side)], .06, .05, 6, { colour: WOOD[3], tone: "wood" });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = x + sx * w / 2, pz = z + sz * d / 2, top = y - (sz > 0 ? a.drop : 0), foot = y - 2.6;
    s.tube([[px + between(r, -.04, .04), foot, pz], [px, top + .12, pz]], .073, .055, 6, { colour: WOOD[3], tone: "wood" });
    s.tube([[px, top - .55, pz], [px - sx * .51, top - .03, pz]], .039, .033, 5, { colour: WOOD[1], tone: "wood" });
  }
}

/** A small working boat: a clinker hull, a mast, and a furled or full sail. */
function boat(s: Shape, cloth: Shape, r: Random, b: Decor["boats"][number]) {
  const [x, y, z] = b.at, half = b.length / 2, beam = b.length * .17, c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
  const p = (along: number, side: number, up: number): P => [x + along * sn + side * c, y + up, z + along * c - side * sn];
  const rows = 10, strakes = 4;
  const ring = (i: number) => {
    const t = i / rows * 2 - 1, wide = beam * Math.pow(Math.max(0, 1 - t * t), .55) + .03, sheer = .55 + t * t * .55;
    return Array.from({ length: strakes + 1 }, (_, k) => ({ wide: wide * Math.sin((k / strakes) * Math.PI / 2 * .9 + .15), up: sheer * (k / strakes) ** 1.6 - .12 }));
  };
  for (let i = 0; i < rows; i++) {
    const a = ring(i), d = ring(i + 1), u0 = (i / rows * 2 - 1) * half, u1 = ((i + 1) / rows * 2 - 1) * half;
    for (const side of [-1, 1]) for (let k = 0; k < strakes; k++) {
      const colour = k === strakes - 1 ? rgb("#a84a34") : shade(one(r, WOOD), k % 2 ? 1.12 : .86);
      s.quad(p(u0, side * a[k].wide, a[k].up), p(u1, side * d[k].wide, d[k].up), p(u1, side * d[k + 1].wide, d[k + 1].up), p(u0, side * a[k + 1].wide, a[k + 1].up), { colour, tone: "wood", uv: [r(), r()] }, [side * c, -.4, -side * sn]);
    }
    s.quad(p(u0, -a[2].wide, a[2].up), p(u0, a[2].wide, a[2].up), p(u1, d[2].wide, d[2].up), p(u1, -d[2].wide, d[2].up), { colour: WOOD[3], tone: "wood" }, [0, 1, 0]);
    for (const side of [-1, 1]) s.tube([p(u0, side * a[strakes].wide, a[strakes].up + .03), p(u1, side * d[strakes].wide, d[strakes].up + .03)], .06, .06, 5, { colour: WOOD[2], tone: "wood" });
  }
  const top = b.length * .72, wood = { colour: WOOD[0], tone: "wood" as const };
  s.tube([p(.3, 0, 0), p(.3, 0, top)], .085, .045, 7, wood);
  s.tube([p(.3, -b.length * .24, top * .86), p(.3, b.length * .24, top * .9)], .04, .03, 6, wood);
  for (const [along, side] of [[half, 0], [-half, 0]]) s.tube([p(.3, 0, top), p(along * .96, side, 1)], .012, .012, 3, { colour: rgb("#3b2f24"), tone: "none" });
  const canvas = rgb("#ead9bb"), n = 8, spread = b.length * .22;
  const q = (i: number, k: number): P => {
    const u = i / n * 2 - 1, v = k / n;
    return b.sail ? p(.3 + Math.cos(u * 1.2) * .7 * Math.sin(v * Math.PI * .9), u * spread * (1 - v * .12), top * .86 - v * top * .6)
      : p(.34 + Math.sin(v * 3.14) * .13, u * spread, top * .86 - v * .36 - Math.abs(Math.sin(i * 1.9)) * v * .14);
  };
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) cloth.quad(q(i, k), q(i + 1, k), q(i + 1, k + 1), q(i, k + 1), { colour: shade(canvas, i % 2 ? .95 : 1.03), tone: "plaster", sway: b.sail ? .03 * Math.sin(i / n * 3.14) : 0 }, [sn, 0, c]);
}

/** Continuous headlands with stepped bedding, recesses and a hazy ridge behind. */
function farShore(s: Shape, r: Random) {
  const limestone = ["#b6b4ab", "#c6c4b8", "#a4a6a3", "#d1cabc"].map(rgb);
  const scrub = ["#737e70", "#8b9180", "#637367"].map(rgb);
  const hill = (x: number, middle: number, radius: number) => Math.exp(-(((x - middle) / radius) ** 2));
  const height = (x: number) => 8 + 58 * hill(x, -56, 82) + 28 * hill(x, 114, 78)
    + 16 * hill(x, -221, 75) + 4 * Math.sin(x * .05) + 2 * Math.sin(x * .21);
  const coast = (x: number) => -265 + 19 * Math.cos(x * .023) + 6 * Math.sin(x * .071);
  let cursor = -374;
  const sections = Array.from({ length: 140 }, () => {
    const x = cursor, h = height(x), z = coast(x), split = between(r, -1.7, 1.7);
    cursor += between(r, 2.5, 8.1);
    const fold = between(r, -2.5, 2.5);
    return [
      [x, -2, z + 8 + split], [x, h * .17, z + 2 + split + fold],
      [x, h * .40 + split + fold, z - 1 + split], [x, h * .43 + split + fold, z - 4],
      [x, h * .76 + split, z - 10 + fold], [x, h, z - 21 + fold],
      [x, h * .93, z - 53], [x, h * .7, z - 88],
    ] as P[];
  });
  for (let i = 0; i + 1 < sections.length; i++) {
    const a = sections[i], b = sections[i + 1];
    for (let j = 0; j + 1 < a.length; j++) {
      const normal = unit(cross([b[j][0] - a[j][0], b[j][1] - a[j][1], b[j][2] - a[j][2]],
        [a[j + 1][0] - a[j][0], a[j + 1][1] - a[j][1], a[j + 1][2] - a[j][2]]));
      const colour = j >= 5 || (j === 2 && r() < .7) ? one(r, scrub) : shade(one(r, limestone), j === 0 ? .79 : 1);
      s.quad(a[j], b[j], b[j + 1], a[j + 1], { colour, tone: "stone", uv: [r(), r()] }, normal);
    }
    if (r() > .55) continue;
    const [x, y, z] = a[5], top = between(r, 2, 5);
    s.tube([[x, y - .5, z], [x + .4, y + top * .64, z], [x + .55, y + top, z]], top * .22, .05, 5,
      { colour: one(r, scrub), tone: "none" });
  }
  const x = -46, z = coast(x) - 20, y = height(x) - 1;
  const ruin = { colour: rgb("#cec8b8"), tone: "stone" as const };
  s.box([x, y - 2, z], 22, 2, 8, 0, ruin, true);
  for (const dx of [-8, -4, 0, 4, 8]) {
    s.tube([[x + dx, y, z + 2], [x + dx, y + 6, z + 2]], .72, .54, 7, ruin);
  }
  s.box([x - 3, y + 6, z + 2], 13, 1.25, 2.2, 0, ruin, true);
}
