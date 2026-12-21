// The street grid and the plots on it. Everything here is a pure function of (seed, integer coordinates), so a chunk can
// ask for the road line or the plan of any neighbouring block and get exactly what that neighbour would compute.
//
// One N-S road runs through every chunk column (x = roadX(i).c) and one E-W road through every row, 12 +- 1.5 m from the
// chunk's west/north edge. Roads differ in width, so blocks differ in size. A chunk "owns" the block to the south-east of
// its own crossing (cx, cz): the crossing itself, the two road arms leading away from it, and the block's buildings.
import { CHUNK_SIZE } from "../../shared/contract.ts";
import type { Frame } from "./builder.ts";
import { Rng, hashN, hf, valueNoise } from "./rng.ts";

export const PAVE = 3.5; // pavement width
export const KERB = 0.15; // pavement top is y = 0, road surface is y = -KERB
export const SLAB_T = 0.5;
export const GROUND_H = 4.2;
export const STOREY = 3.2;

/** A road arm in its own frame: u runs along the road from u0 to u1, v across it, 0 on the centre line. */
export interface Arm { f: Frame; u0: number; u1: number; hw: number; key: number; axis: 0 | 1 }
export interface Road { c: number; hw: number; kind: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Tier extends Rect { y0: number; y1: number }

export type PlotKind = "shop" | "flat" | "warehouse" | "diner" | "core" | "lot";
export interface Plot extends Rect {
  id: number;
  /** Outward face: 0 = -Z, 1 = +X, 2 = +Z, 3 = -X, -1 = inner (faces the yard only). */
  face: number;
  kind: PlotKind;
  storeys: number;
  /** 2026 height in metres. */
  h: number;
  /** 2226 tower, stacked boxes from the ground up. */
  tiers: Tier[];
  seed: number;
  /** Sides that touch the alley: [-X side, +X side]. */
  alleyW: boolean;
  alleyE: boolean;
}
export interface Alley { x: number; w: number; z0: number; z1: number }
export interface BlockPlan {
  cx: number;
  cz: number;
  seed: number;
  slab: Rect;
  lot: Rect;
  ring: Rect;
  plots: Plot[];
  alley: Alley | null;
  yard: Rect;
  dens: number;
  diner: Plot | null;
}

export function roadX(seed: number, i: number): Road { return road(seed, 1, i); }
export function roadZ(seed: number, i: number): Road { return road(seed, 2, i); }

function road(seed: number, axis: number, i: number): Road {
  const u = hf(seed, 0x20ad + axis, i);
  let kind = u < 0.18 ? 0 : u < 0.72 ? 1 : 2;
  let jit = (Math.floor(hf(seed, 0x30ad + axis, i) * 7) - 3) * 0.5;
  // The landmark's own streets are fixed: a wide avenue in front of the diner, streets either side of its block.
  if (axis === 2 && i === 0) { kind = 0; jit = 0; }
  if (axis === 1 && (i === 0 || i === 1)) { kind = 1; jit = 0; }
  const hw = kind === 0 ? 7 : kind === 1 ? 5 : 3.75;
  return { c: i * CHUNK_SIZE + 12 + jit, hw, kind };
}

/** What a plot's side looks onto: the street, the alley, the yard behind it, or a neighbour's party wall. */
export function sideKind(plan: BlockPlan, p: Plot, face: number): "street" | "alley" | "yard" | "party" {
  const l = plan.lot, e = 0.2;
  if (face === 0 && Math.abs(p.z0 - l.z0) < e) return "street";
  if (face === 1 && Math.abs(p.x1 - l.x1) < e) return "street";
  if (face === 2 && Math.abs(p.z1 - l.z1) < e) return "street";
  if (face === 3 && Math.abs(p.x0 - l.x0) < e) return "street";
  if (face === 3 && p.alleyW) return "alley";
  if (face === 1 && p.alleyE) return "alley";
  if (p.face < 0 || face === (p.face + 2) % 4) return "yard";
  return "party";
}

const cache = new Map<string, BlockPlan>();
export function clearPlanCache(): void { cache.clear(); }

export function planBlock(seed: number, cx: number, cz: number): BlockPlan {
  const key = seed + ":" + cx + ":" + cz;
  const hit = cache.get(key);
  if (hit) return hit;
  if (cache.size > 600) cache.clear();
  const plan = makePlan(seed, cx, cz);
  cache.set(key, plan);
  return plan;
}

function inset(r: Rect, d: number): Rect { return { x0: r.x0 + d, z0: r.z0 + d, x1: r.x1 - d, z1: r.z1 - d }; }

function splitRow(a: number, b: number, rng: Rng): number[] {
  const len = b - a;
  if (len < 7) return [];
  const n = Math.max(1, Math.min(Math.floor(len / 7), Math.round(len / 11.5)));
  const w: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = rng.range(0.7, 1.3); w.push(v); sum += v; }
  // Widths below 7 m would make unusable slivers, so push the minimum up and renormalise the rest.
  const out = [a];
  let x = a;
  for (let i = 0; i < n; i++) { x += (len * w[i]) / sum; out.push(i === n - 1 ? b : x); }
  return out;
}

