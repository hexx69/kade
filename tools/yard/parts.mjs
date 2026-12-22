// Lists the pieces inside a glb with their size in the scene. Usage: node parts.mjs [--deep] a.glb ...
import { NodeIO, getBounds } from "@gltf-transform/core"; import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) { const d = await io.read(f), r = d.getRoot(), tris = (n) => { let t = 0; n.traverse((c) => { const m = c.getMesh(); if (m) for (const p of m.listPrimitives()) t += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3; }); return t; };
  let top = r.listScenes()[0].listChildren(); while (top.length === 1 && !top[0].getMesh()) top = top[0].listChildren(); const all = getBounds(r.listScenes()[0]);
  console.log("==", f.split("/").pop(), "pieces", top.length, "whole", all.max.map((v, i) => +(v - all.min[i]).toFixed(1)).join(" x "), "tris", r.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0), "mats", r.listMaterials().map((m) => m.getName()).slice(0, 14).join(","));
  for (const n of top.slice(0, 46)) { const b = getBounds(n); if (!isFinite(b.min[0])) continue; console.log("  ", n.getName().slice(0, 44), "|", b.max.map((v, i) => +(v - b.min[i]).toFixed(2)).join(" x "), "| at", b.min.map((v, i) => +((v + b.max[i]) / 2).toFixed(1)).join(","), "|", tris(n)); } }
