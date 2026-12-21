// 2226: the same footprints grown into megatowers. Podiums sit on the 2026 plots; upper tiers step back asymmetrically.
// Skybridges, pipes, holograms and hovering traffic fill the air; the diner survives as a shrine. Added with b.era = FUTURE.
import { MATERIAL as M, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, F, Frame, FACE_NX, FACE_NZ, FACE_YAW, rgb } from "./builder.ts";
import { dinerFuture } from "./diner.ts";
import { KERB, planBlock, roadX, roadZ, sideKind } from "./layout.ts";
import type { Arm, BlockPlan, Plot, Tier } from "./layout.ts";
import { DARK, FUTURE_NAMES, NEON, NEON_RGB, STEEL, dim, faceFrame } from "./pal.ts";
import { Rng, hashN } from "./rng.ts";

const LIGHT_CAP = 24;
const TOWER_TINTS = [rgb(44, 46, 51), rgb(54, 57, 55), rgb(59, 54, 50), rgb(42, 46, 47), rgb(52, 49, 54)];
const ALLOY = [rgb(159, 155, 144), rgb(119, 121, 121), rgb(100, 97, 89)];
const AMBER = rgb(246, 157, 72), EMBER = rgb(251, 76, 56);
const HOVER_COLOURS = [rgb(30, 34, 44), rgb(80, 20, 40), rgb(200, 200, 210), rgb(20, 70, 90), rgb(60, 60, 70)];

function tierAt(p: Plot, y: number): Tier | null {
  for (const t of p.tiers) if (y >= t.y0 && y < t.y1) return t;
  return null;
}

/** Repeated openings are gaps between the plates, over a recessed backing. */
function vent(b: ChunkBuilder, f: Frame, u: number, y: number, width: number, v: number, phase: number): void {
  b.fbox(f, M.METAL, u, y, v, width, 1.15, .16, rgb(27, 27, 29));
  const n = Math.max(5, Math.ceil(width / .7));
  for (let i = 0; i < n; i++) {
    const x = u + width * ((i + .5) / n - .5);
    b.fbox(f, M.METAL, x, y, v + .095, width * .64 / n, 1.1, .09, ALLOY[(i + phase) % ALLOY.length]);
  }
  for (const side of [-1, 1]) {
    b.fbox(f, M.METAL, u, y + side * .56, v + .14, width + .12, .095, .12, ALLOY[1]);
    for (const edge of [-1, 1]) b.fsph(f, M.METAL, u + edge * (width / 2 - .1), y + side * .56, v + .22, .12, ALLOY[0]);
  }
}

function diodePanel(b: ChunkBuilder, f: Frame, x: number, y: number, v: number, w: number, columns: number, rows: number, phase: number): void {
  b.fbox(f, M.METAL, x, y, v, w, rows * .16 + .13, .12, rgb(24, 23, 22));
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const signal = (i + j * 2 + phase) % 13;
    b.fbox(f, M.NEON, x + w * ((i + .5) / columns - .5), y + (j - (rows - 1) / 2) * .16,
      v + .075, Math.min(.092, w / columns * .55), .082, .027, signal > 7 ? AMBER : EMBER, signal === 0 ? .15 : 2.75);
  }
}

function tierRibs(b: ChunkBuilder, t: Tier, face: number, phase: number): void {
  const height = t.y1 - t.y0;
  if (height < 3) return;
  const nx = FACE_NX[face], nz = FACE_NZ[face];
  const w = face % 2 === 0 ? t.x1 - t.x0 : t.z1 - t.z0;
  const d = face % 2 === 0 ? t.z1 - t.z0 : t.x1 - t.x0;
  const f = new Frame((t.x0 + t.x1 + nx * d) / 2, (t.z0 + t.z1 + nz * d) / 2, FACE_YAW[face]);
  const plenum = (phase % 3 + 1) / 5;
  const bay = Math.min(w * .40, 1.9 + w * .065);
  const x = (w - bay - .85) * (plenum - .5);
  b.fbox(f, M.METAL, x, (t.y0 + t.y1) / 2, .055, bay + .32, height - .34, .13, rgb(44, 42, 40));
  const n = Math.min(7, Math.max(4, Math.round(bay / .65)));
  for (let k = 0; k < n; k++) {
    const u = x + bay * ((k + .5) / n - .5);
    const trim = (k + phase) % 4;
    b.fbox(f, M.METAL, u, (t.y0 + t.y1) / 2 - trim * .28, .24 + trim * .045,
      .11 + trim * .032, height - .6 - trim * .68, .39 + trim * .09, ALLOY[(k + phase) % ALLOY.length]);
  }
  b.fbox(f, M.METAL, x, t.y1 - .35, .17, bay + .65, .24, .48, ALLOY[1]);
}

