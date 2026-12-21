// 2026: a run-down city street at night, in the rain. Brick and concrete, shopfronts that are lit or shuttered, fire escapes,
// parked cars, overhead cables. Everything here is added with b.era = PRESENT.
import { MATERIAL as M, MESH } from "../../shared/contract.ts";
import { REVIEW_CAR_X, REVIEW_LAMP_X } from "../review.ts";
import { BOTH, ChunkBuilder, Frame, P, rgb } from "./builder.ts";
import { dinerPresent, dinerShell } from "./diner.ts";
import { GROUND_H, KERB, STOREY, sideKind } from "./layout.ts";
import type { Arm, BlockPlan, Plot } from "./layout.ts";
import { BRICKS, CAR_COLOURS, DARK, GREY, NEON, NEON_RGB, PAINTS, PLASTERS, RUST, SHOP_NAMES, STEEL, dim, faceFrame, pickTint } from "./pal.ts";
import type { Rng } from "./rng.ts";

const LIGHT_CAP = 24;
const WARM_GLASS = [rgb(255, 214, 150), rgb(255, 232, 190), rgb(190, 230, 255), rgb(255, 180, 120)];

// ---- cars ------------------------------------------------------------------------------------------------------------------

/** A parked sedan. (u, v) is the centre of its footprint in frame f; dyaw turns it (-PI/2 heads along +u). */
export function car2026(b: ChunkBuilder, f: Frame, u: number, v: number, dyaw: number, groundY: number, colour: number, lit: boolean): void {
  const cf = new Frame(f.x(u, v), f.z(u, v), f.yaw + dyaw);
  const y0 = groundY;
  const at = (lx: number, lz: number): [number, number] => [cf.x(lx, lz), cf.z(lx, lz)];
  const [bx, bz] = at(0, 0);
  const name = bx === REVIEW_CAR_X && b.cx === 0 && b.cz === 0 || colour % 3 !== 0
    ? "vehicle/northbank" : "vehicle/bracken";
  const asset = b.model(name, M.CAR_PAINT, bx, y0 + .22, bz, 1.82, 1.23, 4.6, cf.yaw, colour);
  if (!asset) b.put(MESH.CAR_BODY, M.CAR_PAINT, bx, y0 + .85, bz, 1.82, 1.2, 4.6, colour, .06, cf.yaw);
  for (const lx of [-0.84, 0.84]) for (const lz of [-1.42, 1.38]) {
    const [wx, wz] = at(lx, lz);
    if (asset && b.model(name + "/wheel", M.RUBBER, wx, y0, wz, .24, .66, .66, cf.yaw + (lx < 0 ? Math.PI : 0))) continue;
    b.put(MESH.CYLINDER, M.RUBBER, wx, y0 + 0.33, wz, 0.66, 0.23, 0.66, rgb(20, 20, 22), 0, cf.yaw, 0, Math.PI / 2, 0);
    const accents = b.n;
    const side = Math.sign(lx);
    const [rx, rz] = at(lx + side * .115, lz);
    b.put(MESH.CYLINDER, M.METAL, rx, y0 + .33, rz, .37, .035, .37, rgb(100, 99, 92), 0, cf.yaw, 0, Math.PI / 2, 0);
    b.put(MESH.CYLINDER, M.METAL, rx, y0 + .33, rz, .12, .06, .12, rgb(49, 50, 48), 0, cf.yaw, 0, Math.PI / 2, 0);
    if (bx !== REVIEW_CAR_X || b.cx !== 0 || b.cz !== 0) b.optionalSince(accents, 2);
  }
  if (!asset) for (const lx of [-0.62, 0.62]) {
    const [hx, hz] = at(lx, -2.24);
    b.put(MESH.BOX, M.GLASS, hx, y0 + 0.78, hz, 0.34, 0.14, 0.06, rgb(255, 250, 230), lit ? 5 : 0.1, cf.yaw, 0, 0, 0);
    const [tx, tz] = at(lx, 2.24);
    b.put(MESH.BOX, M.GLASS, tx, y0 + 0.82, tz, 0.34, 0.12, 0.06, rgb(255, 20, 20), lit ? 1.5 : 0.35, cf.yaw, 0, 0, 0);
  }
  b.colBox(bx, y0 + .75, bz, .96, .75, 2.30, cf.yaw);
}

// ---- building pieces ---------------------------------------------------------------------------------------------------

function ac(b: ChunkBuilder, f: Frame, u: number, y: number, v: number, rng: Rng): void {
  b.fbox(f, M.METAL, u, y, v, 0.9, 0.55, 0.55, rgb(150 + rng.int(0, 40), 152 + rng.int(0, 30), 150));
  b.fbox(f, M.METAL, u, y, v + 0.28, 0.7, 0.4, 0.04, DARK);
}

/** Zig-zag fire escape on a wall. f is the wall's frame; u is the centre of the platforms. */
function fireEscape(b: ChunkBuilder, f: Frame, u: number, storeys: number, tint: number): void {
  const floors = Math.min(storeys - 1, 5);
  for (let s = 1; s <= floors; s++) {
    const y = GROUND_H + (s - 1) * STOREY;
    b.fbox(f, M.METAL, u, y - 0.04, 0.8, 2.4, 0.08, 1.6, tint);
    b.fbox(f, M.METAL, u, y + 0.95, 1.57, 2.4, 0.05, 0.05, tint);
    b.fbox(f, M.METAL, u - 1.18, y + 0.95, 0.8, 0.05, 0.05, 1.6, tint);
    b.fbox(f, M.METAL, u + 1.18, y + 0.95, 0.8, 0.05, 0.05, 1.6, tint);
    if (s >= 2) {
      const dir = s % 2 ? 1 : -1;
      b.fbox(f, M.METAL, u + dir * 0.0, y - STOREY / 2, 1.9, 3.7, 0.08, 0.7, tint, 0, 0, 0, dir * 0.9);
    }
  }
  b.fbox(f, M.METAL, u, GROUND_H - 1.2, 1.9, 0.6, 2.4, 0.06, tint, 0, 0, 0, 0.12);
}