function makeTiers(r: Rect, h: number, rng: Rng, flat: boolean): Tier[] {
  if (flat) return [{ ...r, y0: 0, y1: h }];
  const podium = Math.min(h * 0.4, rng.range(9, 15));
  const tiers: Tier[] = [{ ...r, y0: 0, y1: podium }];
  const n = rng.int(2, 5);
  const rest = h - podium;
  let ws = 0;
  const hs: number[] = [];
  for (let i = 0; i < n; i++) { const v = rng.range(0.6, 1.4); hs.push(v); ws += v; }
  let cur: Rect = r, y = podium;
  for (let i = 0; i < n; i++) {
    const dx = cur.x1 - cur.x0, dz = cur.z1 - cur.z0;
    // Asymmetric setbacks: each side moves in independently, so the silhouette leans and never repeats.
    const ix0 = rng.chance(0.55) ? rng.range(0.5, 0.2 * dx) : 0, ix1 = rng.chance(0.55) ? rng.range(0.5, 0.2 * dx) : 0;
    const iz0 = rng.chance(0.55) ? rng.range(0.5, 0.2 * dz) : 0, iz1 = rng.chance(0.55) ? rng.range(0.5, 0.2 * dz) : 0;
    let nx0 = cur.x0 + ix0, nx1 = cur.x1 - ix1, nz0 = cur.z0 + iz0, nz1 = cur.z1 - iz1;
    if (nx1 - nx0 < 6) { nx0 = cur.x0; nx1 = cur.x1; }
    if (nz1 - nz0 < 6) { nz0 = cur.z0; nz1 = cur.z1; }
    cur = { x0: nx0, x1: nx1, z0: nz0, z1: nz1 };
    const y1 = i === n - 1 ? h : y + (rest * hs[i]) / ws;
    tiers.push({ ...cur, y0: y, y1 });
    y = y1;
  }
  return tiers;
}