/** Glass tube between two towers. Axis is the direction it runs in; c the fixed coordinate across it. */
function tube(b: ChunkBuilder, alongX: boolean, a: number, e: number, c: number, y: number, ci: number): void {
  const len = e - a + 0.6, mid = (a + e) / 2, w = 3.0;
  const px = (m: number, off: number): [number, number] => (alongX ? [m, c + off] : [c + off, m]);
  const put = (mat: number, sy: number, yy: number, sw: number, tint: number, em: number, sl = len): void => {
    const [x, z] = px(mid, 0);
    b.box(mat, x, yy, z, alongX ? sl : sw, sy, alongX ? sw : sl, tint, em);
  };
  put(M.GLASS, 2.8, y, w, rgb(150, 215, 250), 0.8);
  put(M.METAL, 0.3, y - 1.55, w + 0.2, rgb(40, 44, 52), 0);
  put(M.METAL, 0.3, y + 1.55, w + 0.2, rgb(40, 44, 52), 0);
  put(M.NEON, 0.05, y - 1.73, 0.3, NEON[ci], 3.5, len - 0.8);
  for (let m = a + 1.5; m < e - 0.5; m += 4) {
    const [x, z] = px(m, 0);
    b.box(M.FACADE_FUTURE, x, y, z, alongX ? 0.3 : w + 0.4, 3.3, alongX ? w + 0.4 : 0.3, rgb(46, 50, 60), 0.2);
  }
  if (b.lightsFor(F) < LIGHT_CAP) {
    const [x, z] = px(mid, 0);
    b.light(x, y - 2.4, z, 14, NEON_RGB[ci][0], NEON_RGB[ci][1], NEON_RGB[ci][2], 20, 0.05);
  }
}