/** Lit or shuttered shopfront with fascia sign, awning, door. f is the face frame, wd its width. */
function shopfront(b: ChunkBuilder, f: Frame, wd: number, rng: Rng, main: boolean, hero: boolean, nearDiner: boolean): void {
  const sw = wd - 1.4, closed = rng.chance(0.22);
  const accent = pickTint(rng, PAINTS);
  b.fbox(f, M.PAINTED_METAL, 0, 3.75, 0.12, wd - 0.2, 0.9, 0.2, dim(accent, 0.7));
  if (closed) {
    b.fbox(f, M.METAL, 0, 2.15, 0.08, sw, 2.5, 0.08, rgb(84, 88, 92));
    for (let i = 0; i < 5; i++) b.fbox(f, M.METAL, -sw / 2 + (i + 0.5) * (sw / 5), 2.15, 0.14, 0.05, 2.5, 0.05, rgb(60, 62, 66));
  } else {
    const warm = pickTint(rng, WARM_GLASS);
    b.fbox(f, M.GLASS, 0, 2.2, 0.06, sw, 2.6, 0.06, warm, rng.range(0.9, 1.6));
    const n = Math.max(2, Math.round(sw / 2.4));
    for (let i = 0; i <= n; i++) b.fbox(f, M.PAINTED_METAL, -sw / 2 + (i * sw) / n, 2.2, 0.1, 0.1, 2.7, 0.1, dim(accent, 0.55));
    const du = (rng.chance(0.5) ? 1 : -1) * (sw / 2 - 0.9);
    b.fbox(f, M.PAINTED_METAL, du, 1.2, 0.12, 1.0, 2.2, 0.06, dim(accent, 0.5));
    b.fbox(f, M.GLASS, du, 1.5, 0.16, 0.7, 1.4, 0.03, warm, 1.3);
  }
  const name = rng.pick(SHOP_NAMES), ni = rng.int(0, NEON.length);
  if (hero && !nearDiner && !closed) {
    b.ftext(f, name, 0, 3.75, .26, Math.min(.54, (wd - 1) / (name.length * .71)), NEON[ni], 3.8, .045);
    if (b.lightsFor(P) < LIGHT_CAP - 6) b.light(f.x(0, 1.4), 3.4, f.z(0, 1.4), 9, NEON_RGB[ni][0], NEON_RGB[ni][1], NEON_RGB[ni][2], 14);
  } else if (main) {
    b.fbox(f, M.SIGN, 0, 3.77, .235, Math.min(3.8, wd - .5), .48, .045, rgb(92, 80, 63));
    const letters = b.n;
    b.ftext(f, name, 0, 3.77, .265, .29, rgb(180, 167, 132), .05, .032, M.SIGN);
    b.optionalSince(letters, 1);
  }
  if (!hero && !closed && b.lightsFor(P) < LIGHT_CAP - 6) {
    b.light(f.x(0, 0.8), 2.4, f.z(0, 0.8), 8, 1, 0.78, 0.5, 14);
  }
  if (main && rng.chance(0.65)) {
    const a = rng.chance(0.5) ? PAINTS[rng.int(0, PAINTS.length)] : rgb(150, 30, 30);
    const k = 4, pw = (wd - 1) / k;
    for (let i = 0; i < k; i++) b.fbox(f, M.CLOTH, -(wd - 1) / 2 + (i + 0.5) * pw, 3.3, 0.95, pw, 0.05, 1.5, i % 2 ? dim(a, 0.55) : a, 0, 0, 0.3);
  }
}

function stoop(b: ChunkBuilder, f: Frame, wd: number, rng: Rng): void {
  const u = rng.range(-wd / 4, wd / 4), door = pickTint(rng, PAINTS);
  b.fbox(f, M.PAINTED_METAL, u, 1.35, 0.1, 1.3, 2.5, 0.12, dim(door, 0.6));
  b.fbox(f, M.CONCRETE, u, 0.075, 0.65, 2.0, 0.15, 1.1, rgb(100, 100, 104));
  b.fbox(f, M.CONCRETE, u, 0.2, 0.35, 1.8, 0.1, 0.5, rgb(104, 104, 108));
  b.fbox(f, M.METAL, u - 1.0, 0.7, 0.7, 0.05, 0.9, 1.3, DARK);
  b.fbox(f, M.METAL, u + 1.0, 0.7, 0.7, 0.05, 0.9, 1.3, DARK);
  b.fsph(f, M.NEON, u + 0.95, 2.9, 0.25, 0.22, rgb(255, 200, 120), 3);
  b.fbox(f, M.SIGN, u + 0.95, 2.3, 0.16, 0.2, 0.2, 0.03, rgb(200, 200, 190), 0.2);
}

function warehouseFront(b: ChunkBuilder, f: Frame, wd: number, rng: Rng): void {
  const dw = Math.min(5, wd - 3);
  b.fbox(f, M.METAL, -wd / 4, 1.7, 0.1, dw, 3.4, 0.12, rgb(110, 90, 60));
  for (let i = 0; i < 8; i++) b.fbox(f, M.METAL, -wd / 4, 0.4 + i * 0.4, 0.17, dw, 0.04, 0.03, rgb(70, 60, 44));
  b.fbox(f, M.PAINTED_METAL, wd / 4, 1.1, 0.1, 1.1, 2.2, 0.12, rgb(50, 70, 60));
  b.fbox(f, M.CONCRETE, -wd / 4, 0.55, 1.1, dw + 1, 1.1, 2.0, rgb(90, 90, 92));
  b.fsph(f, M.NEON, wd / 4, 2.9, 0.3, 0.25, rgb(255, 150, 70), 3.5);
  void rng;
}