function makePlan(seed: number, cx: number, cz: number): BlockPlan {
  const rx0 = roadX(seed, cx), rx1 = roadX(seed, cx + 1), rz0 = roadZ(seed, cz), rz1 = roadZ(seed, cz + 1);
  const slab: Rect = { x0: rx0.c + rx0.hw, x1: rx1.c - rx1.hw, z0: rz0.c + rz0.hw, z1: rz1.c - rz1.hw };
  const ring = inset(slab, PAVE / 2);
  const lot = inset(slab, PAVE);
  const rng = new Rng(hashN(seed, 0xb10c, cx, cz));
  const home = cx === 0 && cz === 0;
  // Slowly varying "downtown-ness": tall neighbourhoods and low ones, with the landmark block kept human-scaled.
  const dens = home ? 0.25 : valueNoise(seed, 5, cx * 0.45 + 0.3, cz * 0.45 + 0.7);
  const W = lot.x1 - lot.x0, D = lot.z1 - lot.z0;

  let dn = rng.range(12, 17), ds = rng.range(12, 17), dw = rng.range(12, 16), de = rng.range(12, 16);
  if (dn + ds > D - 6) { const k = (D - 6) / (dn + ds); dn *= k; ds *= k; }
  if (dw + de > W - 6) { const k = (W - 6) / (dw + de); dw *= k; de *= k; }

  const plots: Plot[] = [];
  let id = 0;
  const addPlot = (r: Rect, face: number, kind: PlotKind, alleyW: boolean, alleyE: boolean): Plot => {
    const prng = new Rng(hashN(seed, 0xf107, cx, cz, id));
    let storeys = Math.max(4, Math.min(12, 4 + Math.floor(dens * 5) + prng.int(0, 4)));
    if (kind === "warehouse") storeys = prng.int(2, 4);
    if (kind === "diner") storeys = 1;
    if (kind === "lot") storeys = 0;
    const h = kind === "diner" ? 4.2 : kind === "lot" ? 0 : GROUND_H + (storeys - 1) * STOREY;
    let hF = Math.min(150, 40 + dens * 70 + prng.range(0, 45));
    if (kind === "warehouse") hF = prng.range(40, 60);
    if (kind === "core") hF = Math.min(150, hF + 25);
    if (home) hF = r.z0 === lot.z0 && kind !== "diner" ? Math.max(hF, alleyW ? 126 : 106) : Math.min(hF, 95);
    const flat = kind === "diner";
    const plot: Plot = {
      id: id++, ...r, face, kind, storeys, h, seed: prng.s, alleyW, alleyE,
      tiers: makeTiers(r, flat ? 4.2 : hF, prng, flat),
    };
    plots.push(plot);
    return plot;
  };
  const pickKind = (): PlotKind => {
    const u = rng.next();
    if (home) return u < 0.8 ? "shop" : "flat";
    if (u < 0.62) return "shop";
    if (u < 0.82) return "flat";
    if (u < 0.92) return dens < 0.5 ? "warehouse" : "flat";
    return "lot";
  };

  // Alley: only if the yard is wide enough to leave a clear lane between the side columns.
  let alley: Alley | null = null;
  const aMin = lot.x0 + dw + 3.5, aMax = lot.x1 - de - 3.5;
  if (home || (aMax > aMin && rng.chance(0.45))) {
    const ax = home ? Math.min(aMax, lot.x0 + 26.5) : rng.range(aMin, aMax);
    alley = { x: ax, w: home ? 3.8 : 6, z0: lot.z0, z1: lot.z1 };
  }
  const rowSegs = (z0: number, z1: number, face: number, diner: boolean): void => {
    const segs: [number, number][] = alley ? [[lot.x0, alley.x - alley.w / 2], [alley.x + alley.w / 2, lot.x1]] : [[lot.x0, lot.x1]];
    segs.forEach(([a, b], si) => {
      const westOfAlley = !!alley && si === 0;
      if (diner && westOfAlley) {
        // The landmark: 14 m of diner against the alley, whatever fits to its west.
        const dw2 = Math.min(14, b - a - 7);
        const dx0 = b - dw2;
        const dz1 = face === 0 ? z0 + 9 : z1;
        const dz0 = face === 0 ? z0 : z1 - 9;
        addPlot({ x0: dx0 + 0.12, x1: b, z0: dz0, z1: dz1 }, face, "diner", false, true);
        const cuts = splitRow(a, dx0, rng);
        for (let i = 0; i + 1 < cuts.length; i++) addPlot({ x0: cuts[i] + 0.12, x1: cuts[i + 1] - 0.12, z0, z1 }, face, pickKind(), false, false);
        return;
      }
      const cuts = splitRow(a, b, rng);
      for (let i = 0; i + 1 < cuts.length; i++) {
        addPlot({ x0: cuts[i] + 0.12, x1: cuts[i + 1] - 0.12, z0, z1 }, face, pickKind(), i === 0 && !westOfAlley && !!alley, i === cuts.length - 2 && westOfAlley);
      }
    });
  };
  rowSegs(lot.z0, lot.z0 + dn, 0, home);
  rowSegs(lot.z1 - ds, lot.z1, 2, false);
  const cz0 = lot.z0 + dn, cz1 = lot.z1 - ds;
  const colSegs = (x0: number, x1: number, face: number): void => {
    const cuts = splitRow(cz0, cz1, rng);
    for (let i = 0; i + 1 < cuts.length; i++) addPlot({ x0, x1, z0: cuts[i] + 0.12, z1: cuts[i + 1] - 0.12 }, face, pickKind(), false, false);
  };
  colSegs(lot.x0, lot.x0 + dw, 3);
  colSegs(lot.x1 - de, lot.x1, 1);

  const yard: Rect = { x0: lot.x0 + dw, x1: lot.x1 - de, z0: cz0, z1: cz1 };
  if (!alley && yard.x1 - yard.x0 > 14 && yard.z1 - yard.z0 > 14 && rng.chance(0.5)) {
    addPlot(inset(yard, 1.6), -1, "core", false, false);
  }
  const diner = plots.find((p) => p.kind === "diner") ?? null;
  return { cx, cz, seed, slab, lot, ring, plots, alley, yard, dens, diner };
}