function towerFace(b: ChunkBuilder, p: Plot, face: number, rng: Rng, hero: boolean): void {
  const { f, wd } = faceFrame(p, face);
  const side = face === 1 || face === 3, tw = side ? wd - 1.0 : wd;
  const ph = p.tiers[0].y1;

  // Ground floor: lit glass between columns, a canopy over the pavement edge with a light line beneath it.
  b.fbox(f, M.GLASS, 0, 2.3, 0.07, tw - 1.0, 3.4, 0.06, rng.chance(0.5) ? rgb(120, 220, 255) : rgb(255, 150, 220), rng.range(1.4, 2.2));
  if (hero && face === p.face) {
    const side = (p.alleyW ? 1 : -1) * tw * .31;
    for (let i = 0; i < 9; i++) {
      const u = side + (i - 4) * .225;
      b.fbox(f, M.METAL, u, 6.75 + (i % 3) * .25, .41, .12, 7.4 + i * .21, .69 + (i % 3) * .13, ALLOY[i % 3]);
    }
  }
  const nc = Math.max(2, Math.round(tw / 5));
  for (let i = 0; i <= nc; i++) b.fbox(f, M.METAL, -tw / 2 + 0.3 + (i * (tw - 0.6)) / nc, 2.4, 0.2, 0.4, 4.8, 0.4, DARK);
  b.fbox(f, M.FACADE_FUTURE, 0, 4.9, 0.9, tw, 0.2, 1.8, rgb(36, 40, 48), 0.2);
  if (hero || face === p.face && (p.seed % 3 === 0)) {
    b.fbox(f, M.METAL, 0, 4.72, 1.72, tw - .35, .21, .14, rgb(31, 30, 29));
    for (let i = 0; i < Math.min(12, Math.floor(tw)); i++) {
      const u = (i / Math.max(1, Math.min(12, Math.floor(tw)) - 1) - .5) * (tw - .7);
      b.fbox(f, M.NEON, u, 4.72, 1.805, .12, .086, .025, i % 4 === 0 ? EMBER : AMBER, 2.2);
    }
  }
  // Fins above the canopy: rhythm and long shadows.
  const nf = Math.max(2, Math.floor(tw / 3.4));
  for (let i = 0; i < nf; i++) b.fbox(f, M.FACADE_FUTURE, -tw / 2 + 1.0 + (i * (tw - 2)) / Math.max(1, nf - 1), (5.2 + ph) / 2, 0.3, 0.25, ph - 5.2, 0.6, rgb(24, 28, 34), 0.1);
  // Pipes and brackets along the podium.
  const py = rng.range(6.2, Math.max(6.5, ph - 1.5));
  b.fcylU(f, M.METAL, 0, py, 0.7, 0.4, tw - 1, rgb(70, 76, 84));
  b.fcylU(f, M.METAL, 0, py + 0.8, 0.7, 0.26, tw - 1, rgb(60, 58, 56));
  for (let i = 0; i < 3; i++) b.fbox(f, M.METAL, -tw / 3 + (i * tw * 2) / 6, py + 0.3, 0.45, 0.1, 1.4, 0.5, DARK);
  b.fcyl(f, M.METAL, tw / 2 - 0.5, ph / 2, 0.5, 0.35, ph, rgb(64, 66, 72));
  // Vertical sign blade.
  if (hero && face === p.face) {
    const word = rng.pick(FUTURE_NAMES), cj = rng.int(0, NEON.length), su = rng.chance(0.5) ? tw / 2 - 0.9 : -tw / 2 + 0.9;
    const y0 = rng.range(6.5, 11), len = word.length, lh = 1.0;
    b.fbox(f, M.SIGN, su, y0 + (len * lh) / 2, 1.1, 0.16, len * lh + 0.5, 1.5, rgb(14, 14, 20));
    for (let i = 0; i < len; i++) {
      for (const sgn of [-1, 1]) b.ftext(f, word[i], su + sgn * 0.11, y0 + (len - 1 - i) * lh + 0.55, 1.1, 0.8, NEON[cj], 6, 0.07, M.NEON, sgn * Math.PI / 2);
    }
    if (b.lightsFor(F) < LIGHT_CAP - 3) b.light(f.x(su, 2), y0 + 2, f.z(su, 2), 12, NEON_RGB[cj][0], NEON_RGB[cj][1], NEON_RGB[cj][2], 22, 0.1);
  }
  if (face === p.face) {
    const x = tw * .23, w = Math.min(3.8, tw * .44), phase = p.seed % 7;
    if (hero) {
      vent(b, f, x, 5.84, w, .75, phase);
      diodePanel(b, f, -x, 3.92, 1.01, Math.min(2.5, w), 11, 3, phase);
      b.light(f.x(-x, 1.45), 3.8, f.z(-x, 1.45), 8, 1, .42, .17, 14, .02);
    } else {
      b.fbox(f, M.BRICK, x, .52, .09, Math.min(3.4, tw * .37), 1.01, .18, rgb(113, 60, 47));
      b.fbox(f, M.METAL, x, 1.08, .2, Math.min(3.5, tw * .37), .11, .21, ALLOY[1]);
    }
  }
  // Hologram ad hanging in front of the podium, tilted a little towards the street.
  if (hero && face === p.face && rng.chance(.42)) {
    const hu = rng.range(-tw / 4, tw / 4), hy = rng.range(10, 16);
    b.fbox(f, M.HOLOGRAM, hu, hy, 2.6, 5.0, 7.0, 0.04, rng.chance(0.5) ? rgb(80, 220, 255) : rgb(255, 90, 200), 2.4, 0, -0.08);
    b.fcyl(f, M.METAL, hu - 2.0, (hy - 3.5) / 2 + 2.5, 1.5, 0.2, hy - 3.5, DARK);
    b.fbox(f, M.NEON, hu, hy - 3.6, 2.6, 5.0, 0.06, 0.06, rgb(200, 240, 255), 4);
    b.fcyl(f, M.HOLOGRAM, hu, hy - 3.8, 2.6, 1.6, 0.04, rgb(200, 240, 255), 3);
  }
}