function roofGear(b: ChunkBuilder, p: Plot, rng: Rng): void {
  const H = p.h, taken: number[] = [];
  const spot = (r: number): [number, number] | null => {
    for (let t = 0; t < 12; t++) {
      const x = rng.range(p.x0 + 1.6 + r, p.x1 - 1.6 - r), z = rng.range(p.z0 + 1.6 + r, p.z1 - 1.6 - r);
      if (x < p.x0 + 1.6 + r || z < p.z0 + 1.6 + r) return null;
      let ok = true;
      for (let i = 0; i < taken.length; i += 3) if (Math.hypot(x - taken[i], z - taken[i + 1]) < r + taken[i + 2] + 0.5) ok = false;
      if (ok) { taken.push(x, z, r); return [x, z]; }
    }
    return null;
  };
  const roofY = H + 0.05;
  let q = spot(1.5);
  if (q && rng.chance(0.55)) {
    b.ext(M.CONCRETE, q[0] - 1.4, roofY, q[1] - 1.3, q[0] + 1.4, roofY + 2.3, q[1] + 1.3, rgb(100, 98, 94));
    b.ext(M.PAINTED_METAL, q[0] - 0.4, roofY, q[1] + 1.3, q[0] + 0.4, roofY + 2.0, q[1] + 1.36, rgb(60, 70, 64));
  }
  q = spot(1.5);
  if (q && p.storeys >= 4 && rng.chance(0.4)) {
    const [x, z] = q;
    for (const dx of [-0.9, 0.9]) for (const dz of [-0.9, 0.9]) b.box(M.METAL, x + dx, roofY + 1.0, z + dz, 0.16, 2.0, 0.16, STEEL);
    b.ext(M.METAL, x - 1.2, roofY + 2.0, z - 1.2, x + 1.2, roofY + 2.15, z + 1.2, STEEL);
    b.cyl(M.PAINTED_METAL, x, roofY + 3.6, z, 2.4, 3.0, rgb(112, 84, 56));
    b.cyl(M.METAL, x, roofY + 5.22, z, 2.6, 0.25, RUST);
    b.cyl(M.METAL, x, roofY + 4.2, z, 2.5, 0.08, STEEL);
    b.cyl(M.METAL, x, roofY + 3.0, z, 2.5, 0.08, STEEL);
    b.cyl(M.METAL, x + 0.5, roofY + 5.9, z, 0.08, 1.2, STEEL);
  }
  const nac = rng.int(1, 4);
  for (let i = 0; i < nac; i++) {
    q = spot(0.9);
    if (!q) break;
    b.box(M.METAL, q[0], roofY + 0.5, q[1], 1.4, 1.0, 1.1, rgb(150, 154, 152));
    b.cyl(M.METAL, q[0], roofY + 1.04, q[1], 0.9, 0.08, DARK);
  }
  for (let i = 0; i < rng.int(0, 3); i++) {
    q = spot(0.4);
    if (!q) break;
    b.cyl(M.METAL, q[0], roofY + 0.6, q[1], 0.45, 1.2, GREY);
    b.cyl(M.METAL, q[0], roofY + 1.25, q[1], 0.7, 0.1, DARK);
  }
  q = spot(0.5);
  if (q && rng.chance(0.6)) {
    const h = rng.range(3, 7);
    b.cyl(M.METAL, q[0], roofY + h / 2, q[1], 0.07, h, DARK);
    b.box(M.METAL, q[0], roofY + h * 0.8, q[1], 1.4, 0.04, 0.04, DARK);
    b.box(M.METAL, q[0], roofY + h * 0.6, q[1], 1.0, 0.04, 0.04, DARK);
    if (rng.chance(0.4)) b.put(MESH.SPHERE, M.METAL, q[0] + 0.5, roofY + 1.6, q[1], 1.1, 0.3, 1.1, rgb(180, 180, 176), 0, 0, 0.5, 0.3);
  }
  q = spot(0.6);
  if (q && rng.chance(0.3)) b.ext(M.BRICK, q[0] - 0.4, roofY, q[1] - 0.4, q[0] + 0.4, roofY + 2.4, q[1] + 0.4, rgb(110, 60, 46));
}

