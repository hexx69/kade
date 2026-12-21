// Run with: node src/stream/gen/check.ts
// Generates a 9 x 9 area for several seeds and checks the properties the sim and renderer rely on.
import {
  C, COLLIDER_WORDS, FLAG, I, INSTANCE_WORDS, L, LIGHT_WORDS, MATERIAL, MESH, NODE_WORDS, SHAPE,
} from "../../shared/contract.ts";
import type { WorldChunk } from "../../shared/contract.ts";
import { generateChunk } from "./city.ts";
import type { GeneratedChunk } from "./city.ts";
import { clearPlanCache } from "./layout.ts";
import { computeSpawn, touchesCollider } from "../spawn.ts";

declare const process: { exit(code: number): never };

const SEEDS = [1, 7, 1234, 99991, 2026];
const R = 4; // 9 x 9
const failures: string[] = [];
const fail = (m: string): void => { if (failures.length < 400) failures.push(m); else if (failures.length === 400) failures.push("... more"); };
const same = (a: ArrayBuffer, b: ArrayBuffer): boolean => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

function checkChunk(g: GeneratedChunk, tag: string): void {
  const c = g.chunk;
  const f = new Float32Array(c.instances), u = new Uint32Array(c.instances);
  const isU32 = new Set<number>([I.MESH, I.FLAGS, I.ENTITY, I.TINT, I.MATERIAL]);
  for (let o = 0; o < f.length; o += INSTANCE_WORDS) {
    for (let w = 0; w < INSTANCE_WORDS; w++) if (!isU32.has(w) && !Number.isFinite(f[o + w])) { fail(`${tag}: NaN/Inf in instance ${o / INSTANCE_WORDS} word ${w}`); break; }
    if (u[o + I.MESH] >= MESH.COUNT) fail(`${tag}: bad mesh ${u[o + I.MESH]}`);
    if (u[o + I.MATERIAL] >= MATERIAL.COUNT) fail(`${tag}: bad material ${u[o + I.MATERIAL]}`);
    const era = u[o + I.FLAGS] & FLAG.ERA_MASK;
    if (era < 1 || era > 3) fail(`${tag}: bad era mask ${era}`);
    const q = Math.hypot(f[o + I.ROT], f[o + I.ROT + 1], f[o + I.ROT + 2], f[o + I.ROT + 3]);
    if (Math.abs(q - 1) > 1e-4) fail(`${tag}: quaternion length ${q} on instance ${o / INSTANCE_WORDS}`);
    for (let k = 0; k < 3; k++) if (!(f[o + I.SCALE + k] > 0)) fail(`${tag}: non-positive scale on instance ${o / INSTANCE_WORDS}`);
  }
  const lf = new Float32Array(c.lights), lu = new Uint32Array(c.lights);
  for (let o = 0; o < lf.length; o += LIGHT_WORDS) {
    for (let w = 0; w < LIGHT_WORDS; w++) if (w !== L.ERA && !Number.isFinite(lf[o + w])) fail(`${tag}: NaN in light word ${w}`);
    if (lu[o + L.ERA] < 1 || lu[o + L.ERA] > 3) fail(`${tag}: bad light era`);
    if (!(lf[o + L.RANGE] > 0)) fail(`${tag}: light range`);
  }
  const cf = new Float32Array(c.colliders), cu = new Uint32Array(c.colliders);
  for (let o = 0; o < cf.length; o += COLLIDER_WORDS) {
    for (let w = 0; w < COLLIDER_WORDS; w++) if (w !== C.SHAPE && w !== C.ERA && !Number.isFinite(cf[o + w])) fail(`${tag}: NaN in collider`);
    if (cu[o + C.SHAPE] !== SHAPE.BOX && cu[o + C.SHAPE] !== SHAPE.CYLINDER) fail(`${tag}: bad collider shape`);
    if (cu[o + C.ERA] < 1 || cu[o + C.ERA] > 3) fail(`${tag}: bad collider era`);
    const q = Math.hypot(cf[o + C.ROT], cf[o + C.ROT + 1], cf[o + C.ROT + 2], cf[o + C.ROT + 3]);
    if (Math.abs(q - 1) > 1e-4) fail(`${tag}: collider quaternion ${q}`);
    if (!(cf[o + C.HALF] > 0) || (cu[o + C.SHAPE] === SHAPE.BOX && !(cf[o + C.HALF + 2] > 0)) || !(cf[o + C.HALF + 1] > 0)) fail(`${tag}: collider size`);
  }
  const nf = new Float32Array(c.nodes), ne = new Uint32Array(c.edges);
  const nodeCount = nf.length / NODE_WORDS;
  for (let i = 0; i < nf.length; i++) if (i % NODE_WORDS !== 3 && !Number.isFinite(nf[i])) fail(`${tag}: NaN in node`);
  for (let i = 0; i < ne.length; i++) if (ne[i] >= nodeCount) fail(`${tag}: edge index ${ne[i]} >= ${nodeCount}`);
}