export function dressPlotFuture(b: ChunkBuilder, p: Plot, plan: BlockPlan, rng: Rng): void {
  if (p.kind === "diner") {
    dinerFuture(b, p, rng);
    diner2226Bridge(b, p, plan, rng);
    return;
  }
  const base = TOWER_TINTS[rng.int(0, TOWER_TINTS.length)];
  const nearDiner = plan.diner !== null && p.face === plan.diner.face;
  const hero = nearDiner ? p.alleyW : plan.plots.find((plot) => plot.face === (plan.seed % 4) && plot.kind === "shop") === p;
  p.tiers.forEach((t, i) => {
    const top = t.y1 - (i + 1 < p.tiers.length ? .014 : 0);
    b.ext(M.FACADE_FUTURE, t.x0, t.y0, t.z0, t.x1, top, t.z1, i % 2 ? dim(base, 1.18) : base, .30);
    if (i > 0 && p.face >= 0 && (i === 1 || hero)) {
      const ribs = b.n;
      tierRibs(b, t, p.face, p.seed % 5 + i);
      if (!hero) b.optionalSince(ribs, 3);
      if (hero && i <= 2) tierRibs(b, t, (p.face + (p.alleyW ? 3 : 1)) % 4, i + 1);
    }
  });
  for (let face = 0; face < 4; face++) if (sideKind(plan, p, face) === "street") towerFace(b, p, face, rng, hero);
  // Crown: spire with a beacon, a landing pad if there is room, vents.
  const roof = b.n;
  const top = p.tiers[p.tiers.length - 1], H = top.y1;
  const tcx = (top.x0 + top.x1) / 2, tcz = (top.z0 + top.z1) / 2, tw = top.x1 - top.x0, td = top.z1 - top.z0;
  const sh = rng.range(8, 28);
  b.cyl(M.METAL, tcx, H + sh / 2, tcz, 0.35, sh, rgb(80, 84, 92));
  b.sph(M.NEON, tcx, H + sh + 0.2, tcz, 0.7, rgb(255, 40, 40), 6);
  if (Math.min(tw, td) > 12 && rng.chance(0.35)) {
    const d = Math.min(tw, td) * 0.7;
    b.cyl(M.METAL, tcx + 1.5, H + 0.2, tcz + 1.5, d, 0.4, rgb(50, 54, 60));
    b.cyl(M.NEON, tcx + 1.5, H + 0.43, tcz + 1.5, d * 0.92, 0.05, rgb(255, 200, 60), 3);
    b.cyl(M.METAL, tcx + 1.5, H + 0.5, tcz + 1.5, d * 0.5, 0.03, rgb(40, 44, 50));
  }
  for (let i = 0; i < 3; i++) b.box(M.METAL, rng.range(top.x0 + 1.5, top.x1 - 1.5), H + 0.8, rng.range(top.z0 + 1.5, top.z1 - 1.5), rng.range(1.5, 3), 1.6, rng.range(1.5, 3), rgb(60, 64, 72));
  if (!hero) b.optionalSince(roof, 0);
  // Planters on the podium roof terrace.
  const pt = p.tiers[0];
  for (let i = 0; i < 3; i++) {
    const x = rng.range(pt.x0 + 1, pt.x1 - 1), z = rng.range(pt.z0 + 1, pt.z1 - 1);
    if (p.tiers.length > 1 && x > p.tiers[1].x0 - 0.5 && x < p.tiers[1].x1 + 0.5 && z > p.tiers[1].z0 - 0.5 && z < p.tiers[1].z1 + 0.5) continue;
    b.sph(M.FOLIAGE, x, pt.y1 + 0.6, z, rng.range(1, 1.8), rgb(30, 160, 130), 0.7, 0.8);
  }
}