function streetFace(b: ChunkBuilder, p: Plot, plan: BlockPlan, face: number, rng: Rng, tint: number): void {
  const { f, wd } = faceFrame(p, face);
  const H = p.h, main = face === p.face, side = face === 1 || face === 3;
  const hero = plan.plots.find((plot) => plot.face === face && plot.kind === "shop") === p;
  const nearDiner = plan.diner !== null && face === plan.diner.face;
  const tw = side ? wd - 1.0 : wd;
  const trim = dim(tint, 1.4);
  b.fbox(f, M.BRICK, 0, 0.45, 0.04, tw, 0.9, 0.12, dim(tint, 0.6));
  for (let s = 3; GROUND_H + (s - 1) * STOREY < H - 1.5; s += 3) b.fbox(f, M.CONCRETE, 0, GROUND_H + (s - 1) * STOREY - 0.12, 0.12, tw, 0.22, 0.34, trim);
  b.fbox(f, M.CONCRETE, 0, H - 0.35, 0.2, tw, 0.7, 0.46, trim);
  if (p.kind === "shop" && wd >= 6) shopfront(b, f, wd, rng, main, hero, nearDiner);
  else if (p.kind === "warehouse") warehouseFront(b, f, wd, rng);
  else stoop(b, f, wd, rng);
  // Masonry stands proud of the window plane, and the sills throw shadows when viewed from below.
  const bayCount = Math.max(2, Math.round(tw / 3.25));
  const bayWidth = (tw - .42) / bayCount;
  const deep = (p.seed & 1) === 0 || nearDiner;
  const y1 = H - .72;
  const pilasters = b.n;
  for (let i = 0; i <= bayCount; i++) {
    const x = (i - bayCount / 2) * bayWidth;
    b.fbox(f, deep ? M.BRICK : M.CONCRETE, x, (y1 + 4.2) / 2, .10, deep ? .33 : .19, y1 - 4.2, deep ? .31 : .23, dim(tint, i % 2 === 0 ? .93 : 1.08));
  }
  if (!deep) b.optionalSince(pilasters, 5);
  for (let floor = 1; floor < p.storeys; floor += deep ? 1 : 2) {
    const sill = b.n;
    const y = GROUND_H + (floor - 1) * STOREY + .64;
    const offset = deep ? .08 : 0;
    b.fbox(f, M.CONCRETE, 0, y, .115 + offset, tw - .42, .12, .24 + offset, dim(trim, floor % 3 === 1 ? .92 : .72));
    if (floor > 2 && floor % 3 !== 1) b.optionalSince(sill, 4);
  }
  if (nearDiner && p.x0 > plan.diner!.x1) {
    fireEscape(b, f, .18 * wd, p.storeys, rgb(54, 50, 43));
    b.fcyl(f, M.METAL, -wd * .38, H * .5, .29, .18, H, rgb(88, 65, 45));
  }
  const nac = rng.int(1, 4), airCon = b.n;
  for (let i = 0; i < nac; i++) ac(b, f, rng.range(-wd / 2 + 1.5, wd / 2 - 1.5), GROUND_H + STOREY * rng.int(0, Math.max(1, p.storeys - 2)) + 1.5, 0.3, rng);
  if (!nearDiner || (p.seed % 3) !== 0) b.optionalSince(airCon, 3);
  b.fcyl(f, M.METAL, (rng.chance(0.5) ? 1 : -1) * (wd / 2 - 0.35), H / 2, 0.1, 0.12, H, GREY);
  const escape = b.n;
  if (p.storeys >= 5 && p.kind !== "warehouse" && rng.chance(main ? 0.15 : 0.2)) fireEscape(b, f, rng.range(-wd / 4, wd / 4), p.storeys, rgb(46, 48, 52));
  b.optionalSince(escape, 4);
  // A vertical blade sign high on the corner, the strongest silhouette on the street.
  if (hero && !nearDiner && (p.seed % 5 === 0) && p.storeys >= 4) {
    const word = rng.pick(["HOTEL", "BAR", "MOTEL", "CLUB", "CAFE"]), ci = rng.int(0, NEON.length), su = rng.chance(0.5) ? wd / 2 - 0.6 : -wd / 2 + 0.6;
    const y0 = 8.4, len = word.length;
    b.fbox(f, M.SIGN, su, y0 + (len * 0.7) / 2, 0.8, 0.12, len * 0.75 + 0.4, 1.2, rgb(20, 18, 22));
    for (let i = 0; i < len; i++) {
      for (const sgn of [-1, 1]) b.ftext(f, word[i], su + sgn * 0.08, y0 + (len - 1 - i) * 0.72 + 0.4, 0.8, 0.58, NEON[ci], 5.5, 0.05, M.NEON, sgn * Math.PI / 2);
    }
    b.fbox(f, M.METAL, su, y0 + len * 0.75 + 0.4, 0.4, 0.06, 0.06, 0.8, DARK);
    if (b.lightsFor(P) < LIGHT_CAP - 4) b.light(f.x(su, 1.2), y0 + 1.5, f.z(su, 1.2), 11, NEON_RGB[ci][0], NEON_RGB[ci][1], NEON_RGB[ci][2], 18, 0.12);
  }
}

function sideFace(b: ChunkBuilder, p: Plot, face: number, rng: Rng, alley: boolean, home = false): void {
  const { f, wd } = faceFrame(p, face);
  const H = p.h;
  const upper = b.n;
  if (p.storeys >= 4 && rng.chance(alley ? 0.75 : 0.15)) fireEscape(b, f, rng.range(-wd / 4, wd / 4), p.storeys, rgb(50, 46, 44));
  if (!home) b.optionalSince(upper, alley ? 3 : 1);
  for (let i = 0; i < rng.int(1, 4); i++) ac(b, f, rng.range(-wd / 2 + 1.2, wd / 2 - 1.2), GROUND_H + STOREY * rng.int(0, Math.max(1, p.storeys - 1)) + 1.5, 0.3, rng);
  b.fcyl(f, M.METAL, rng.range(-wd / 2 + 0.5, wd / 2 - 0.5), H / 2, 0.12, 0.14, H, GREY);
  if (alley) {
    if (home) b.fbox(f, M.BRICK, 0, 2.4, .025, wd - .025, 4.8, .08, rgb(103, 53, 41));
    const u = rng.range(-wd / 3, wd / 3);
    b.fbox(f, M.PAINTED_METAL, u, 1.1, 0.06, 1.0, 2.2, 0.1, rgb(60, 66, 62));
    if (!home) b.fsph(f, M.NEON, u, 2.6, 0.2, 0.2, rgb(255, 190, 110), 3.5);
    for (let i = 0; i < 2; i++) b.fcylU(f, M.METAL, u + 0.0, 1.6 + i * 0.5, 0.25 + i * 0.1, 0.1, wd * 0.8, GREY);
  }
}

// ---- plots -------------------------------------------------------------------------------------------------------------

