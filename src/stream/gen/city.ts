// Builds one chunk: the ground, the roads and crossings, the walk graph, and calls the era dressing for buildings and streets.
import { MATERIAL as M, MESH } from "../../shared/contract.ts";
import type { CatalogMesh, WorldChunk } from "../../shared/contract.ts";
import { BOTH, ChunkBuilder, F, Frame, P, rgb } from "./builder.ts";
import type { Counts } from "./builder.ts";
import { KERB, PAVE, SLAB_T, planBlock, roadX, roadZ } from "./layout.ts";
import type { Arm, BlockPlan } from "./layout.ts";
import { Rng, hashN } from "./rng.ts";
import { armFuture, bridgesFuture, dressPlotFuture, yardFuture } from "./dress2226.ts";
import { armPresent, dressPlotPresent, yardPresent } from "./dress2026.ts";
import { NEON } from "./pal.ts";

export interface GeneratedChunk { chunk: WorldChunk; counts: Counts }

const ASPHALT = rgb(36, 38, 44);
const PAVING = rgb(78, 80, 86);
const CONCRETE = rgb(58, 58, 62);
const KERB_TINT = rgb(110, 110, 112);
const PAINT_W = rgb(200, 200, 190);
const PAINT_Y = rgb(214, 170, 40);

export function generateChunk(seed: number, cx: number, cz: number, catalog?: ReadonlyMap<string, CatalogMesh>): GeneratedChunk {
  const b = new ChunkBuilder(cx, cz, catalog);
  const plan = planBlock(seed, cx, cz);
  const rx0 = roadX(seed, cx), rx1 = roadX(seed, cx + 1), rz0 = roadZ(seed, cz), rz1 = roadZ(seed, cz + 1);
  const X0 = rx0.c, Z0 = rz0.c, hx = rx0.hw, hz = rz0.hw;
  b.era = BOTH;

  ground(b, plan);

  // ---- roads: the crossing, then the arm going +X and the arm going +Z ---------------------------------------------------
  const top = -KERB, bot = -KERB - SLAB_T;
  b.ext(M.ASPHALT, X0 - hx, bot, Z0 - hz, X0 + hx, top, Z0 + hz, ASPHALT);
  b.colExt(X0 - hx, bot, Z0 - hz, X0 + hx, top, Z0 + hz);
  const armX: Arm = { f: new Frame(0, Z0, 0), u0: X0 + hx, u1: rx1.c - rx1.hw, hw: hz, key: hashN(seed, 0xa11, cx, cz, 0), axis: 0 };
  const armZ: Arm = { f: new Frame(X0, 0, -Math.PI / 2), u0: Z0 + hz, u1: rz1.c - rz1.hw, hw: hx, key: hashN(seed, 0xa11, cx, cz, 1), axis: 1 };
  b.ext(M.ASPHALT, armX.u0, bot, Z0 - hz, armX.u1, top, Z0 + hz, ASPHALT);
  b.colExt(armX.u0, bot, Z0 - hz, armX.u1, top, Z0 + hz);
  b.ext(M.ASPHALT, X0 - hx, bot, armZ.u0, X0 + hx, top, armZ.u1, ASPHALT);
  b.colExt(X0 - hx, bot, armZ.u0, X0 + hx, top, armZ.u1);
  markArm(b, armX);
  markArm(b, armZ);
  crossing(b, seed, cx, cz, X0, Z0, hx, hz);

  // ---- walk graph --------------------------------------------------------------------------------------------------------
  walkGraph(b, seed, cx, cz, plan, X0, Z0, hx, hz);

  // ---- street dressing, per era ----------------------------------------------------------------------------------------
  for (const arm of [armX, armZ]) {
    const rng = new Rng(arm.key);
    b.era = P; armPresent(b, arm, rng, seed);
    b.era = F; armFuture(b, arm, new Rng(arm.key ^ 0x5bd1e995));
  }

  // ---- the block ---------------------------------------------------------------------------------------------------------
  for (const plot of plan.plots) {
    if (plot.kind === "diner") b.colExt(plot.x0, -SLAB_T, plot.z0, plot.x1, 4.2, plot.z1, BOTH);
    else {
      if (plot.kind !== "lot") b.colExt(plot.x0, -SLAB_T, plot.z0, plot.x1, plot.h + .9, plot.z1, P);
      for (const t of plot.tiers) b.colExt(t.x0, t.y0, t.z0, t.x1, t.y1, t.z1, F);
    }
    b.era = P; dressPlotPresent(b, plot, plan, new Rng(plot.seed));
    b.era = F; dressPlotFuture(b, plot, plan, new Rng(plot.seed ^ 0x9e3779b1));
  }
  b.era = P; yardPresent(b, plan, new Rng(hashN(seed, 0x9a4d, cx, cz)));
  b.era = F; yardFuture(b, plan, new Rng(hashN(seed, 0x9a4e, cx, cz)));
  b.era = F; bridgesFuture(b, seed, cx, cz);
  b.era = BOTH;

  b.trimDetails(2000);
  return { chunk: b.finish(), counts: b.counts() };
}