/** The diner sits between two towers; a skybridge spans over it and the alley beside it. */
function diner2226Bridge(b: ChunkBuilder, p: Plot, plan: BlockPlan, rng: Rng): void {
  const west = plan.plots.find((q) => q !== p && q.face === p.face && Math.abs(q.x1 - (p.x0 - 0.24)) < 0.3 && q.z0 === p.z0);
  const east = plan.plots.find((q) => q.alleyW && q.face === p.face);
  if (!west || !east) return;
  const y = Math.min(west.tiers[west.tiers.length - 1].y1, east.tiers[east.tiers.length - 1].y1) - 8;
  const a = tierAt(west, y), e = tierAt(east, y);
  if (!a || !e || y < 14) return;
  const zlo = Math.max(a.z0, e.z0), zhi = Math.min(a.z1, e.z1);
  if (zhi - zlo < 4) return;
  tube(b, true, a.x1, e.x0, (zlo + zhi) / 2, y, rng.int(0, NEON.length));
}

export function yardFuture(b: ChunkBuilder, plan: BlockPlan, rng: Rng): void {
  const al = plan.alley;
  if (al) {
    // Bridges across the alley between the towers either side of it, and lit walls below.
    for (const row of [0, 2]) {
      const a = plan.plots.find((q) => q.alleyE && q.face === row), e = plan.plots.find((q) => q.alleyW && q.face === row);
      if (!a || !e || a.kind === "diner") continue;
      const y = rng.range(14, 30), ta = tierAt(a, y), te = tierAt(e, y);
      if (!ta || !te) continue;
      const zlo = Math.max(ta.z0, te.z0), zhi = Math.min(ta.z1, te.z1);
      if (zhi - zlo < 4) continue;
      tube(b, true, ta.x1, te.x0, (zlo + zhi) / 2, y, rng.int(0, NEON.length));
    }
    const x0 = al.x - al.w / 2, x1 = al.x + al.w / 2, z = al.z0 + (al.z1 - al.z0) * 0.5;
    b.ext(M.NEON, x0 - 0.04, 2.7, al.z0 + 1, x0 - 0.02, 2.76, al.z1 - 1, rgb(255, 40, 150), 2.4);
    b.ext(M.NEON, x1 + 0.02, 2.7, al.z0 + 1, x1 + 0.04, 2.76, al.z1 - 1, rgb(40, 220, 255), 2.4);
    if (b.lightsFor(F) < LIGHT_CAP) b.light(al.x, 3.2, z, 10, 0.7, 0.3, 1, 22, 0.1);
    b.cyl(M.METAL, al.x - 1.8, 0.7, al.z0 + (al.z1 - al.z0) * 0.7, 0.9, 1.4, rgb(70, 74, 80));
    b.colCyl(al.x - 1.8, 0.7, al.z0 + (al.z1 - al.z0) * 0.7, 0.45, 0.7);
  }
  if (plan.plots.some((p) => p.kind === "core")) return;
  const y = plan.yard;
  if (y.x1 - y.x0 < 5 || y.z1 - y.z0 < 5) return;
  for (let i = 0; i < rng.int(2, 4); i++) {
    const x = rng.range(y.x0 + 1.5, y.x1 - 1.5), z = rng.range(y.z0 + 1.5, y.z1 - 1.5);
    const big = rng.chance(0.5);
    if (al && Math.abs(x - al.x) < (big ? 5.4 : 2.6)) continue;
    if (big) {
      b.box(M.PAINTED_METAL, x, 1.3, z, 6, 2.6, 2.4, rng.chance(0.5) ? rgb(150, 50, 40) : rgb(40, 80, 120), 0, rng.range(-0.2, 0.2));
      b.colBox(x, 1.3, z, 3, 1.3, 1.2, 0);
    } else {
      b.cyl(M.METAL, x, 2, z, 1.6, 4, rgb(70, 76, 84));
      b.cyl(M.NEON, x, 4.05, z, 1.7, 0.08, rgb(255, 120, 60), 2.5);
      b.colCyl(x, 2, z, 0.8, 2);
    }
  }
}

