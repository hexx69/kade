// Melts materials together. Every separate material costs the graphics card a program to prepare, about a tenth of a second each; the city had 397.
// Here all pictures of a group (cars, people, props, trees) go into one stack of equal layers, and each vertex says which layer it uses:
//   TEXCOORD_1 = (layer, or -1 for no picture; kind + metalness * .5)     COLOR_0 = tint in rgb, roughness in a
//   kinds: 0 plain, 1 head lamp, 2 tail lamp, 3 indicator, 4 lacquer, 5 skin, 6 hair or leaf, 7 bark
// Two materials remain per file: "melt" and "melt_glass". Writes raw/melt/<path>.glb, original layer images and index.json.
// Usage: nice -n 19 node --max-old-space-size=1024 tools/assets/melt.mjs
import { NodeIO } from "@gltf-transform/core"; import { ALL_EXTENSIONS } from "@gltf-transform/extensions"; import { execFileSync } from "node:child_process"; import { createHash } from "node:crypto"; import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs"; import { tmpdir } from "node:os"; import { dirname } from "node:path";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), Y = "raw/", out = (process.env.KADE_MELT_OUTPUT ?? "raw/melt").replace(/\/$/, "") + "/", tmp = mkdtempSync(tmpdir() + "/melt-"); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const shed = readFileSync("src/world/shed.ts", "utf8"), props = new Set([...shed.matchAll(/J\("([a-zA-Z0-9_]+)"|put\("([a-z0-9_]+)"/g)].map((x) => x[1] ?? x[2])); for (const n of ["water_manhole_cover", "utility_box_02", "trashbag"]) props.add(n);
const groups = { cars: { size: 1024, files: readdirSync(Y + "garage").filter((f) => f.endsWith(".glb")).map((f) => "garage/" + f) }, people: { size: 1024, normals: true, files: readdirSync(Y + "people").filter((f) => /^(player|man|woman).*\.glb$/.test(f)).map((f) => "people/" + f) }, trees: { size: 1024, files: ["kit/trees.glb"] }, props: { size: 1024, files: [...["streetpack", "dumpsters", "woodfence", "urbanfence", "busstop", "streetlight", "graffiti"].map((n) => `kit/${n}.glb`), ...[...props].map((n) => `models/${n}/${n}.gltf`)] } };
const peopleInput = process.env.KADE_PEOPLE_INPUT ?? Y + "people";
const ff = (args, input) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-threads", "1", "-filter_threads", "1", ...args], { input, maxBuffer: 1e9 }), index = {};
const mean = (img) => { writeFileSync(tmp + "/m", img); const b = ff(["-i", tmp + "/m", "-vf", "scale=8:8:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]); let g = 0, m = 0; for (let i = 0; i < b.length; i += 3) { g += b[i + 1]; m += b[i + 2]; } return [g / (b.length / 3) / 255, m / (b.length / 3) / 255]; };
for (const [name, G] of Object.entries(groups)) { const seen = new Map(), layers = [], means = new Map(); let tris = 0;
  const layer = (t, n) => { if (!t) return -1; const img = t.getImage(), h = createHash("md5").update(img).update(n ?? "").digest("hex"); if (!seen.has(h)) { seen.set(h, layers.length); layers.push([img, n]); } return seen.get(h); };
  for (const f of G.files) { let d; try { d = await io.read(f.startsWith("people/") ? peopleInput + "/" + f.split("/").at(-1) : Y + f); } catch (e) { console.log("skip", f, e.message.slice(0, 80)); continue; } const r = d.getRoot(), melt = d.createMaterial("melt"), glass = d.createMaterial("melt_glass").setAlphaMode("BLEND"), buffer = r.listBuffers()[0];
    for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const s = p.getMaterial(), n = s?.getName() ?? "", c = s?.getBaseColorFactor() ?? [1, 1, 1, 1], tex = s?.getBaseColorTexture(), mr = s?.getMetallicRoughnessTexture(), count = p.getAttribute("POSITION").getCount(); let rough = s?.getRoughnessFactor() ?? 1, metal = s?.getMetallicFactor() ?? 0; if (mr) { const k = createHash("md5").update(mr.getImage()).digest("hex"); if (!means.has(k)) means.set(k, mean(mr.getImage())); rough *= means.get(k)[0]; metal *= means.get(k)[1]; }
      const isGlass = /^glass_/.test(n) || (name === "cars" && s?.getAlphaMode() === "BLEND" && !tex && !/^(head|tail|turn)_/.test(n)), kind = /^head_/.test(n) ? 1 : /^tail_/.test(n) ? 2 : /^turn_/.test(n) ? 3 : /paint|lacquer|carbody|car_paint|Car_Pa/i.test(n) && !tex ? 4 : name === "people" ? (/opacity|hair/i.test(n) ? 6 : /head/i.test(n) ? 5 : 0) : name === "trees" ? (s.getAlphaMode() !== "OPAQUE" || /leaf|leaves|branch/i.test(n) ? 6 : 7) : 0, solid = kind === 4 || (name === "cars" && !tex);
      const L = layer(tex, G.normals ? "" : undefined), uv1 = new Float32Array(count * 2), col = new Uint8Array(count * 4), old = p.getAttribute("COLOR_0"), v = []; for (let i = 0; i < count; i++) { uv1[i * 2] = L; uv1[i * 2 + 1] = kind + Math.min(.98, Math.max(0, metal)) * .5; if (old) old.getElement(i, v); for (let k = 0; k < 3; k++) col[i * 4 + k] = Math.round(255 * Math.min(1, Math.sqrt(Math.max(0, c[k] * (old ? v[k] : 1))))); col[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(.04, rough))); } // colours are stored as square roots, so that dark tones keep their steps
      p.setAttribute("TEXCOORD_1", d.createAccessor().setType("VEC2").setArray(uv1).setBuffer(buffer)); p.setAttribute("COLOR_0", d.createAccessor().setType("VEC4").setArray(col).setNormalized(true).setBuffer(buffer)); for (const q of p.listSemantics()) if (/TEXCOORD_[2-9]|TANGENT/.test(q)) p.setAttribute(q, null);
      if (G.normals) { const N = s?.getNormalTexture(); if (N && L >= 0) (G.nor ??= new Map()).set(L, N.getImage()); } p.setMaterial(isGlass ? glass : melt); tris += (p.getIndices()?.getCount() ?? count) / 3; }
    for (const m of r.listMaterials()) if (m !== melt && m !== glass) m.dispose(); if (glass.listParents().length < 2) glass.dispose(); for (const t of r.listTextures()) t.dispose(); for (const a of r.listAccessors()) if (a.listParents().length < 2) a.dispose(); const o = out + f.replace(/\.gltf$/, ".glb"); mkdirSync(dirname(o), { recursive: true }); await io.write(o, d); }
  const write = (images, tag) => images.map((image, layer) => {
    if (!image) return null;
    const path = `layers/${name}${tag}/${layer}.image`;
    mkdirSync(dirname(out + path), { recursive: true });
    writeFileSync(out + path, image);
    return path;
  });
  index[name] = { size: G.size, layers: layers.length, sources: write(layers.map(([image]) => image), "") };
  if (G.nor) index[name].normalSources = write(layers.map((_, i) => G.nor.get(i)), "-n");
  console.log(name, layers.length, "layers", Math.round(tris / 1e3) + "k triangles");
}
writeFileSync(out + "index.json", JSON.stringify(index)); rmSync(tmp, { recursive: true });
