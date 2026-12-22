// Film trees to game trees: leaves are thinned as whole leaves (kept ones grow, so the crown stays full), wood is simplified.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptSimplifier as S } from "meshoptimizer";
await S.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, leafTris, woodTris, only, file = "lite", cap = 2.3] of [["island_tree_01", 30000, 5000, "", "far", 4.6], ["fir_sapling_medium", 26000, 4000, "_a_", "far", 4.6], ["jacaranda_tree", 46000, 7000, "", "far", 5], ["tree_small_02", 230000, 16000], ["island_tree_01", 260000, 16000], ["jacaranda_tree", 430000, 24000], ["fir_sapling_medium", 260000, 14000, "_a_"]]) {
  const doc = await io.read(`public/yard/models/${name}/${name}.gltf`), root = doc.getRoot();
  if (only) for (const n of root.listNodes()) if (n.getMesh() && !n.getName().includes(only)) n.dispose();
  for (const m of root.listMeshes()) if (!m.listParents().some((p) => p.propertyType === "Node")) m.dispose();
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives()), isLeaf = (p) => /leaves|twigs/.test(p.getMaterial().getName());
  const total = (f) => prims.filter(f).reduce((n, p) => n + p.getIndices().getCount() / 3, 0), leaves = total(isLeaf), wood = total((p) => !isLeaf(p));
  let out = 0;
  for (const p of prims) {
    const pos = p.getAttribute("POSITION"), P = pos.getArray(), idx = new Uint32Array(p.getIndices().getArray()); let keep;
    if (isLeaf(p)) {
      const parent = new Int32Array(pos.getCount()).map((_, i) => i), find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
      // vertices at the same place belong to the same leaf, even when split by seams
      const at = new Map(); for (let i = 0; i < pos.getCount(); i++) { const k = `${P[i*3].toFixed(4)},${P[i*3+1].toFixed(4)},${P[i*3+2].toFixed(4)}`; const j = at.get(k); if (j === undefined) at.set(k, i); else parent[find(i)] = find(j); }
      for (let i = 0; i < idx.length; i += 3) { parent[find(idx[i])] = find(idx[i+1]); parent[find(idx[i+1])] = find(idx[i+2]); }
      const c = new Map(); for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]); (c.get(r) ?? c.set(r, []).get(r)).push(i); }
      const share = Math.min(1, leafTris / leaves), grow = Math.min(cap, Math.sqrt(1 / share)); let acc = 0; keep = [];
      for (const [, tris] of c) {
        acc += share; if (acc < 1) continue; acc -= 1;
        const vs = new Set(); for (const t of tris) for (let k = 0; k < 3; k++) { keep.push(idx[t+k]); vs.add(idx[t+k]); }
        let x = 0, y = 0, z = 0; for (const v of vs) { x += P[v*3]; y += P[v*3+1]; z += P[v*3+2]; } x /= vs.size; y /= vs.size; z /= vs.size;
        for (const v of vs) { P[v*3] = x + (P[v*3]-x)*grow; P[v*3+1] = y + (P[v*3+1]-y)*grow; P[v*3+2] = z + (P[v*3+2]-z)*grow; }
      }
      keep = new Uint32Array(keep); pos.setArray(P);
    } else {
      const want = Math.max(300, Math.floor(idx.length * Math.min(1, woodTris / wood) / 3) * 3);
      keep = S.simplify(idx, new Float32Array(P), 3, want, .05)[0];
      if (keep.length > want * 1.6) keep = S.simplifySloppy(idx, new Float32Array(P), 3, null, want, .1)[0];
    }
    // compact
    const map = new Map(), order = []; const ni = new Uint32Array(keep.length); for (let i = 0; i < keep.length; i++) { let v = map.get(keep[i]); if (v === undefined) { v = order.length; map.set(keep[i], v); order.push(keep[i]); } ni[i] = v; }
    for (const s of p.listSemantics()) { if (/TEXCOORD_[1-9]|COLOR/.test(s)) { p.setAttribute(s, null); continue; } const a = p.getAttribute(s), n = a.getElementSize(), src = a.getArray(), dst = new src.constructor(order.length * n); order.forEach((v, i) => { for (let k = 0; k < n; k++) dst[i*n+k] = src[v*n+k]; }); p.setAttribute(s, a.clone().setArray(dst)); }
    p.setIndices(p.getIndices().clone().setArray(ni)); out += ni.length / 3;
    const m = p.getMaterial(); if (isLeaf(p)) m.setAlphaMode("MASK").setAlphaCutoff(.4);
  }
  for (const a of root.listAccessors()) if (a.listParents().length < 2) a.dispose();
  await io.write(`public/yard/models/${name}/${file}.glb`, doc); console.log(name, file, leaves + wood, "->", out);
}