function hoverCar(b: ChunkBuilder, f: Frame, u: number, v: number, dyaw: number, y: number, rng: Rng, collide: boolean): void {
  const cf = new Frame(f.x(u, v), f.z(u, v), f.yaw + dyaw);
  const colour = HOVER_COLOURS[rng.int(0, HOVER_COLOURS.length)], glow = NEON[rng.int(0, NEON.length)];
  const at = (lx: number, lz: number): [number, number] => [cf.x(lx, lz), cf.z(lx, lz)];
  const [bx, bz] = at(0, 0);
  if (b.model("vehicle/hover-2226", M.CAR_PAINT, bx, y, bz, 1.90, 1.21, 4.7, cf.yaw, colour)) {
    if (collide) b.colBox(bx, y + .60, bz, .95, .6, 2.35, cf.yaw);
    return;
  }
  b.put(MESH.CAR_BODY, M.CAR_PAINT, bx, y + .62, bz, 1.9, .96, 4.7, colour, 0, cf.yaw);
  for (const lx of [-.88, .88]) {
    const [sx, sz] = at(lx, .65);
    b.put(MESH.BEVEL_BOX, M.METAL, sx, y + .43, sz, .23, .28, 2.6, ALLOY[0], 0, cf.yaw);
  }
  for (let i = 0; i < 5; i++) {
    const [rx, rz] = at(0, 1.28 + i * .2);
    b.put(MESH.BEVEL_BOX, M.METAL, rx, y + .64 - i * .029, rz, 1.77, .105, .10, ALLOY[i % 3], 0, cf.yaw);
  }
  const [rx, rz] = at(0, 2.34), [hx, hz] = at(0, -2.36);
  b.put(MESH.BEVEL_BOX, M.METAL, rx, y + .62, rz, 1.74, .29, .12, rgb(41, 33, 30), 0, cf.yaw);
  const lamps = b.n;
  const columns = collide && b.cx === 0 && b.cz === 0 ? 8 : 5;
  for (let i = 0; i < columns; i++) for (let j = 0; j < 2; j++) {
    const [lx, lz] = at(((i + .5) / columns - .5) * 1.50, 2.41);
    b.put(MESH.BEVEL_BOX, M.NEON, lx, y + .57 + j * .106, lz, .073, .067, .025, j ? EMBER : AMBER, 2.85, cf.yaw);
  }
  if (!collide) b.optionalSince(lamps, 2);
  for (const lx of [-.68, .68]) {
    const [tx, tz] = at(lx, .53);
    b.put(MESH.CYLINDER, M.NEON, tx, y + .16, tz, .43, .08, .43, glow, 1.8, cf.yaw);
  }
  b.put(MESH.BEVEL_BOX, M.NEON, hx, y + .54, hz, 1.22, .071, .05, rgb(226, 222, 206), 3, cf.yaw);
  if (collide) b.colBox(bx, y + 0.6, bz, 0.95, 0.6, 2.35, cf.yaw);
}

