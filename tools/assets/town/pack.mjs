// Packs the chosen kit parts into one compact file the game draws with its own ink materials.
//   node tools/assets/town/pack.mjs --pick   copy the listed parts out of the fetched packs
//   node tools/assets/town/pack.mjs          .cache/town/parts -> src/kade/assets/town.glb and leaves.webp
// Run from the repository root (needs ffmpeg and cwebp). See docs/ASSETS.md for how the packs are fetched.
//
// The kit's textures and normal maps are dropped. Each part gets a flat colour per material, texture
// coordinates in metres that run along each plank or stone (so the drawn strokes follow the form), a channel of
// the tone map (_PICK) and a small seeded roughening, so nothing keeps the kit's machine-made edges.
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder } from "meshoptimizer";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stallStock } from "./stock.mjs";

const list = JSON.parse(readFileSync(new URL("parts.json", import.meta.url), "utf8"));
const PARTS = ".cache/town/parts", FETCHED = ".cache/town/home/kade-build/after-kade/free", OUT = "src/kade/assets";

if (process.argv.includes("--pick")) {
  for (const [group, pack] of Object.entries(list.packs)) {
    const files = `${FETCHED}/${pack}/files`;
    if (!existsSync(files)) { console.log("not fetched:", pack); continue; }
    const dir = readdirSync(files, { recursive: true }).map(String).find((f) => f.endsWith("glTF"));
    const from = path.join(files, dir), to = `${PARTS}/${group}`;
    mkdirSync(to, { recursive: true });
    for (const name of Object.keys(list.parts[group])) for (const end of [".gltf", ".bin"]) copyFileSync(path.join(from, name + end), path.join(to, name + end));
    for (const card of Object.values(list.cards)) if (card.file.startsWith(group + "/")) copyFileSync(path.join(from, path.basename(card.file)), path.join(PARTS, card.file));
    console.log("picked", Object.keys(list.parts[group]).length, "parts from", pack);
  }
  process.exit(0);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
/** Reads a part without its textures, which are never used. */
async function read(file) {
  const json = JSON.parse(readFileSync(file, "utf8")), resources = {};
  delete json.images; delete json.textures; delete json.samplers; delete json.extensionsUsed; delete json.extensionsRequired;
  for (const m of json.materials ?? []) {
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.extensions;
    if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  }
  for (const b of json.buffers) resources[b.uri] = new Uint8Array(readFileSync(path.join(path.dirname(file), decodeURIComponent(b.uri))));
  return io.readJSON({ json, resources });
}

const linear = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const hex = (s) => [1, 3, 5].map((i) => linear(parseInt(s.slice(i, i + 2), 16) / 255));
const TONE = { stone: [255, 0, 0], plaster: [0, 255, 0], wood: [0, 0, 255], none: [0, 0, 0] };
/** Metres of surface covered by one tile of the tone map. */
const TILE = { stone: 2.4, plaster: 3, wood: 1.3, none: 1 };

/** Smooth 3D value noise, so vertices that coincide move together and no seam opens. */
function noise(x, y, z, seed) {
  const h = (i, j, k) => { let n = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 9973) | 0; n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967295 - .5; };
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), f = (v) => v * v * (3 - 2 * v), u = f(x - ix), v = f(y - iy), w = f(z - iz);
  const mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(mix(h(ix, iy, iz), h(ix + 1, iy, iz), u), mix(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), u), v),
    mix(mix(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), u), mix(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), u), v), w);
}

/** For each vertex the longest axis of the connected piece it belongs to: the run of its grain. */
function grain(positions, indices) {
  const keys = new Map(), of = positions.map((p) => { const k = p.map((v) => v.toFixed(3)).join(); if (!keys.has(k)) keys.set(k, keys.size); return keys.get(k); });
  const parent = Array.from({ length: keys.size }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < indices.length; i += 3) for (let j = 1; j < 3; j++) parent[find(of[indices[i]])] = find(of[indices[i + j]]);
  const box = new Map();
  positions.forEach((p, i) => {
    const r = find(of[i]), b = box.get(r) ?? box.set(r, [[...p], [...p]]).get(r);
    for (let a = 0; a < 3; a++) { b[0][a] = Math.min(b[0][a], p[a]); b[1][a] = Math.max(b[1][a], p[a]); }
  });
  return positions.map((_, i) => { const [lo, hi] = box.get(find(of[i])), d = [0, 1, 2].map((a) => hi[a] - lo[a]); return d.indexOf(Math.max(...d)); });
}

