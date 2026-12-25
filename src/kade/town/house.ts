// A stone and plaster house: thick openings with their own surrounds, plaster fallen off to show the stone,
// corner stones, and a tiled roof. Doors, windows, shutters and rails are kit parts, asked for by name.
import { ashlar, at, block, face, ridge, slope, STONE, type Face, type Hole } from "./masonry.ts";
import { between, one, rgb, shade, type P, type Random, Shape } from "./shape.ts";

/** A kit or generated part to stand somewhere. `at` is the middle of the underside of its bounding box. */
export type Place = { part: string; at: P; center?: P; yaw?: number; lean?: number; scale?: number | P; fit?: number[]; tint?: string; vary?: number };
export type Opening = { face: "+x" | "-x" | "+z" | "-z"; u: number; v: number; kind: "door" | "window" | "slit" | "balcony"; shutters?: "open" | "closed"; paint?: string };
export type House = {
  at: P; size: P; wall: string; roof?: "x" | "z"; rise?: number; openings?: Opening[]; patches?: number; plinth?: boolean;
  /** Faces that nobody can ever see are left plain. */
  blind?: string[];
};
const WALLS: Record<string, P> = { cream: rgb("#efe3cd"), ochre: rgb("#e3bd8c"), rose: rgb("#d9a58d"), grey: rgb("#d3d6cd"), white: rgb("#f3ece0") };
const YAW = { "+z": 0, "+x": Math.PI / 2, "-z": Math.PI, "-x": -Math.PI / 2 } as const;
const SIZE = { door: [1.2, 2.3], window: [1.05, 1.25], slit: [.55, .85], balcony: [1.15, 2.2] } as const;

/** Lime plaster on a face, with ragged gaps where it has fallen. */
function plaster(s: Shape, r: Random, f: Face, width: number, height: number, holes: Hole[], colour: P, patches: number[][]) {
  const lines = (length: number, cuts: number[]) => {
    const keys = [...new Set([0, length, ...cuts.filter((c) => c > 0 && c < length)])].sort((a, b) => a - b), out = [0];
    for (let i = 0; i + 1 < keys.length; i++) {
      const n = Math.max(1, Math.round((keys[i + 1] - keys[i]) / .42));
      for (let k = 1; k <= n; k++) out.push(keys[i] + (keys[i + 1] - keys[i]) * k / n);
    }
    return out;
  };
  const us = lines(width, holes.flatMap((h) => [h.u0, h.u1])), vs = lines(height, holes.flatMap((h) => [h.v0, h.v1]));
  // The same jitter for the same grid point, so neighbouring cells share their edge.
  const phase = r() * 100;
  const wobble = (u: number, v: number) => Math.sin(u * 2.3 + phase) * Math.sin(v * 3.1 + phase * 2) * .012 + Math.sin(u * 7.7 + v * 5.3 + phase) * .006;
  const p = (u: number, v: number): P => {
    const edge = u <= 0 || u >= width || holes.some((h) => (Math.abs(u - h.u0) < 1e-4 || Math.abs(u - h.u1) < 1e-4 || Math.abs(v - h.v0) < 1e-4 || Math.abs(v - h.v1) < 1e-4));
    const jag = edge ? 0 : .05;
    return at(f, u + Math.sin(v * 13 + u * 7 + phase) * jag, v + Math.sin(u * 11 + v * 5 + phase) * jag, edge ? 0 : wobble(u, v));
  };
  const fallen = (u: number, v: number) => patches.some(([cu, cv, ru, rv]) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 < 1 + Math.sin(u * 9 + cv) * Math.sin(v * 11 + cu) * .55);
  const sills = holes.filter((h) => h.v0 > .5);
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
    const u = (us[i] + us[i + 1]) / 2, v = (vs[j] + vs[j + 1]) / 2;
    if (holes.some((h) => u > h.u0 && u < h.u1 && v > h.v0 && v < h.v1) || fallen(u, v)) continue;
    let k = 1;
    // Damp rising from the ground, and streaks under the sills.
    if (v < .75 + Math.sin(u * 4 + phase) * .25) k = .86;
    if (sills.some((h) => v < h.v0 && v > h.v0 - .7 - Math.sin(u * 17) * .3 && Math.abs(u - (h.u0 + h.u1) / 2) < (h.u1 - h.u0) / 2 && Math.sin(u * 23) > 0)) k = .82;
    (s.flat ?? s).quad(p(us[i], vs[j]), p(us[i + 1], vs[j]), p(us[i + 1], vs[j + 1]), p(us[i], vs[j + 1]), { colour: shade(colour, k), tone: "plaster" }, f.n);
  }
  // The stone behind each gap, set just under the skin.
  for (const [cu, cv, ru, rv] of patches) {
    const u0 = Math.max(.05, cu - ru * 1.3), v0 = Math.max(.05, cv - rv * 1.3), u1 = Math.min(width - .05, cu + ru * 1.3), v1 = Math.min(height - .05, cv + rv * 1.3);
    const inner: Face = { ...f, o: at(f, u0, v0, -.035) };
    const local = holes.map((h) => ({ u0: h.u0 - u0, u1: h.u1 - u0, v0: h.v0 - v0, v1: h.v1 - v0 }));
    if (u1 - u0 > .2 && v1 - v0 > .2) ashlar(s, r, inner, u1 - u0, v1 - v0, local, { course: .24 });
  }
}