export function armFuture(b: ChunkBuilder, arm: Arm, rng: Rng): void {
  const { f, u0, u1, hw } = arm;
  const L = u1 - u0;
  if (L < 14) return;
  const gy = -KERB;
  const arrival = b.cx === 0 && b.cz === 0 && arm.axis === 0;
  // Lamps: slim poles with a ring of cool light.
  for (const s of [1, -1]) {
    for (let u = u0 + 8 + (s > 0 ? 0 : 11) + rng.range(-1.5, 1.5); u < u1 - 7; u += 22) {
      const v = s * (hw + 0.65);
      b.fcyl(f, M.METAL, u, 4.5, v, 0.14, 9, rgb(44, 48, 56));
      b.fcyl(f, M.NEON, u, 8.9, v - s * 0.4, 1.1, 0.1, rgb(190, 230, 255), 5);
      b.fbox(f, M.METAL, u, 8.8, v - s * 0.2, 0.1, 0.1, 0.5, rgb(44, 48, 56));
      b.colCyl(f.x(u, v), 2, f.z(u, v), 0.18, 2);
      b.spot(f.x(u, v - s * 0.4), 8.7, f.z(u, v - s * 0.4), 19, 0.62, 0.84, 1, 60, 0.5);
    }
    // Light bollards along the kerb.
    const bollards = b.n;
    for (let u = u0 + 6; u < u1 - 5; u += 6.5) {
      if (arrival && u > 31 && u < 51) continue;
      b.fcyl(f, M.METAL, u, .31, s * (hw + .4), .16, .62, rgb(68, 65, 59));
      b.fcyl(f, M.NEON, u, .63, s * (hw + .4), .13, .044, AMBER, 1.2);
    }
    b.optionalSince(bollards, 2);
  }
  // Hover cars at the kerb and a few frozen mid-air in the lanes above.
  for (const s of [1, -1]) {
    if (hw < 4 && s < 0) continue;
    for (let u = u0 + 8; u + 6 < u1 - 6; u += 6.4) {
      if (!rng.chance(.22)) continue;
      if (b.cx === 0 && b.cz === 0 && arm.axis === 0 && u > 27 && u < 47) continue;
      hoverCar(b, f, u + 2.7, s * (hw - 1.2), (s > 0 ? -Math.PI / 2 : Math.PI / 2), gy + 0.55, rng, true);
    }
  }
  const count = rng.int(1, 2);
  for (let i = 0; i < count; i++) {
    const u = rng.range(u0 + 6, u1 - 6);
    if (b.cx === 0 && b.cz === 0 && arm.axis === 0 && u > 29 && u < 48) continue;
    hoverCar(b, f, u, rng.range(-hw * 0.5, hw * 0.5) + 0, rng.chance(0.5) ? -Math.PI / 2 : Math.PI / 2, rng.range(5.5, 9), rng, false);
  }
  // Kiosk, advert pillar, glowing tree: the street furniture of a city that sells things to your face.
  for (const s of [1, -1]) {
    const at = (): number => rng.range(u0 + 6, u1 - 6), v = (d: number): number => s * (hw + d);
    if (rng.chance(0.4)) {
      const u = at(), vv = v(2.9), ci = rng.int(0, NEON.length);
      if (arrival && s < 0 && u > 30 && u < 52) continue;
      b.fbox(f, M.METAL, u, 1.2, vv, 1.3, 2.4, 0.8, rgb(30, 34, 40));
      b.fbox(f, M.GLASS, u, 1.3, vv - s * 0.42, 1.0, 1.4, 0.03, NEON[ci], 1.8);
      b.fbox(f, M.NEON, u, 2.45, vv - s * 0.3, 1.3, 0.06, 0.06, NEON[ci], 4);
      b.fbox(f, M.HOLOGRAM, u, 3.2, vv - s * 0.5, 0.9, 1.1, 0.02, NEON[ci], 2.2, 0, 0.1 * s);
      b.colBox(f.x(u, vv), 1.2, f.z(u, vv), 0.65, 1.2, 0.4, f.yaw);
    }
    if (rng.chance(0.25)) {
      const u = at(), vv = v(2.7), ci = rng.int(0, NEON.length);
      if (arrival && s < 0 && u > 30 && u < 52) continue;
      b.fcyl(f, M.METAL, u, 0.25, vv, 1.0, 0.5, rgb(34, 38, 44));
      b.fcyl(f, M.HOLOGRAM, u, 3.2, vv, 1.4, 5.0, NEON[ci], 1.5);
      b.fcyl(f, M.NEON, u, 0.55, vv, 1.1, 0.05, NEON[ci], 4);
      b.colCyl(f.x(u, vv), 0.5, f.z(u, vv), 0.5, 0.5);
      if (b.lightsFor(F) < LIGHT_CAP) b.light(f.x(u, vv), 2.4, f.z(u, vv), 9, NEON_RGB[ci][0], NEON_RGB[ci][1], NEON_RGB[ci][2], 16, 0.1);
    }
    if (rng.chance(0.3)) {
      const u = at(), vv = v(1.0);
      b.fcyl(f, M.CLOTH, u, 1.2, vv, 0.2, 2.4, rgb(30, 40, 44));
      for (let i = 0; i < 3; i++) b.fsph(f, M.FOLIAGE, u + rng.range(-0.5, 0.5), 2.8 + rng.range(0, 0.8), vv + rng.range(-0.5, 0.5), rng.range(1.2, 1.9), rgb(40, 200, 170), 0.9);
      b.colCyl(f.x(u, vv), 1.2, f.z(u, vv), 0.2, 1.2);
    }
  }
  // Overhead gantry carrying pipes across the road.
  if (L > 30) {
    const ug = [u0 + L * 0.3, u0 + L * 0.7];
    for (const u of ug) {
      for (const s of [1, -1]) {
        b.fcyl(f, M.METAL, u, 5.5, s * (hw + 1.2), 0.4, 11, rgb(50, 54, 62));
        b.colCyl(f.x(u, s * (hw + 1.2)), 2, f.z(u, s * (hw + 1.2)), 0.3, 2);
      }
      b.fbox(f, M.METAL, u, 11, 0, 0.5, 0.5, 2 * (hw + 1.2) + 0.8, rgb(50, 54, 62));
      b.fbox(f, M.NEON, u, 10.7, 0, 0.1, 0.06, 2 * hw, rgb(200, 235, 255), 3);
    }
    b.fcylU(f, M.METAL, (ug[0] + ug[1]) / 2, 11.6, -1.2, 0.5, ug[1] - ug[0] + 1, rgb(74, 78, 86));
    b.fcylU(f, M.METAL, (ug[0] + ug[1]) / 2, 11.6, 1.4, 0.36, ug[1] - ug[0] + 1, rgb(110, 70, 50));
    b.fcylU(f, M.METAL, (ug[0] + ug[1]) / 2, 12.3, 0.1, 0.3, ug[1] - ug[0] + 1, rgb(60, 64, 72));
  }
}

