// Build a complete city tree before replacing the one served by Vite.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { removeShopFittings } from "./assets/pack/shop-fittings.mjs";
import { texturePacker } from "./assets/pack/ship-textures.mjs";

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder,
});
const R = "raw/", meltRoot = process.env.KADE_MELT_INPUT ?? R + "melt";
const staging = mkdtempSync(join(tmpdir(), "kade-city-"));
const O = staging + "/city/";
mkdirSync(O);
const pack = texturePacker(R, O);
const place = (path) => {
  const out = O + path;
  mkdirSync(dirname(out), { recursive: true });
  return out;
};
const copy = (path) => cpSync(R + path, place(path));
const list = (directory, pattern, root = R) => readdirSync(root + directory)
  .filter((name) => pattern.test(name)).map((name) => directory + "/" + name);
const code = (file) => readFileSync("src/world/" + file, "utf8");
const buildingIndex = R + "buildings/index.json";
const buildings = existsSync(buildingIndex) ? JSON.parse(readFileSync(buildingIndex, "utf8")) : [];
const rooms = new Map(buildings.filter((house) => house.room).map((house) => [`buildings/${house.name}.glb`, house.room]));

async function glb(path, source = R + path, bare = false) {
  const document = await io.read(source);
  const root = document.getRoot();
  if (rooms.has(path)) {
    const removed = removeShopFittings(document, rooms.get(path));
    if (!removed) throw new Error("No old shop fittings found in " + path);
  }
  const pictures = root.listTextures();
  if (bare || path.startsWith("yard/")) {
    for (const picture of pictures) picture.dispose();
  } else if (pictures.length) {
    document.createExtension(KHRTextureBasisu).setRequired(true);
    for (const picture of pictures) {
      const roles = document.getGraph().listParentEdges(picture).map((edge) => edge.getName());
      const srgb = roles.some((role) => /^(baseColor|emissive|specularColor|sheenColor)Texture$/.test(role));
      const input = join(staging, "embedded-image");
      writeFileSync(input, picture.getImage());
      const hero = path.startsWith("hero/");
      const hair = hero && /opacity|hair/i.test(picture.getName());
      const head = hero && /head/i.test(picture.getName());
      const maximum = hero ? (hair ? 1024 : srgb ? 2048 : 1536) : (srgb ? 768 : 512);
      const cutoff = hair ? root.listMaterials().find(material => material.getBaseColorTexture() === picture)?.getAlphaCutoff() ?? 0 : 0;
      const bytes = pack.image(input, path.split("/")[0], srgb, maximum,
        false, hero && srgb && !head && !hair, undefined, cutoff);
      picture.setImage(bytes).setMimeType("image/ktx2").setURI("");
    }
  }
  let quantized = false;
  for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
    const normal = primitive.getAttribute("NORMAL");
    if (normal?.getArray() instanceof Float32Array) {
      normal.setArray(Int8Array.from(normal.getArray(), (value) => Math.round(Math.max(-1, Math.min(1, value)) * 127))).setNormalized(true);
      quantized = true;
    }
  }
  if (quantized) document.createExtension(KHRMeshQuantization).setRequired(true);
  document.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(place(path), document);
}