/** The thickness of the wall seen in an opening: four reveals, a dark back, and a stone surround. */
function opening(s: Shape, r: Random, f: Face, h: Hole, sill: boolean) {
  const depth = .3, stone = () => shade(one(r, STONE), between(r, .94, 1.08));
  const reveal = { colour: shade(stone(), .9), tone: "stone" as const };
  const q = (u: number, v: number, d: number) => at(f, u, v, d);
  s.quad(q(h.u0, h.v0, 0), q(h.u0, h.v1, 0), q(h.u0, h.v1, -depth), q(h.u0, h.v0, -depth), reveal, f.u);
  s.quad(q(h.u1, h.v0, 0), q(h.u1, h.v1, 0), q(h.u1, h.v1, -depth), q(h.u1, h.v0, -depth), reveal, [-f.u[0], -f.u[1], -f.u[2]]);
  s.quad(q(h.u0, h.v1, 0), q(h.u1, h.v1, 0), q(h.u1, h.v1, -depth), q(h.u0, h.v1, -depth), reveal, [0, -1, 0]);
  s.quad(q(h.u0, h.v0, 0), q(h.u1, h.v0, 0), q(h.u1, h.v0, -depth), q(h.u0, h.v0, -depth), reveal, [0, 1, 0]);
  s.quad(q(h.u0, h.v0, -depth), q(h.u1, h.v0, -depth), q(h.u1, h.v1, -depth), q(h.u0, h.v1, -depth), { colour: rgb("#141416"), tone: "none" }, f.n);
  const proud = .075;
  block(s, r, f, h.u0 - .2, h.u1 + .2, h.v1, h.v1 + .24, proud + .02, stone());
  if (sill) block(s, r, f, h.u0 - .16, h.u1 + .16, h.v0 - .13, h.v0, proud + .08, stone());
  // Long and short stones up the jambs.
  let v = h.v0, long = true;
  while (v < h.v1 - .05) {
    const next = Math.min(h.v1, v + between(r, .3, .46));
    if (h.v1 - next < .15) { block(s, r, f, h.u0 - .2, h.u0, v + .008, h.v1 - .004, proud, stone()); block(s, r, f, h.u1, h.u1 + .2, v + .008, h.v1 - .004, proud, stone()); break; }
    const reach = long ? .26 : .14;
    block(s, r, f, h.u0 - reach, h.u0, v + .008, next - .008, proud, stone());
    block(s, r, f, h.u1, h.u1 + reach, v + .008, next - .008, proud, stone());
    v = next; long = !long;
  }
}