/** Skybridges across the two roads this chunk's crossing owns, between whichever towers face each other. */
export function bridgesFuture(b: ChunkBuilder, seed: number, cx: number, cz: number): void {
  const me = planBlock(seed, cx, cz);
  const rx = roadX(seed, cx), rz = roadZ(seed, cz);
  void rx; void rz;
  const rng = new Rng(hashN(seed, 0xb71d, cx, cz));
  // E-W road north of my block: block (cx, cz-1)'s south row faces my north row.
  {
    const nb = planBlock(seed, cx, cz - 1);
    const pairs: [Plot, Plot][] = [];
    for (const a of nb.plots) for (const c of me.plots) {
      if (a.face !== 2 || c.face !== 0 || a.kind === "lot" && false) continue;
      if (sideKind(nb, a, 2) !== "street" || sideKind(me, c, 0) !== "street") continue;
      if (Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) >= 5) pairs.push([a, c]);
    }
    if (pairs.length && rng.chance(0.7)) {
      const [a, c] = pairs[rng.int(0, pairs.length)];
      const y = rng.range(16, Math.min(a.tiers[a.tiers.length - 1].y1, c.tiers[c.tiers.length - 1].y1) - 6);
      const ta = tierAt(a, y), tc = tierAt(c, y);
      if (ta && tc && y > 16) {
        const lo = Math.max(ta.x0, tc.x0), hi = Math.min(ta.x1, tc.x1);
        if (hi - lo >= 4) tube(b, false, ta.z1, tc.z0, (lo + hi) / 2, y, rng.int(0, NEON.length));
      }
    }
  }
  // N-S road west of my block: block (cx-1, cz)'s east column faces my west column.
  {
    const wb = planBlock(seed, cx - 1, cz);
    const pairs: [Plot, Plot][] = [];
    for (const a of wb.plots) for (const c of me.plots) {
      if (a.face !== 1 || c.face !== 3) continue;
      if (sideKind(wb, a, 1) !== "street" || sideKind(me, c, 3) !== "street") continue;
      if (Math.min(a.z1, c.z1) - Math.max(a.z0, c.z0) >= 5) pairs.push([a, c]);
    }
    if (pairs.length && rng.chance(0.7)) {
      const [a, c] = pairs[rng.int(0, pairs.length)];
      const y = rng.range(16, Math.min(a.tiers[a.tiers.length - 1].y1, c.tiers[c.tiers.length - 1].y1) - 6);
      const ta = tierAt(a, y), tc = tierAt(c, y);
      if (ta && tc && y > 16) {
        const lo = Math.max(ta.z0, tc.z0), hi = Math.min(ta.z1, tc.z1);
        if (hi - lo >= 4) tube(b, true, ta.x1, tc.x0, (lo + hi) / 2, y, rng.int(0, NEON.length));
      }
    }
  }
  void STEEL;
}