export function dressPlotPresent(b: ChunkBuilder, p: Plot, plan: BlockPlan, rng: Rng): void {
  if (p.kind === "diner") {
    b.era = BOTH; dinerShell(b, p);
    b.era = P; dinerPresent(b, p);
    return;
  }
  if (p.kind === "lot") { lot2026(b, p, rng); return; }
  const H = p.h;
  const tint = rng.chance(0.65) ? pickTint(rng, BRICKS) : pickTint(rng, PLASTERS);
  b.ext(M.FACADE_OLD, p.x0, 0, p.z0, p.x1, H, p.z1, tint, .25);
  for (let face = 0; face < 4; face++) {
    const kind = sideKind(plan, p, face);
    if (kind === "street") streetFace(b, p, plan, face, rng, tint);
    else if (kind === "alley") sideFace(b, p, face, rng, true, plan.diner !== null);
    else if (kind === "yard") { if (rng.chance(0.4)) sideFace(b, p, face, rng, false); }
  }
  // Roof: parapet on four sides (no overlaps), tar deck inside, then the clutter.
  const t = 0.3, ph = 0.9, c = dim(tint, 0.8);
  b.ext(M.CONCRETE, p.x0, H, p.z0, p.x1, H + ph, p.z0 + t, c);
  b.ext(M.CONCRETE, p.x0, H, p.z1 - t, p.x1, H + ph, p.z1, c);
  b.ext(M.CONCRETE, p.x0, H, p.z0 + t, p.x0 + t, H + ph, p.z1 - t, c);
  b.ext(M.CONCRETE, p.x1 - t, H, p.z0 + t, p.x1, H + ph, p.z1 - t, c);
  b.ext(M.ASPHALT, p.x0 + t, H, p.z0 + t, p.x1 - t, H + 0.05, p.z1 - t, rgb(34, 34, 38));
  const gear = b.n;
  if (plan.diner || (p.seed % 4) !== 0) roofGear(b, p, rng);
  b.optionalSince(gear, 0);
}

function lot2026(b: ChunkBuilder, p: Plot, rng: Rng): void {
  // Vacant lot: chain-link fence, a billboard on its rear, rubble, maybe a wreck. Fence and wreck block people; the lot is otherwise open.
  const { f, wd, dp } = faceFrame(p, p.face);
  const fence = rgb(80, 84, 88);
  b.fbox(f, M.METAL, 0, 1.1, 0.1, wd, 2.2, 0.03, fence);
  b.fbox(f, M.METAL, 0, 2.2, 0.1, wd, 0.06, 0.06, DARK);
  b.fbox(f, M.METAL, wd / 2 - 0.05, 1.1, -dp / 2, 0.03, 2.2, dp, fence);
  b.fbox(f, M.METAL, -wd / 2 + 0.05, 1.1, -dp / 2, 0.03, 2.2, dp, fence);
  for (let i = 0; i <= Math.floor(wd / 3); i++) b.fcyl(f, M.METAL, -wd / 2 + i * (wd / Math.floor(wd / 3)), 1.15, 0.12, 0.1, 2.3, DARK);
  b.colBox(f.x(0, 0.1), 1.1, f.z(0, 0.1), wd / 2, 1.1, 0.1, f.yaw, P);
  b.colBox(f.x(wd / 2, -dp / 2), 1.1, f.z(wd / 2, -dp / 2), 0.1, 1.1, dp / 2, f.yaw, P);
  b.colBox(f.x(-wd / 2, -dp / 2), 1.1, f.z(-wd / 2, -dp / 2), 0.1, 1.1, dp / 2, f.yaw, P);
  b.fcyl(f, M.METAL, -2, 3.5, -dp + 1.2, 0.35, 7, DARK);
  b.fcyl(f, M.METAL, 2, 3.5, -dp + 1.2, 0.35, 7, DARK);
  b.fbox(f, M.SIGN, 0, 7.8, -dp + 1.0, 7.5, 3.2, 0.25, rgb(20, 18, 24));
  b.fbox(f, M.SIGN, 0, 7.8, -dp + 1.15, 7.1, 2.8, 0.04, rgb(230, 80, 60), 1.4);
  b.ftext(f, "BUY", 0, 7.8, -dp + 1.22, 1.8, rgb(255, 240, 220), 4, 0.1);
  b.colCyl(f.x(-2, -dp + 1.2), 3.5, f.z(-2, -dp + 1.2), 0.25, 3.5);
  b.colCyl(f.x(2, -dp + 1.2), 3.5, f.z(2, -dp + 1.2), 0.25, 3.5);
  if (b.lightsFor(P) < LIGHT_CAP - 4) b.light(f.x(0, -dp + 3), 6, f.z(0, -dp + 3), 12, 1, 0.5, 0.4, 14);
  for (let i = 0; i < 7; i++) {
    const u = rng.range(-wd / 2 + 1, wd / 2 - 1), v = -rng.range(2, dp - 3);
    b.fbox(f, rng.chance(0.5) ? M.CONCRETE : M.BRICK, u, 0.2, v, rng.range(0.5, 1.4), rng.range(0.3, 0.8), rng.range(0.5, 1.2), rgb(90, 80, 74), 0, rng.range(0, 3));
  }
  b.fcyl(f, M.METAL, 3, 0.45, -dp / 2, 0.6, 0.9, RUST);
  b.fcyl(f, M.METAL, 3.7, 0.45, -dp / 2 + 0.2, 0.6, 0.9, rgb(40, 70, 90));
  if (rng.chance(0.5)) car2026(b, f, -wd / 4, -dp / 2, rng.range(-0.3, 0.3), 0, rgb(70, 50, 40), false);
}

// ---- yards and alleys -----------------------------------------------------------------------------------------------------