const out = new Document(), buffer = out.createBuffer(), scene = out.createScene("town");
const materials = { solid: out.createMaterial("solid"), card: out.createMaterial("card").setAlphaMode("MASK") };
let seed = 1, total = 0;

for (const [group, names] of Object.entries(list.parts)) for (const [name, options] of Object.entries(names)) {
  const doc = await read(`${PARTS}/${group}/${name}.gltf`);
  const sinks = { solid: { keys: new Map(), position: [], normal: [], uv: [], colour: [], pick: [], index: [] }, card: null };
  sinks.card = { keys: new Map(), position: [], normal: [], uv: [], colour: [], pick: [], index: [] };
  seed++;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    const point = (v, w) => [0, 1, 2].map((a) => m[a] * v[0] + m[4 + a] * v[1] + m[8 + a] * v[2] + m[12 + a] * w);
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial().getName();
      let look = list.colours[material];
      if (name === "Pouch_Large" && look?.colour === "vertex") look = { colour: "#a18a66", tone: "plaster" };
      if (name === "Stall_Cart_Empty" && material === "MI_Trim_Metal") look = { colour: "#78634d", tone: "wood" };
      if (!look) throw Error(`${name}: no colour for material ${material}`);
      const card = list.cards[material], sink = card ? sinks.card : sinks.solid;
      const P = primitive.getAttribute("POSITION"), N = primitive.getAttribute("NORMAL"), UV = primitive.getAttribute("TEXCOORD_0"), C = primitive.getAttribute("COLOR_0");
      const positions = Array.from({ length: P.getCount() }, (_, i) => point(P.getElement(i, []), 1));
      const indices = primitive.getIndices() ? Array.from(primitive.getIndices().getArray()) : positions.map((_, i) => i);
      const axis = card ? null : grain(positions, indices);
      for (const i of indices) {
        const at = positions[i];
        let n = point(N.getElement(i, []), 0);
        const len = Math.hypot(...n) || 1;
        n = n.map((v) => v / len);
        const amount = card ? 0 : options.jitter ?? .007, p = at.map((v, a) => v + amount * 2 * noise(at[0] * 7 + a * 31, at[1] * 7, at[2] * 7, seed));
        let uv, colour;
        // "all" takes the game's colour over every material, for pots.
        const painted = options.paint === "all" || (options.paint && look.tone === "wood");
        if (card) {
          const t = UV.getElement(i, []), slot = card.slot, inside = (v) => Math.min(.996, Math.max(.004, v));
          uv = [(slot % 2 + inside(t[0])) / 2, (Math.floor(slot / 2) + inside(t[1])) / 2];
          colour = hex(look.colour);
        } else {
          // Box projection in metres; u runs along the piece's long axis wherever the face allows it.
          const face = [0, 1, 2].reduce((best, a) => (Math.abs(n[a]) > Math.abs(n[best]) ? a : best), 0);
          let [u, v] = [0, 1, 2].filter((a) => a !== face);
          if (v === axis[i]) [u, v] = [v, u];
          uv = [at[u] / TILE[look.tone], at[v] / TILE[look.tone] + (face * .37)];
          if (look.colour === "vertex") {
            const c = C.getElement(i, []);
            // The kit's vertex colours are dark for our flat light; lift them towards clay and straw.
            colour = [0, 1, 2].map((a) => Math.min(1, c[a] * 1.7 + .04));
          } else colour = hex(look.colour);
          if (painted) colour = [.78, .78, .78];
        }
        const pick = [...TONE[look.tone ?? "none"], !card && (options.paint === "all" || (options.paint && look.tone === "wood")) ? 255 : 0];
        const vertex = [p.map((v) => Math.round(v * 2000)), n.map((v) => Math.round(v * 127)), uv.map((v) => Math.round(v * 2048)), colour.map((v) => Math.round(v * 255)), pick];
        const key = vertex.join(";");
        let index = sink.keys.get(key);
        if (index === undefined) {
          sink.keys.set(key, (index = sink.keys.size));
          sink.position.push(...p); sink.normal.push(...vertex[1], 0); sink.uv.push(...uv); sink.colour.push(...vertex[3], 255); sink.pick.push(...pick);
        }
        sink.index.push(index);
      }
    }
  }
  if (name === "Stall_Cart_Empty") {
    const shape = stallStock(), sink = sinks.solid;
    for (let i = 0; i < shape.position.length / 3; i++) {
      sink.index.push(sink.position.length / 3);
      sink.position.push(...shape.position.slice(i * 3, i * 3 + 3));
      sink.normal.push(...shape.normal.slice(i * 3, i * 3 + 3).map(n => Math.round(n * 127)), 0);
      sink.uv.push(...shape.uv.slice(i * 2, i * 2 + 2));
      sink.colour.push(...shape.color.slice(i * 3, i * 3 + 3).map(v => Math.round(v * 255)), 255);
      sink.pick.push(...shape.pick.slice(i * 4, i * 4 + 4).map(v => v * 255));
      sink.keys.set(`stock-${i}`, sink.keys.size);
    }
  }
  const mesh = out.createMesh(name);
  for (const [kind, sink] of Object.entries(sinks)) {
    if (!sink.index.length) continue;
    const accessor = (type, array, normalized = false) => out.createAccessor().setType(type).setArray(array).setBuffer(buffer).setNormalized(normalized);
    const primitive = out.createPrimitive().setMaterial(materials[kind])
      .setIndices(accessor("SCALAR", sink.keys.size > 65535 ? new Uint32Array(sink.index) : new Uint16Array(sink.index)))
      .setAttribute("POSITION", accessor("VEC3", new Float32Array(sink.position)))
      .setAttribute("NORMAL", accessor("VEC4", new Int8Array(sink.normal), true))
      .setAttribute("TEXCOORD_0", accessor("VEC2", new Float32Array(sink.uv)))
      .setAttribute("COLOR_0", accessor("VEC4", new Uint8Array(sink.colour), true))
      .setAttribute("_PICK", accessor("VEC4", new Uint8Array(sink.pick), true));
    // NORMAL must be VEC3 for readers; keep the fourth byte only as padding.
    const n3 = new Int8Array(sink.normal.length / 4 * 3);
    for (let i = 0; i < sink.keys.size; i++) n3.set(sink.normal.slice(i * 4, i * 4 + 3), i * 3);
    primitive.getAttribute("NORMAL").setType("VEC3").setArray(n3);
    mesh.addPrimitive(primitive);
    total += sink.index.length / 3;
  }
  scene.addChild(out.createNode(name).setMesh(mesh));
}