function ground(b: ChunkBuilder, plan: BlockPlan): void {
  const s = plan.slab, l = plan.lot;
  b.ext(M.PAVEMENT, s.x0, -SLAB_T, s.z0, s.x1, 0, s.z1, PAVING);
  b.colExt(s.x0, -SLAB_T, s.z0, s.x1, 0, s.z1);
  // Kerbs sit 2 cm proud of the pavement and 3 cm in front of the slab edge, so no face is shared with another box.
  b.ext(M.CONCRETE, s.x0, -KERB, s.z0 - 0.03, s.x1, 0.02, s.z0 + 0.3, KERB_TINT);
  b.ext(M.CONCRETE, s.x0, -KERB, s.z1 - 0.3, s.x1, 0.02, s.z1 + 0.03, KERB_TINT);
  b.ext(M.CONCRETE, s.x0 - 0.03, -KERB, s.z0 + 0.3, s.x0 + 0.3, 0.02, s.z1 - 0.3, KERB_TINT);
  b.ext(M.CONCRETE, s.x1 - 0.3, -KERB, s.z0 + 0.3, s.x1 + 0.03, 0.02, s.z1 - 0.3, KERB_TINT);
  b.ext(M.CONCRETE, l.x0, 0, l.z0, l.x1, 0.02, l.z1, CONCRETE);
  if (plan.alley) {
    const a = plan.alley;
    b.ext(M.ASPHALT, a.x - a.w / 2, 0.02, a.z0, a.x + a.w / 2, 0.035, a.z1, rgb(30, 31, 36));
  }
}

/** Lane markings and edge lines for one arm, in the arm's own frame. */
function markArm(b: ChunkBuilder, arm: Arm): void {
  const { f, u0, u1, hw } = arm;
  const m = 5, y = -KERB + 0.011, a = u0 + m, e = u1 - m, len = e - a;
  if (len <= 2) return;
  const mid = (a + e) / 2;
  if (hw >= 7) {
    b.fbox(f, M.PAINTED_METAL, mid, y, 0.2, len, 0.022, 0.12, PAINT_Y);
    b.fbox(f, M.PAINTED_METAL, mid, y, -0.2, len, 0.022, 0.12, PAINT_Y);
    b.fbox(f, M.PAINTED_METAL, mid, y, hw - 0.4, len, 0.022, 0.14, PAINT_W);
    b.fbox(f, M.PAINTED_METAL, mid, y, -hw + 0.4, len, 0.022, 0.14, PAINT_W);
  } else if (hw >= 5) {
    for (let u = a + 1; u + 3 <= e; u += 6) b.fbox(f, M.PAINTED_METAL, u + 1.5, y, 0, 3, 0.022, 0.14, PAINT_W);
  }
}