export function yardPresent(b: ChunkBuilder, plan: BlockPlan, rng: Rng): void {
  const y = plan.yard, al = plan.alley;
  const clear = (x: number, m = 2.1): boolean => !al || Math.abs(x - al.x) > m;
  const hasCore = plan.plots.some((p) => p.kind === "core");
  if (!hasCore && y.x1 - y.x0 > 4 && y.z1 - y.z0 > 4) {
    const n = rng.int(3, 7);
    for (let i = 0; i < n; i++) {
      const x = rng.range(y.x0 + 1.2, y.x1 - 1.2), z = rng.range(y.z0 + 1.2, y.z1 - 1.2);
      if (!clear(x)) continue;
      const kind = rng.int(0, 5), yaw = rng.range(0, Math.PI);
      if (kind <= 1) {
        const col = rng.chance(0.5) ? rgb(30, 80, 56) : rgb(40, 60, 110);
        b.box(M.PAINTED_METAL, x, 0.6, z, 2.0, 1.2, 1.1, col, 0, yaw);
        b.box(M.PAINTED_METAL, x, 1.25, z, 2.05, 0.1, 1.15, dim(col, 0.7), 0, yaw);
        b.colBox(x, 0.65, z, 1.0, 0.65, 0.55, yaw);
      } else if (kind === 2) {
        b.cyl(M.METAL, x, 0.5, z, 0.62, 1.0, rng.chance(0.5) ? RUST : rgb(40, 70, 90));
        b.cyl(M.METAL, x + 0.7, 0.5, z + 0.1, 0.62, 1.0, rgb(60, 60, 64));
        b.colCyl(x, 0.5, z, 0.5, 0.5);
      } else if (kind === 3) {
        b.box(M.CONCRETE, x, 0.4, z, 1.2, 0.8, 1.2, rgb(120, 96, 64), 0, yaw);
        b.box(M.CONCRETE, x + 0.3, 1.0, z - 0.2, 0.9, 0.5, 0.9, rgb(130, 104, 70), 0, yaw + 0.4);
        b.colBox(x, 0.5, z, 0.7, 0.5, 0.7, yaw);
      }
    }
    if (rng.chance(0.35)) {
      const x = (y.x0 + y.x1) / 2 + (al ? (al.x > (y.x0 + y.x1) / 2 ? -3 : 3) : 0), z = (y.z0 + y.z1) / 2;
      if (clear(x, 4.2)) car2026(b, new Frame(x, z, 0), 0, 0, rng.range(-1, 1), 0.02, pickTint(rng, CAR_COLOURS), false);
    }
  }
  if (al) {
    const x0 = al.x - al.w / 2, x1 = al.x + al.w / 2, w = al.w;
    for (const dz of [0.28, 0.5, 0.72]) {
      const z = al.z0 + (al.z1 - al.z0) * dz + rng.range(-2, 2), yy = rng.range(5.2, 8.5);
      b.cable(x0, yy, z, x1, yy + rng.range(-0.3, 0.3), z, 0.55, 5, 0.03);
      if (rng.chance(0.6)) {
        for (let i = 0; i < 3; i++) {
          const t = 0.25 + i * 0.25, cx2 = x0 + w * t;
          b.box(M.CLOTH, cx2, yy - 0.55 - 0.55 * 4 * t * (1 - t) / 1.0, z, 0.55, 0.7, 0.04, pickTint(rng, PAINTS));
        }
      }
    }
    if (plan.diner) {
      const z = al.z0 + 7.4, x = x0 + .43;
      const rear = plan.diner.z1;
      for (const [x, first] of [[x0 - .19, rear], [x1 + .18, plan.plots.find((p) => p.alleyW && p.face === 0)!.z1]]) {
        const last = plan.plots.find((p) => p.face === 2 && (x < al.x ? p.alleyE : p.alleyW))!.z0;
        if (last <= first) continue;
        b.ext(M.BRICK, x - .16, 0, first, x + .16, 4.7, last, rgb(92, 53, 43));
        b.colExt(x - .16, 0, first, x + .16, 4.7, last);
        b.ext(M.CONCRETE, x - .22, 4.70, first, x + .22, 4.86, last, rgb(80, 73, 62));
      }
      b.box(M.BRICK, x0 - .13, 1.68, z, .57, 3.35, 2.6, rgb(93, 51, 40));
      b.put(MESH.BEVEL_BOX, M.METAL, x0 + .17, 1.13, z, .12, 2.16, 1.1, rgb(55, 58, 49));
      b.box(M.METAL, x0 + .34, 2.65, z, .72, .14, 1.08, rgb(57, 47, 44));
      b.put(MESH.BEVEL_BOX, M.NEON, x, 2.56, z, .44, .135, .76, rgb(255, 71, 42), 4);
      b.light(x + .2, 2.51, z, 12, 1, .095, .042, 56, .05);
      b.cyl(M.METAL, x0 + .12, 4.15, z + .7, .14, 3.1, GREY);
      b.box(M.PAINTED_METAL, x0 + .28, 1.52, z - .82, .04, .38, .28, rgb(164, 130, 94));
      b.colBox(x0 + .1, 1.67, z, .24, 1.67, 1.3);
      b.cyl(M.METAL, x1 - .13, 2.4, z - 1.2, .15, 4.8, rgb(87, 69, 59));
      b.box(M.METAL, x1 - .21, 2.92, z + 2.8, .165, .155, 9.3, rgb(66, 58, 50));
      for (let i = 0; i < 4; i++) b.put(MESH.CYLINDER, M.METAL, al.x + (i % 2 ? .25 : -.75), .039 + i * .0004,
        z - 4.2 + i * 2.15, .68 + i * .19, .012, 1.25 + i * .65, rgb(18, 20, 21), 0, i * .33, 0, 0, 0);
    }
    // One hanging bulb mid-alley: warm, swinging a little (flicker), the alley's own pool of light.
    const bz = al.z0 + (al.z1 - al.z0) * 0.4;
    b.sph(M.NEON, al.x, 4.4, bz, 0.22, rgb(255, 210, 140), 5);
    b.cable(x0, 5.6, bz, al.x, 4.55, bz, 0.1, 2, 0.03);
    if (b.lightsFor(P) < LIGHT_CAP) b.light(al.x, 4.2, bz, 9, 1, .66, .34, plan.diner ? 5 : 21, .15);
    // Dumpster and crates along the alley wall, kept clear of the walk line.
    const dz = al.z0 + (al.z1 - al.z0) * (0.55 + 0.1 * rng.next());
    if (!b.model("prop/dumpster", M.PAINTED_METAL, x0 + .8, 0, dz, 1.2, 1.3, 2.0, 0)) {
      b.box(M.PAINTED_METAL, x0 + .8, .6, dz, 1.2, 1.2, 2.0, rgb(36, 74, 60));
      b.box(M.PAINTED_METAL, x0 + .8, 1.25, dz, 1.25, .1, 2.05, rgb(26, 52, 42));
    }
    b.colBox(x0 + 0.8, 0.65, dz, 0.6, 0.65, 1.0);
    b.box(M.CONCRETE, x1 - 0.6, 0.35, dz - 4, 1.0, 0.7, 1.0, rgb(120, 96, 64), 0, 0.2);
    b.colBox(x1 - 0.6, 0.4, dz - 4, 0.55, 0.4, 0.55);
    b.cyl(M.METAL, al.x + 0.0, 0.02, al.z0 + (al.z1 - al.z0) * 0.65, 0.9, 0.04, rgb(60, 62, 66));
  }
}