await MeshoptEncoder.ready;
out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
mkdirSync(OUT, { recursive: true });
await new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ "meshopt.encoder": MeshoptEncoder }).write(`${OUT}/town.glb`, out);

if (process.argv.includes("--geometry-only")) process.exit(0);

// The leaf, flower and grass cards share one atlas: tone in grey, shape in alpha.
const SIZE = 512, atlas = Buffer.alloc(SIZE * SIZE * 16);
for (const [name, card] of Object.entries(list.cards)) {
  const rgba = execFileSync("ffmpeg", ["-v", "error", "-i", `${PARTS}/${card.file}`, "-vf", `scale=${SIZE}:${SIZE}`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 25 });
  const light = (i) => rgba[i] * .3 + rgba[i + 1] * .6 + rgba[i + 2] * .1;
  const values = [];
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] > 128) values.push(light(i));
  values.sort((a, b) => a - b);
  const low = values[Math.floor(values.length * .18)], high = values[Math.floor(values.length * .7)];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4, to = ((card.slot >> 1) * SIZE + y) * SIZE * 2 + (card.slot % 2) * SIZE + x, v = light(i);
    // Three flat tones, as an engraver would cut them.
    const tone = v < low ? 120 : v < high ? 205 : 255;
    atlas.set([tone, tone, tone, rgba[i + 3]], to * 4);
  }
  if (!values.length) throw Error(`${name}: empty card`);
}
writeFileSync(".cache/town/leaves.pam", Buffer.concat([Buffer.from(`P7\nWIDTH ${SIZE * 2}\nHEIGHT ${SIZE * 2}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), atlas]));
execFileSync("cwebp", ["-quiet", "-q", "82", "-alpha_q", "90", ".cache/town/leaves.pam", "-o", `${OUT}/leaves.webp`]);
console.log(`${scene.listChildren().length} parts, ${total} triangles; town.glb ${(statSync(`${OUT}/town.glb`).size / 1e3).toFixed(0)} kB, leaves.webp ${(statSync(`${OUT}/leaves.webp`).size / 1e3).toFixed(0)} kB`);