/** Zebra crossings, signals and (in 2226) glowing crossing bars at the intersection. The owner is the chunk whose crossing it is. */
function crossing(b: ChunkBuilder, seed: number, cx: number, cz: number, X0: number, Z0: number, hx: number, hz: number): void {
  const y = -KERB + 0.011, half = PAVE / 2;
  b.era = BOTH;
  // South and north crossings run along X over the N-S road; east and west ones run along Z over the E-W road.
  for (const sgn of [1, -1]) {
    const zc = Z0 + sgn * (hz + half);
    for (let x = X0 - hx + 0.6; x <= X0 + hx - 0.3; x += 1.2) b.ext(M.PAINTED_METAL, x - 0.3, y - 0.01, zc - 1.4, x + 0.3, y + 0.01, zc + 1.4, PAINT_W);
    const xc = X0 + sgn * (hx + half);
    for (let z = Z0 - hz + 0.6; z <= Z0 + hz - 0.3; z += 1.2) b.ext(M.PAINTED_METAL, xc - 1.4, y - 0.01, z - 0.3, xc + 1.4, y + 0.01, z + 0.3, PAINT_W);
  }
  // 2226: the same crossings, but outlined in light that changes with the signal.
  b.era = F;
  const sg = hashN(seed, 0x51a, cx, cz) & 1;
  for (let k = 0; k < 4; k++) {
    const ns = k < 2, sgn = k % 2 === 0 ? 1 : -1;
    const col = (k & 1) === sg ? rgb(255, 50, 60) : rgb(60, 255, 150);
    if (ns) { const zc = Z0 + sgn * (hz + half); b.ext(M.NEON, X0 - hx + 0.3, y, zc - 1.65, X0 + hx - 0.3, y + 0.02, zc - 1.55, col, 2.4); b.ext(M.NEON, X0 - hx + 0.3, y, zc + 1.55, X0 + hx - 0.3, y + 0.02, zc + 1.65, col, 2.4); }
    else { const xc = X0 + sgn * (hx + half); b.ext(M.NEON, xc - 1.65, y, Z0 - hz + 0.3, xc - 1.55, y + 0.02, Z0 + hz - 0.3, col, 2.4); b.ext(M.NEON, xc + 1.55, y, Z0 - hz + 0.3, xc + 1.65, y + 0.02, Z0 + hz - 0.3, col, 2.4); }
  }

  // Signal poles on the four pavement corners. Poles are the same in both eras (and block people the same way); heads differ.
  const nw = planBlock(seed, cx - 1, cz - 1).slab, ne = planBlock(seed, cx, cz - 1).slab, sw = planBlock(seed, cx - 1, cz).slab, se = planBlock(seed, cx, cz).slab;
  const corners: [number, number][] = [[nw.x1 - 0.55, nw.z1 - 0.55], [ne.x0 + 0.55, ne.z1 - 0.55], [sw.x1 - 0.55, sw.z0 + 0.55], [se.x0 + 0.55, se.z0 + 0.55]];
  corners.forEach(([px, pz], i) => {
    b.era = BOTH;
    b.cyl(M.METAL, px, 1.9, pz, 0.16, 3.8, rgb(40, 42, 46));
    b.colCyl(px, 1.9, pz, 0.2, 1.9);
    const yaw = Math.atan2(X0 - px, Z0 - pz);
    const green = (i === 0 || i === 3) === (sg === 0);
    b.era = P;
    const hx2 = px + Math.sin(yaw) * 0.25, hz2 = pz + Math.cos(yaw) * 0.25;
    b.put(MESH.BEVEL_BOX, M.PAINTED_METAL, hx2, 3.55, hz2, 0.38, 1.1, 0.3, rgb(20, 20, 22), 0, yaw);
    for (let l = 0; l < 3; l++) {
      const lit = (l === 0 && !green) || (l === 2 && green);
      const col = l === 0 ? rgb(255, 40, 30) : l === 1 ? rgb(255, 190, 30) : rgb(40, 255, 120);
      const off = 0.19;
      b.sph(M.NEON, hx2 + Math.sin(yaw) * off, 3.85 - l * 0.32, hz2 + Math.cos(yaw) * off, 0.22, lit ? col : rgb(30, 30, 32), lit ? 5 : 0);
    }
    if (i === 1 || i === 2) b.light(hx2 + Math.sin(yaw) * 0.5, 3.4, hz2 + Math.cos(yaw) * 0.5, 7, green ? 0.2 : 1, green ? 1 : 0.1, green ? 0.45 : 0.08, 9);
    b.era = F;
    b.cyl(M.HOLOGRAM, px, 3.95, pz, 0.9, 0.04, green ? rgb(60, 255, 150) : rgb(255, 60, 70), 2.4);
    if (i === 1 || i === 2) b.light(px, 3.8, pz, 7, green ? 0.2 : 1, green ? 1 : 0.1, green ? 0.5 : 0.1, 8);
  });
  void NEON;
  b.era = BOTH;
}

/** Ring path around the block's pavement, an alley path, and the four crossings with their far-side duplicates. */
function walkGraph(b: ChunkBuilder, seed: number, cx: number, cz: number, plan: BlockPlan, X0: number, Z0: number, hx: number, hz: number): void {
  void X0; void Z0; void hx; void hz;
  const r = plan.ring, al = plan.alley;
  const side = (a: number, c: number, extra: number | null): number[] => {
    const n = Math.max(1, Math.ceil((c - a) / 6));
    const out: number[] = [];
    for (let i = 0; i <= n; i++) {
      const v = a + ((c - a) * i) / n;
      if (extra !== null && i > 0 && i < n && Math.abs(v - extra) < 1.4) continue;
      out.push(v);
    }
    if (extra !== null) out.push(extra);
    return out.sort((p, q) => p - q);
  };
  const chain = (ids: number[]): void => { for (let i = 0; i + 1 < ids.length; i++) b.edge(ids[i], ids[i + 1]); };
  chain(side(r.x0, r.x1, al ? al.x : null).map((x) => b.node(x, 0, r.z0)));
  chain(side(r.x0, r.x1, al ? al.x : null).map((x) => b.node(x, 0, r.z1)));
  chain(side(r.z0, r.z1, null).map((z) => b.node(r.x0, 0, z)));
  chain(side(r.z0, r.z1, null).map((z) => b.node(r.x1, 0, z)));
  if (al) {
    const zs = side(r.z0, r.z1, null);
    chain(zs.map((z) => b.node(al.x, 0, z)));
  }
  // Crossings at this chunk's own intersection, between the ring corners of the four blocks around it. Each corner is
  // computed from that block's own plan, so the neighbour's chunk holds a node at exactly the same coordinates.
  const nw = planBlock(seed, cx - 1, cz - 1).ring, ne = planBlock(seed, cx, cz - 1).ring, sw = planBlock(seed, cx - 1, cz).ring, se = r;
  const cNW = b.node(nw.x1, 0, nw.z1), cNE = b.node(ne.x0, 0, ne.z1), cSW = b.node(sw.x1, 0, sw.z0), cSE = b.node(se.x0, 0, se.z0);
  b.edge(cNW, cNE); b.edge(cSW, cSE); b.edge(cNW, cSW); b.edge(cNE, cSE);
}