// ---- road arms --------------------------------------------------------------------------------------------------------------

interface Lamp { u: number; s: number }

export function armPresent(b: ChunkBuilder, arm: Arm, rng: Rng, seed: number): void {
  void seed;
  const { f, u0, u1, hw } = arm;
  const L = u1 - u0;
  if (L < 14) return;
  const gy = -KERB;
  const lamps: Lamp[] = [];
  const arrival = b.cx === 0 && b.cz === 0 && arm.axis === 0;
  function lamp(u: number, s: number): void {
    const v = s * (hw + .65), yaw = f.yaw + (s < 0 ? Math.PI : 0);
    const hasPackLamp = b.model("prop/lamp", M.PAINTED_METAL, f.x(u, v - s * .79), 0, f.z(u, v - s * .79), .34, 7.12, 1.89, yaw);
    if (!hasPackLamp) {
      b.fcyl(f, M.METAL, u, .25, v, .34, .5, rgb(30, 32, 36));
      b.fcyl(f, M.METAL, u, 3.6, v, .17, 7.2, rgb(36, 38, 42));
      b.fbox(f, M.METAL, u, 7.05, v - s * .9, .1, .1, 1.9, rgb(36, 38, 42));
      b.fbox(f, M.METAL, u, 6.98, v - s * 1.85, .34, .12, .8, rgb(30, 30, 34));
      b.fbox(f, M.NEON, u, 6.9, v - s * 1.85, .26, .02, .62, rgb(244, 175, 99), 3.1);
    }
    b.colCyl(f.x(u, v), 1.8, f.z(u, v), .20, 1.8);
    b.spot(f.x(u, v - s * 1.72), 6.86, f.z(u, v - s * 1.72), 17, 1, .60, .28, 70, .52, .02);
    lamps.push({ u, s });
  }
  if (arrival) lamp(REVIEW_LAMP_X, 1);
  for (const s of [1, -1]) {
    for (let u = u0 + 9 + (s > 0 ? 0 : 11) + rng.range(-1.5, 1.5); u < u1 - 7; u += 22) {
      if (arrival && Math.abs(u - REVIEW_LAMP_X) < 11) continue;
      if (arrival && s < 0 && u > 31 && u < 49) continue;
      lamp(u, s);
    }
  }
  lamps.sort((a, c) => a.u - c.u);
  const top = (l: Lamp): [number, number] => [f.x(l.u, l.s * (hw + 0.65)), f.z(l.u, l.s * (hw + 0.65))];
  for (let i = 0; i + 1 < lamps.length; i++) {
    const a = lamps[i], c = lamps[i + 1];
    const [ax, az] = top(a), [cx2, cz2] = top(c);
    const cable = b.n;
    b.cable(ax, 7, az, cx2, 7, cz2, .6, 3);
    if (!arrival) b.optionalSince(cable, 3);
  }
  // The diner remains unobstructed, with one sedan in the neighbouring sodium pool.
  if (arrival) {
    car2026(b, f, REVIEW_CAR_X, hw - 1.2, Math.PI / 2, gy, rgb(102, 26, 22), false);
    car2026(b, f, 46.6, -hw + 1.18, -Math.PI / 2, gy, rgb(38, 55, 49), false);
  }
  // Parked cars, kerbside, in 5.6 m slots.
  for (const s of [1, -1]) {
    if (hw < 4 && s < 0) continue;
    const dyaw = (s > 0) === rng.chance(0.9) ? -Math.PI / 2 : Math.PI / 2;
    for (let u = u0 + 7.5; u + 5.6 < u1 - 6; u += 5.6) {
      if (!rng.chance(.34)) continue;
      const lit = rng.chance(0.06);
      const uu = u + 2.4 + rng.range(-0.3, 0.3);
      if (arrival && (s > 0 ? uu < 46 : uu > 31 && uu < 49)) continue;
      car2026(b, f, uu, s * (hw - 1.15), dyaw + rng.range(-0.03, 0.03), gy, pickTint(rng, CAR_COLOURS), lit);
      if (lit && b.lightsFor(P) < LIGHT_CAP) {
        const hx = f.x(uu + (dyaw < 0 ? 2.6 : -2.6), s * (hw - 1.15)), hz = f.z(uu + (dyaw < 0 ? 2.6 : -2.6), s * (hw - 1.15));
        b.light(hx, 0.8, hz, 9, 1, 0.95, 0.8, 18);
      }
    }
  }
  // Pavement furniture on both sides.
  for (const s of [1, -1]) {
    const v = (d: number): number => s * (hw + d);
    const at = (): number => rng.range(u0 + 6, u1 - 6);
    if (rng.chance(0.55)) {
      const u = at(), vv = v(0.75);
      if (!b.model("prop/hydrant", M.PAINTED_METAL, f.x(u, vv), 0, f.z(u, vv), .34, .82, .56, f.yaw)) {
        b.fcyl(f, M.PAINTED_METAL, u, 0.3, vv, 0.26, 0.6, rgb(190, 30, 30));
        b.fsph(f, M.PAINTED_METAL, u, 0.68, vv, 0.28, rgb(200, 36, 36));
        b.fcylV(f, M.PAINTED_METAL, u, 0.42, vv, 0.1, 0.5, rgb(170, 28, 28));
        b.fcyl(f, M.PAINTED_METAL, u, 0.04, vv, 0.34, 0.08, rgb(150, 24, 24));
      }
      b.colCyl(f.x(u, vv), 0.4, f.z(u, vv), 0.2, 0.4);
    }
    for (let k = 0; k < 2; k++) {
      if (!rng.chance(0.55)) continue;
      const u = at(), vv = v(3.0);
      if (!b.model("prop/bin", M.PAINTED_METAL, f.x(u, vv), 0, f.z(u, vv), .64, 1.08, .64, f.yaw)) {
        b.fcyl(f, M.PAINTED_METAL, u, .5, vv, .62, 1, rgb(40, 82, 58));
        b.fcyl(f, M.PAINTED_METAL, u, 1.03, vv, .68, .07, rgb(30, 60, 44));
      }
      b.colCyl(f.x(u, vv), 0.5, f.z(u, vv), 0.32, 0.5);

    }
    if (rng.chance(0.12)) {
      const u = at(), vv = v(2.9);
      b.fbox(f, M.PAINTED_METAL, u, 1.15, vv, 0.95, 2.3, 0.95, rgb(170, 28, 34));
      b.fbox(f, M.GLASS, u, 1.2, vv - s * 0.49, 0.7, 1.7, 0.03, rgb(200, 230, 240), 1.2);
      b.fbox(f, M.PAINTED_METAL, u, 2.38, vv, 1.05, 0.12, 1.05, rgb(170, 28, 34));
      b.colBox(f.x(u, vv), 1.15, f.z(u, vv), 0.5, 1.15, 0.5, f.yaw);
    }
    if (rng.chance(0.22)) {
      const u = at(), vv = v(2.9);
      b.fbox(f, M.PAINTED_METAL, u, 0.55, vv, 1.0, 1.1, 0.6, rgb(30, 70, 120));
      b.fbox(f, M.PAINTED_METAL, u, 1.2, vv, 1.1, 0.06, 0.85, rgb(30, 70, 120), 0, 0, 0.25 * s);
      b.colBox(f.x(u, vv), 0.6, f.z(u, vv), 0.55, 0.6, 0.35, f.yaw);
    }
    if (rng.chance(0.3)) {
      const u = at(), vv = v(0.5);
      b.fcyl(f, M.METAL, u, 0.6, vv, 0.07, 1.2, GREY);
      b.fbox(f, M.METAL, u, 1.3, vv, 0.2, 0.3, 0.14, rgb(90, 92, 98));
    }
    if (rng.chance(0.25)) {
      const u = at(), vv = v(0.95);
      b.fcyl(f, M.CLOTH, u, 1.4, vv, 0.22, 2.8, rgb(46, 34, 24));
      for (let i = 0; i < 3; i++) b.fsph(f, M.FOLIAGE, u + rng.range(-0.5, 0.5), 3.1 + rng.range(0, 0.8), vv + rng.range(-0.5, 0.5), rng.range(1.3, 2), rgb(36, 56, 34), 0);
      b.colCyl(f.x(u, vv), 1.4, f.z(u, vv), 0.18, 1.4);
    }
  }
  if (rng.chance(0.22) && b.lightsFor(P) < LIGHT_CAP) {
    const s = rng.chance(0.5) ? 1 : -1, u = rng.range(u0 + 12, u1 - 12), vv = s * (hw + 2.9);
    b.fbox(f, M.GLASS, u, 1.25, vv + s * 0.45, 3.0, 2.2, 0.05, rgb(160, 190, 200), 0.2);
    b.fbox(f, M.METAL, u, 2.45, vv, 3.2, 0.1, 1.1, DARK);
    b.fbox(f, M.SIGN, u + 1.9, 1.25, vv, 0.12, 1.9, 1.0, rgb(240, 120, 60), 1.8);
    b.fbox(f, M.METAL, u, 0.5, vv + s * 0.2, 2.2, 0.08, 0.4, STEEL);
    b.colBox(f.x(u, vv + s * 0.4), 0.8, f.z(u, vv + s * 0.4), 1.6, 0.8, 0.12, f.yaw);
    b.light(f.x(u, vv - s * 0.1), 2.2, f.z(u, vv - s * 0.1), 7, 1, 0.55, 0.3, 14);
  }
  // Street surface: manholes and puddles, which is where the neon will land.
  for (let i = 0; i < 2; i++) b.fcyl(f, M.METAL, rng.range(u0 + 8, u1 - 8), gy + 0.013, rng.range(-hw + 1, hw - 1), 0.8, 0.026, rgb(52, 54, 58));
  const np = rng.int(5, 10);
  for (let i = 0; i < np; i++) {
    const d = rng.range(1.2, 3.8);
    b.fcyl(f, M.METAL, rng.range(u0 + 6, u1 - 6), gy + .003 + i * .0003, rng.range(-hw + 1.2, hw - 1.2), d, .008, rgb(17, 19, 22));
  }
}