export function house(s: Shape, r: Random, spec: House, places: Place[]) {
  const [x, y, z] = spec.at, [w, h, d] = spec.size, colour = WALLS[spec.wall] ?? WALLS.cream;
  const faces = {
    "+z": { f: face([x - w / 2, y, z + d / 2], 0), width: w }, "-z": { f: face([x + w / 2, y, z - d / 2], Math.PI), width: w },
    "+x": { f: face([x + w / 2, y, z + d / 2], Math.PI / 2), width: d }, "-x": { f: face([x - w / 2, y, z - d / 2], -Math.PI / 2), width: d },
  };
  for (const [name, { f, width }] of Object.entries(faces) as [keyof typeof faces, { f: Face; width: number }][]) {
    if (spec.blind?.includes(name)) {
      s.quad(at(f, 0, 0), at(f, width, 0), at(f, width, h), at(f, 0, h), { colour, tone: "plaster" }, f.n);
      continue;
    }
    const list = (spec.openings ?? []).filter((o) => o.face === name).map((o) => {
      const [ow, oh] = SIZE[o.kind], u = width / 2 + o.u;
      return { o, h: { u0: u - ow / 2, u1: u + ow / 2, v0: o.v, v1: o.v + oh } };
    });
    const holes = list.map((l) => l.h);
    const patches = Array.from({ length: spec.patches ?? 3 }, () => [between(r, .3, width - .3), r() < .6 ? between(r, .3, 1.2) : between(r, h * .55, h - .2), between(r, .25, .65), between(r, .2, .5)]);
    const plinth = spec.plinth === false ? 0 : .5;
    // Behind the recesses, for the shadow only.
    s.quad(at(f, 0, 0, -.33), at(f, width, 0, -.33), at(f, width, h, -.33), at(f, 0, h, -.33), { colour: shade(colour, .3), tone: "none" }, f.n);
    plaster(s, r, f, width, h, holes, colour, patches);
    if (plinth) {
      const proud: Face = { ...f, o: at(f, 0, 0, .03) };
      ashlar(s, r, proud, width, plinth, holes, { course: .25, back: false });
    }
    // Corner stones at both ends of the face.
    let v = plinth, long = true;
    while (v < h - .2) {
      const next = Math.min(h, v + between(r, .28, .4)), reach = long ? .52 : .28;
      const q: Face = { ...f, o: at(f, 0, 0, .012) };
      block(s, r, q, -.02, reach, v + .007, next - .007, .035, shade(one(r, STONE), 1.03));
      block(s, r, q, width - (long ? .28 : .52), width + .02, v + .007, next - .007, .035, shade(one(r, STONE), 1.03));
      v = next; long = !long;
    }
    const yaw = YAW[name];
    for (const { o, h: hole } of list) {
      opening(s, r, f, hole, o.kind !== "door" && o.kind !== "balcony");
      const cu = (hole.u0 + hole.u1) / 2, ow = hole.u1 - hole.u0, oh = hole.v1 - hole.v0;
      const spot = (dz: number, v = hole.v0, du = 0) => at(f, cu + du, v, dz);
      const paint = o.paint ?? "#3d6e78";
      if (o.kind === "door" || o.kind === "balcony") places.push({ part: o.kind === "door" ? "Door_1_Round" : "Door_4_Round", at: spot(-.17), yaw, fit: [ow - .04, oh - .02], tint: paint });
      else places.push({ part: "Window_Wide_Flat1", at: spot(-.12), yaw, fit: [ow + .12, oh + .08], vary: .9 });
      // Shutters hang a little crooked, and no two the same.
      if (o.shutters === "open") places.push({ part: o.kind === "slit" ? "WindowShutters_Thin_Round_Open" : "WindowShutters_Wide_Flat_Open", at: spot(.13, hole.v0 - .02), yaw, lean: between(r, -.045, .045), fit: [ow * 1.95, oh + .06], tint: paint });
      if (o.shutters === "closed") places.push({ part: "WindowShutters_Wide_Round_Closed", at: spot(.02), yaw, lean: between(r, -.02, .02), fit: [ow, oh], tint: paint });
      if (o.kind === "balcony") {
        const floor = hole.v0 - .02, deep = .72, half = 1.05;
        s.box(spot(deep / 2, floor - .15), half * 2, .15, deep, yaw, { colour: STONE[0], tone: "stone" }, true);
        for (const du of [-.75, .75]) {
          s.box(spot(.17, floor - .46, du), .18, .31, .34, yaw, { colour: STONE[1], tone: "stone" }, true);
          places.push({ part: du < 0 ? "Vase_4" : "Vase_2", at: spot(deep - .2, floor, du * .9), scale: .62, tint: "#d98a62" });
        }
        places.push({ part: "Balcony_Simple_Straight", at: spot(deep - .07, floor - .03), yaw, fit: [half * 2, 1.05] });
        for (const side of [-1, 1]) places.push({ part: "Balcony_Simple_Straight", at: spot(deep / 2 - .04, floor - .03, side * (half - .05)), yaw: yaw + Math.PI / 2, fit: [deep - .08, 1.05] });
      }
    }
  }
  roof(s, r, spec, places);
}

/** A gable roof along x or z, or a flat one behind a low parapet. */
function roof(s: Shape, r: Random, spec: House, places: Place[]) {
  const [x, y, z] = spec.at, [w, h, d] = spec.size, top = y + h, over = .34;
  if (!spec.roof) return;
  const along = spec.roof === "x", length = (along ? w : d) / 2 + over * .7, half = (along ? d : w) / 2, rise = spec.rise ?? half * .52;
  const p = (a: number, up: number, b: number): P => (along ? [x + a, up, z + b] : [x + b, up, z + a]);
  const drop = over * rise / half;
  for (const side of [-1, 1]) slope(s, r, p(-length, top - drop + .06, side * (half + over)), p(length, top - drop + .06, side * (half + over)), p(-length, top + rise + .06, 0));
  ridge(s, r, p(-length, top + rise + .05, 0), p(length, top + rise + .05, 0));
  const colour = WALLS[spec.wall] ?? WALLS.cream;
  for (const side of [-1, 1]) {
    const a = side * ((along ? w : d) / 2);
    s.tri(p(a, top, -half), p(a, top, half), p(a, top + rise, 0), { colour, tone: "plaster" }, along ? [side, 0, 0] : [0, 0, side]);
    // Rafter ends under the eaves throw a row of small shadows.
    for (let k = -(along ? w : d) / 2 + .25; k < (along ? w : d) / 2; k += .62) {
      const q = p(k + between(r, -.04, .04), top - .2, side * (half + .14));
      s.box(q, along ? .13 : .34, .14, along ? .34 : .13, 0, { colour: rgb("#77583c"), tone: "wood" }, true);
    }
  }
  if (r() < .85) places.push({ part: "Prop_Chimney2", at: p(length * between(r, -.6, .6), top + rise * .3, between(r, -.4, .4) * half), scale: [.55, .5, .55], vary: 1.05 });
}
