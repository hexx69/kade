// Small plants are drawn by the thousand: a few hundred triangles each is plenty.
import { NodeIO } from "@gltf-transform/core"; import { ALL_EXTENSIONS } from "@gltf-transform/extensions"; import { MeshoptSimplifier as S } from "meshoptimizer"; await S.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, tris] of [["grass_medium_02", 420], ["weed_plant_02", 420], ["dandelion_01", 350], ["nettle_plant", 900], ["celandine_01", 420], ["fern_02", 1300], ["shrub_02", 6000], ["stone_01", 260], ["periwinkle_plant", 900]]) {
  const doc = await io.read(`public/yard/models/${name}/${name}.gltf`); let a = 0, b = 0;
  for (const m of doc.getRoot().listMeshes()) { const tot = m.listPrimitives().reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
    for (const p of m.listPrimitives()) { const pos = p.getAttribute("POSITION"), P = new Float32Array(pos.getArray()), idx = new Uint32Array(p.getIndices().getArray()), want = Math.max(30, Math.floor(idx.length / 3 * Math.min(1, tris / tot))) * 3; let keep = S.simplify(idx, P, 3, want, .25)[0]; if (keep.length > want * 1.7) { const parts = keep; keep = S.simplifyPrune ? S.simplify(parts, P, 3, want, 1, ["Prune"])[0] : parts; }
      const map = new Map(), ord = [], ni = new Uint32Array(keep.length); keep.forEach((v, i) => { let k = map.get(v); if (k === undefined) { k = ord.length; map.set(v, k); ord.push(v); } ni[i] = k; });
      for (const s of p.listSemantics()) { const t = p.getAttribute(s), n = t.getElementSize(), src = t.getArray(), dst = new src.constructor(ord.length * n); ord.forEach((v, i) => { for (let k = 0; k < n; k++) dst[i*n+k] = src[v*n+k]; }); p.setAttribute(s, t.clone().setArray(dst)); }
      a += idx.length / 3; b += keep.length / 3; p.setIndices(p.getIndices().clone().setArray(ni)); } }
  for (const t of doc.getRoot().listAccessors()) if (t.listParents().length < 2) t.dispose();
  await io.write(`public/yard/models/${name}/lite.glb`, doc); console.log(name, a, "->", b);
}