// `pnpm ship hero/player.glb` packs only what is named, into the city that is already there
if (process.argv.length > 2) {
  const paths = process.argv.slice(2);
  try {
    for (const path of paths) {
      if (path === "hero/vera.json" || path === "buildings/index.json" || /^yard\/(atlas\.png|[^/]+\/(index\.json|CREDITS\.md))$/.test(path)) copy(path);
      else await glb(path);
    }
    for (const path of paths) {
      mkdirSync(dirname("public/city/" + path), { recursive: true });
      cpSync(O + path, "public/city/" + path);
      console.log(path, statSync("public/city/" + path).size);
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  process.exit(0);
}

function libraryPictures(files) {
  for (const file of files) {
    const high = file.replace("_1k.", "_2k.");
    const selected = existsSync(R + high) ? high : file;
    const srgb = /_diff_/.test(file);
    // Roofs and distant paint carry less screen detail than brick at eye level.
    const cap = file.includes("asphalt_02") ? 512
      : file.includes("red_brick_03") && !file.includes("_arm_") ? (srgb ? 2048 : 1536) : 1024;
    pack.picture(selected, file, srgb, cap);
  }
}

try {
  mkdirSync(O + "melt");
  pack.stacks(meltRoot);
  const meltDirectories = ["garage", "people", "kit"];
  for (const dir of meltDirectories) for (const file of list(dir, /\.glb$/, meltRoot + "/")) {
    if (!/vette/.test(file)) await glb("melt/" + file, join(meltRoot, file));
  }
  for (const dir of readdirSync(join(meltRoot, "models"))) {
    const path = `models/${dir}/${dir}.glb`;
    await glb("melt/" + path, join(meltRoot, path));
  }
  for (const file of list("buildings", /\.glb$/)) await glb(file);
  if (existsSync(R + "yard")) {
    copy("yard/atlas.png");
    for (const pack of ["shops", "fixtures", "facade", "street", "roof", "carry"]) {
      if (!existsSync(R + "yard/" + pack)) continue;
      for (const file of list("yard/" + pack, /\.glb$/)) await glb(file);
      for (const name of ["index.json", "CREDITS.md"]) {
        const path = "yard/" + pack + "/" + name;
        if (existsSync(R + path)) copy(path);
      }
    }
  }
  copy("buildings/index.json");
  copy("buildings/materials.json");
  const materialMaps = Object.values(JSON.parse(readFileSync(R + "buildings/materials.json")))
    .flatMap((material) => [material.map, material.normal, material.arm]).filter(Boolean);
  libraryPictures([...new Set(materialMaps)].map((file) => "buildings/tex/" + file));

  await glb("kit/downtown.glb");
  await glb("people/motions.glb");
  copy("people/motions.json");
  copy("garage/specs.json");
  const relief = JSON.parse(readFileSync(R + "kit/relief/list.json"));
  copy("kit/relief/list.json");
  for (const surface of relief.list.filter((name) => name.startsWith("downtown"))) {
    for (const channel of ["h", "s"]) {
      const path = `kit/relief/${surface}-${channel}.png`;
      copy(path);
      const header = readFileSync(R + path);
      pack.add("relief data", header.length, header.readUInt32BE(16) * header.readUInt32BE(20) * 4);
    }
    const path = `kit/relief/${surface}-n.png`;
    pack.picture(path, path, false, 256);
  }
  const names = new Set([
    ...Array.from(code("city.ts").matchAll(/floor\("([a-z0-9_]+)"/g), (match) => match[1]),
    ...Array.from(code("shed.ts").matchAll(/(?:surface|set)\("([a-z0-9_]+)"/g), (match) => match[1]),
    "asphalt_02", "concrete_pavement", "concrete_floor_worn_001", "brick_wall_001",
  ]);
  for (const name of names) for (const channel of ["diff", "nor", "arm"]) {
    const close = /^(?:asphalt_02|brick_wall_001)$/.test(name);
    const pavement = /^concrete_pavement(?:_03)?$/.test(name);
    const maximum = channel === "arm" ? (close ? 1024 : 512)
      : close ? (channel === "nor" ? 1536 : 2048)
      : pavement && channel === "diff" ? 1536 : /grass|mud_leaves|gravel/.test(name) && channel === "nor" ? 512 : 1024;
    pack.picture(`tex/${name}/${channel}.jpg`, `tex/${name}/${channel}-1k.jpg`, channel === "diff", maximum, true);
  }
  if (existsSync(R + "hero/vera.glb")) { await glb("hero/vera.glb"); copy("hero/vera.json"); }
  if (existsSync(R + "hero/player.glb")) { await glb("hero/player.glb"); copy("hero/motion.json"); for (const file of list("hero", /(NOTICE|LICENSE)\.md$/)) copy(file); }
  if (/furniture\//.test(code("catalog.ts")) && existsSync(R + "furniture/index.json")) {
    for (const file of list("furniture", /\.glb$/)) await glb(file, R + file, true);
    copy("furniture/index.json");
    copy("furniture/materials.json");
    libraryPictures(list("furniture/tex", /_1k\.(jpg|png|webp)$/));
  }
  if (/dirt\(/.test(code("world.ts")) && existsSync(R + "dirt/atlas.json")) {
    for (const file of list("dirt", /^(atlas\.json|paint\.webp|paper\.webp|wear\.webp|.*-lod\.glb)$/)) copy(file);
  }
  for (const file of ["voice-index.json", "voice-webm.bin", "voice-aac.bin"]) copy("audio/" + file);

  const stats = pack.report();
  const disk = readdirSync(O, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile()).reduce((sum, file) => sum + statSync(join(file.parentPath, file.name)).size, 0);
  const gpu = Object.values(stats).reduce((sum, group) => sum + group.gpu, 0);
  console.log(JSON.stringify({ disk, gpu, textures: stats }, null, 2));
  if (disk > 170e6 || gpu > 450e6) throw new Error("City exceeds its disk or texture memory budget");

{ const e = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), all = { ...JSON.parse(readFileSync(R + "cars/credits.json")), ...JSON.parse(readFileSync(R + "kit/credits.json")) }, used = new Set([...readdirSync(O + "melt/garage"), ...readdirSync(O + "melt/kit"), "downtown", "traffic", "service"].map((f) => f.replace(".glb", ""))), rows = Object.entries(all).filter(([k]) => used.has(k)).map(([, c]) => `<li><a href="${e(c.url)}">${e(c.title)}</a> by ${e(c.author)}, ${e(c.license)} 4.0. Changed: converted, simplified, pictures merged, badges removed where possible.</li>`).join("\n");
  writeFileSync("public/credits.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Credits · KADE</title><link rel="icon" href="/favicon.svg?v=2"><style>@font-face{font-family:Geist;src:url(/ui/assets/Geist.woff2);font-weight:100 900}body{font:400 15px/1.7 Geist,system-ui;background:#090a0c;color:#a6aeb7;max-width:820px;margin:6vh auto;padding:0 5vw}a{color:#8ce7ff;text-underline-offset:3px}h1,h2{font-weight:540;color:#f3f5f6;letter-spacing:-.04em}h1{font-size:clamp(40px,5vw,72px);line-height:1}h2{border-top:1px solid #ffffff21;padding-top:1em}li{margin-bottom:.85em}</style><a href="/">← Main menu</a><h1>Credits</h1><h2>Cars, far towers, street objects, trees</h2><ul>${rows}</ul><h2>People and motions</h2><p><a href="https://github.com/microsoft/Microsoft-Rocketbox">Microsoft Rocketbox</a>, copyright (c) 2020 Microsoft, MIT licence.</p><h2>Houses, street furniture, graffiti and posters</h2><p>Made for this game in Blender, with surfaces and some fittings from <a href="https://polyhaven.com">Poly Haven</a>, CC0.</p><h2>Sky and haze</h2><p>Atmosphere by Prasenjit Nayak, from <a href="https://github.com/StarKnightt/world-taste">world-taste</a>, MIT licence.</p><h2>Voices</h2><p>Spoken by a machine: Kokoro-82M, Apache 2.0.</p><h2>Software</h2><p>three.js, Rapier, meshoptimizer.</p></html>`); }

  const current = "public/city";
  const previous = join(staging, "previous");
  if (existsSync(current)) renameSync(current, previous);
  try {
    renameSync(staging + "/city", current);
  } catch (error) {
    if (existsSync(previous)) renameSync(previous, current);
    throw error;
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