let totalMs = 0, totalChunks = 0, maxMs = 0;
const generationTimes: number[] = [];
const agg = { pMin: 1e9, pMax: 0, pSum: 0, fMin: 1e9, fMax: 0, fSum: 0, instMax: 0, lpMin: 99, lpMax: 0, lfMin: 99, lfMax: 0, colMax: 0, nodesMax: 0, bytesMax: 0 };

for (const seed of SEEDS) {
  const chunks = new Map<string, GeneratedChunk>();
  for (let cz = -R; cz <= R; cz++) for (let cx = -R; cx <= R; cx++) {
    const t0 = performance.now();
    const g = generateChunk(seed, cx, cz);
    const dt = performance.now() - t0;
    generationTimes.push(dt);
    totalMs += dt; totalChunks++; maxMs = Math.max(maxMs, dt);
    chunks.set(cx + "," + cz, g);
    const tag = `seed ${seed} chunk ${cx},${cz}`;
    checkChunk(g, tag);
    const k = g.counts;
    agg.pMin = Math.min(agg.pMin, k.present); agg.pMax = Math.max(agg.pMax, k.present); agg.pSum += k.present;
    agg.fMin = Math.min(agg.fMin, k.future); agg.fMax = Math.max(agg.fMax, k.future); agg.fSum += k.future;
    agg.instMax = Math.max(agg.instMax, k.instances);
    agg.lpMin = Math.min(agg.lpMin, k.lightsP); agg.lpMax = Math.max(agg.lpMax, k.lightsP);
    agg.lfMin = Math.min(agg.lfMin, k.lightsF); agg.lfMax = Math.max(agg.lfMax, k.lightsF);
    agg.colMax = Math.max(agg.colMax, k.colliders); agg.nodesMax = Math.max(agg.nodesMax, k.nodes);
    const c = g.chunk;
    agg.bytesMax = Math.max(agg.bytesMax, c.instances.byteLength + c.lights.byteLength + c.colliders.byteLength + c.nodes.byteLength + c.edges.byteLength);
    if (k.instances < 600 || k.instances > 2000) fail(`${tag}: ${k.instances} stored instances`);
    if (k.present < 600 || k.present > 2000) fail(`${tag}: ${k.present} instances visible in 2026`);
    if (k.future < 600 || k.future > 2000) fail(`${tag}: ${k.future} instances visible in 2226`);
    if (k.lightsP < 10 || k.lightsP > 25) fail(`${tag}: ${k.lightsP} lights in 2026`);
    if (k.lightsF < 10 || k.lightsF > 25) fail(`${tag}: ${k.lightsF} lights in 2226`);
  }

  // Determinism: regenerate some chunks with a cold plan cache and in a different order.
  clearPlanCache();
  for (const [cx, cz] of [[0, 0], [R, R], [-R, 2], [3, -R]]) {
    const a = chunks.get(cx + "," + cz)!.chunk, b = generateChunk(seed, cx, cz).chunk;
    for (const key of ["instances", "lights", "colliders", "nodes", "edges"] as const) if (!same(a[key], b[key])) fail(`seed ${seed} chunk ${cx},${cz}: ${key} differ on regeneration`);
  }

  // Walk graph: merge nodes within 0.5 m across chunks, require one connected component, and aligned borders.
  const pts: { x: number; z: number; chunk: string }[] = [];
  const edgesG: [number, number][] = [];
  for (const [key, g] of chunks) {
    const nf = new Float32Array(g.chunk.nodes), ne = new Uint32Array(g.chunk.edges);
    const base = pts.length;
    for (let i = 0; i < nf.length; i += NODE_WORDS) pts.push({ x: nf[i], z: nf[i + 2], chunk: key });
    for (let i = 0; i < ne.length; i += 2) edgesG.push([base + ne[i], base + ne[i + 1]]);
  }
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const grid = new Map<string, number[]>();
  pts.forEach((p, i) => {
    const gx = Math.floor(p.x / 2), gz = Math.floor(p.z / 2);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of grid.get((gx + dx) + "," + (gz + dz)) ?? []) {
      if (Math.hypot(pts[j].x - p.x, pts[j].z - p.z) < 0.5) parent[find(i)] = find(j);
    }
    const k = gx + "," + gz;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k)!.push(i);
  });
  for (const [a, b] of edgesG) parent[find(a)] = find(b);
  const roots = new Set(pts.map((_, i) => find(i)));
  if (roots.size !== 1) fail(`seed ${seed}: walk graph has ${roots.size} components`);
  // Crossings are the long edges. Their far ends are ring corners of the three neighbouring blocks, so a chunk with all
  // three neighbours loaded must find an exactly equal node for three distinct endpoints in other chunks' lists.
  let twinsChecked = 0;
  for (const [key, g] of chunks) {
    const [cx, cz] = key.split(",").map(Number);
    if (cx <= -R || cz <= -R) continue;
    const nf = new Float32Array(g.chunk.nodes), ne = new Uint32Array(g.chunk.edges);
    const ends = new Set<number>();
    for (let i = 0; i < ne.length; i += 2) {
      const a = ne[i], b = ne[i + 1];
      if (Math.hypot(nf[a * NODE_WORDS] - nf[b * NODE_WORDS], nf[a * NODE_WORDS + 2] - nf[b * NODE_WORDS + 2]) > 8) { ends.add(a); ends.add(b); }
    }
    let twins = 0;
    for (const e of ends) {
      const x = nf[e * NODE_WORDS], z = nf[e * NODE_WORDS + 2];
      let found = false;
      for (const [k2, g2] of chunks) {
        if (k2 === key) continue;
        const f2 = new Float32Array(g2.chunk.nodes);
        for (let i = 0; i < f2.length; i += NODE_WORDS) if (Math.abs(f2[i] - x) < 1e-4 && Math.abs(f2[i + 2] - z) < 1e-4) { found = true; break; }
        if (found) break;
      }
      if (found) twins++;
    }
    twinsChecked += twins;
    if (ends.size !== 4 || twins < 3) fail(`seed ${seed}: chunk ${key} has ${ends.size} crossing ends, ${twins} with exact twins`);
  }
  if (seed === SEEDS[0]) console.log(`  walk graph seed ${seed}: ${pts.length} nodes, ${edgesG.length} edges, ${twinsChecked} cross-chunk twins verified`);

  // No walk node inside a collider (any era), at head height.
  for (const [key, g] of chunks) {
    const nf = new Float32Array(g.chunk.nodes);
    for (const [k2, g2] of chunks) {
      const [ax, az] = key.split(",").map(Number), [bx, bz] = k2.split(",").map(Number);
      if (Math.abs(ax - bx) > 1 || Math.abs(az - bz) > 1) continue;
      for (let i = 0; i < nf.length; i += NODE_WORDS) if (touchesCollider(g2.chunk.colliders, nf[i], nf[i + 2], 0.3, 0.2, 1.7)) fail(`seed ${seed}: node (${nf[i].toFixed(2)}, ${nf[i + 2].toFixed(2)}) of ${key} inside collider of ${k2}`);
    }
  }

  // Spawn: not inside any collider, on the pavement, looking at the diner.
  const get = (cx: number, cz: number): WorldChunk => chunks.get(cx + "," + cz)!.chunk;
  const sp = computeSpawn(seed, get);
  for (const [cx, cz] of [[0, 0], [0, -1], [-1, 0], [-1, -1], [1, 0], [0, 1]]) if (touchesCollider(get(cx, cz).colliders, sp[0], sp[2], 0.5, 0.05, 1.9)) fail(`seed ${seed}: spawn inside collider of ${cx},${cz}`);
  if (![0, 1, 2, 3].every((i) => Number.isFinite(sp[i]))) fail(`seed ${seed}: spawn not finite`);
  if (seed === SEEDS[0]) console.log(`  spawn seed ${seed}: x ${sp[0].toFixed(2)} y ${sp[1].toFixed(2)} z ${sp[2].toFixed(2)} yaw ${(sp[3] * 57.2958).toFixed(1)} deg`);
}

const n = totalChunks;
console.log(`chunks: ${n} (${SEEDS.length} seeds x 81)`);
generationTimes.sort((a, b) => a - b);
console.log(`time per chunk: p95 ${generationTimes[Math.ceil(n * .95) - 1].toFixed(2)} ms, mean ${(totalMs / n).toFixed(2)} ms, max ${maxMs.toFixed(2)} ms`);
console.log(`instances visible 2026: min ${agg.pMin}, mean ${(agg.pSum / n).toFixed(0)}, max ${agg.pMax}`);
console.log(`instances visible 2226: min ${agg.fMin}, mean ${(agg.fSum / n).toFixed(0)}, max ${agg.fMax}; stored per chunk max ${agg.instMax}`);
console.log(`lights 2026: ${agg.lpMin}..${agg.lpMax}; 2226: ${agg.lfMin}..${agg.lfMax}; colliders max ${agg.colMax}; nodes max ${agg.nodesMax}; bytes max ${(agg.bytesMax / 1024).toFixed(0)} KiB`);
if (failures.length) {
  console.log("\nFAILED:");
  for (const f of failures) console.log("  " + f);
  process.exit(1);
}
console.log("OK");
