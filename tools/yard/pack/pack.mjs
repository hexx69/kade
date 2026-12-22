import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync,
  rmSync, statSync, writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ImageUtils, NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu,
} from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { inventory } from "./inventory.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(process.env.YARD_SOURCE ?? "public/yard");
const target = resolve(process.env.YARD_TARGET ?? "public/yard-packed");
const cache = resolve(process.env.YARD_CACHE ?? join(here, ".cache"));
const toktx = process.env.TOKTX ?? "toktx";
const estimate = process.argv.includes("--estimate");
const only = process.argv.slice(2).filter((option) => option !== "--estimate");
if (target === source || target.startsWith(source + "/") || source.startsWith(target + "/")) {
  throw new Error("Source and output must be separate trees");
}

mkdirSync(cache, { recursive: true });
const scratch = mkdtempSync(join(cache, "work-"));
const preparation = join(here, "prepare.py");
const version = estimate ? null : spawnSync(toktx, ["--version"], { encoding: "utf8" });
if (version?.error) throw version.error;
if (version && version.status !== 0) throw new Error(version.stderr || "Could not inspect toktx");
const encoderVersion = version ? (version.stdout + version.stderr).trim() : "";
const cacheVersion = createHash("sha256").update(encoderVersion)
  .update(readFileSync(preparation)).update("uastc-mips-v1").digest("hex");
const require = createRequire(import.meta.url);
const basis = resolve(dirname(require.resolve("three")), "../examples/jsm/libs/basis");

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
  "meshopt.decoder": MeshoptDecoder,
});
const entries = [];
const MB = 1e6;

function emit(path, bytes) {
  const out = join(target, path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out + ".tmp", bytes);
  renameSync(out + ".tmp", out);
}

function textureMemory([width, height], block, mips = true) {
  let bytes = 0;
  for (;;) {
    bytes += block ? Math.ceil(width / 4) * Math.ceil(height / 4) * 16 : width * height * 4;
    if (!mips || (width === 1 && height === 1)) return bytes;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
}

function estimatePicture(image, maximum, mips) {
  const mime = ImageUtils.getMimeType(image);
  const size = ImageUtils.getSize(image, mime);
  if (!size) throw new Error("Could not read image dimensions");
  if (!maximum) {
    const bytes = textureMemory(size, false, mips);
    return { before: bytes, after: bytes };
  }
  const scale = Math.min(1, maximum / Math.max(...size));
  const rounded = size.map((dimension) => Math.max(4, Math.round(dimension * scale / 4) * 4));
  return { before: textureMemory(size, false, mips), after: textureMemory(rounded, true) };
}

function encode(image, options) {
  if (estimate) return estimatePicture(image, options.maximum, true);
  const key = createHash("sha256").update(cacheVersion).update(JSON.stringify(options)).update(image).digest("hex");
  const binary = join(cache, key + ".ktx2"), metadata = binary + ".json";
  if (existsSync(binary) && existsSync(metadata)) {
    return { ...JSON.parse(readFileSync(metadata, "utf8")), bytes: readFileSync(binary) };
  }
  const work = mkdtempSync(join(scratch, "texture-"));
  try {
    const input = join(work, "input");
    writeFileSync(input, image);
    const { srgb, flip, cutoff, maximum, quality, rdo } = options;
    const { before, after, levels } = JSON.parse(execFileSync("python3", [
      preparation, input, work, String(maximum), String(Number(flip)), String(cutoff),
    ], { encoding: "utf8" }));
    const output = join(work, "image.ktx2");
    execFileSync(toktx, [
      "--threads", "3", "--encode", "uastc", "--uastc_quality", String(quality),
      "--uastc_rdo_l", String(rdo), "--zcmp", "10", "--assign_oetf", srgb ? "srgb" : "linear",
      "--assign_primaries", srgb ? "bt709" : "none",
      levels.length > 1 ? "--mipmap" : "--genmipmap", output, ...levels,
    ], { stdio: ["ignore", "pipe", "pipe"] });
    const result = { before: textureMemory(before, false), after: textureMemory(after, true) };
    const bytes = readFileSync(output);
    renameSync(output, binary);
    writeFileSync(metadata, JSON.stringify(result));
    return { ...result, bytes };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function quantizeNormals(root) {
  const normals = new Set();
  const other = new Set();
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      for (const semantic of primitive.listSemantics()) {
        const list = /^(NORMAL|TANGENT)$/.test(semantic) ? normals : other;
        list.add(primitive.getAttribute(semantic));
      }
    }
  }
  for (const animation of root.listAnimations()) {
    for (const sampler of animation.listSamplers()) {
      other.add(sampler.getInput());
      other.add(sampler.getOutput());
    }
  }
  for (const skin of root.listSkins()) other.add(skin.getInverseBindMatrices());

  let count = 0;
  for (const accessor of normals) {
    if (other.has(accessor) || !(accessor.getArray() instanceof Float32Array)) continue;
    const values = accessor.getArray();
    // Preserve unusual out-of-range source values rather than silently clipping them.
    if (values.some((value) => !Number.isFinite(value) || Math.abs(value) > 1.00001)) continue;
    accessor.setArray(Int16Array.from(values, (value) => Math.round(Math.max(-1, Math.min(1, value)) * 32767)));
    accessor.setNormalized(true);
    count++;
  }
  return count;
}

function textureOptions(document, texture, file) {
  const edges = document.getGraph().listParentEdges(texture).filter((edge) => edge.getName() !== "textures");
  const color = /^(baseColor|emissive|diffuse|specularColor|sheenColor)Texture$/;
  const roles = edges.map((edge) => edge.getName());
  const srgb = roles.some((role) => color.test(role));
  if (srgb && roles.some((role) => !color.test(role))) {
    throw new Error("One source image is used as both sRGB and linear data: " + roles.join(", "));
  }
  const cuts = edges.filter((edge) => /^(baseColor|diffuse)Texture$/.test(edge.getName()))
    .map((edge) => edge.getParent())
    .filter((material) => material.getAlphaMode && material.getAlphaMode() !== "OPAQUE")
    .map((material) => material.getAlphaMode() === "MASK" ? material.getAlphaCutoff() : 0.42);
  const people = file.startsWith("people/");
  const tree = /^kit\/(?:trees|linden)\.glb$/.test(file);
  const cutoff = cuts[0] ?? (tree && srgb ? 0.45 : 0);
  const delicate = people || tree || cutoff > 0;
  const face = people && edges.some((edge) => /head|face|opac|hair/i.test(edge.getParent().getName()));
  const showcaseCar = /^garage\/(?:polestar|fiat126|sedan71)\.glb$/.test(file);
  const normal = roles.some((role) => /normal/i.test(role));
  return {
    srgb, flip: false, cutoff,
    maximum: face || (tree && srgb) ? 1024 : showcaseCar && srgb ? 768 : srgb ? 512 : 256,
    quality: delicate || normal ? 2 : 1,
    rdo: normal ? 0.65 : delicate ? 0.85 : 2,
  };
}

function writeEntry(file, path, from, bytes, before, after) {
  if (bytes) emit(path, bytes);
  entries.push({ file, path, originalBytes: from, packedBytes: bytes?.length ?? null, originalTextureBytes: before, packedTextureBytes: after });
  if (bytes) console.log(file, (from / MB).toFixed(2), "->", (bytes.length / MB).toFixed(2), "MB");
}

async function packModel(file) {
  const input = join(source, file);
  const original = await io.readAsJSON(input);
  const known = new Set(ALL_EXTENSIONS.map((extension) => extension.EXTENSION_NAME));
  const unknown = (original.json.extensionsUsed ?? []).filter((extension) => !known.has(extension));
  if (unknown.length) throw new Error("Unregistered glTF extensions: " + unknown.join(", "));
  const from = statSync(input).size + (file.endsWith(".gltf")
    ? Object.values(original.resources).reduce((sum, bytes) => sum + bytes.length, 0)
    : 0);
  const document = await io.readJSON(original);
  const root = document.getRoot();
  const textures = root.listTextures();
  let before = 0;
  let after = 0;
  if (textures.length) document.createExtension(KHRTextureBasisu).setRequired(true);
  for (const texture of textures) {
    const result = encode(texture.getImage(), textureOptions(document, texture, file));
    if (!estimate) texture.setImage(result.bytes).setMimeType("image/ktx2").setURI("");
    before += result.before;
    after += result.after;
  }
  const path = file.replace(/\.gltf$/, ".glb");
  if (estimate) return writeEntry(file, path, from, null, before, after);
  const buffers = root.listBuffers();
  if (buffers.length > 1) {
    for (const accessor of root.listAccessors()) accessor.setBuffer(buffers[0]);
    for (const buffer of buffers.slice(1)) buffer.dispose();
  }
  if (quantizeNormals(root)) document.createExtension(KHRMeshQuantization).setRequired(true);
  if (root.listAccessors().length) {
    document.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  }
  const bytes = await io.writeBinary(document);
  writeEntry(file, path, from, bytes, before, after);
}

function packPicture(file) {
  const image = readFileSync(join(source, file));
  if (file.startsWith("kit/relief/") && /-[hs]\.png$/.test(file)) {
    if (estimate) {
      const { before, after } = estimatePicture(image, 0, false);
      return writeEntry(file, file, image.length, null, before, after);
    }
    const work = mkdtempSync(join(scratch, "lossless-"));
    const { before } = JSON.parse(execFileSync("python3", [
      preparation, join(source, file), work, "0", "0", "0",
    ], { encoding: "utf8" }));
    const optimized = readFileSync(join(work, "optimized.png"));
    const memory = textureMemory(before, false, false);
    writeEntry(file, file, image.length, optimized.length < image.length ? optimized : image, memory, memory);
    rmSync(work, { recursive: true, force: true });
    return;
  }
  const base = file.split("/").at(-1);
  const srgb = /(?:^|[_-])diff(?:[_.-]|$)/i.test(base);
  const normal = /(?:^|[_-])nor(?:[_.-]|$)|-n\.png$/i.test(base);
  const reference = /^tex\/(?:asphalt_02|brick_wall_001|leafy_grass)\//.test(file);
  const maximum = file.startsWith("kit/relief/") ? 256
    : reference ? (srgb ? 640 : 512)
    : file.startsWith("buildings/") ? (srgb ? 512 : 384)
    : srgb ? 384 : 256;
  const result = encode(image, {
    srgb, flip: file.startsWith("tex/"), cutoff: 0, maximum,
    quality: normal ? 2 : 1,
    rdo: normal ? 0.65 : srgb ? 1.75 : 1.25,
  });
  writeEntry(file, file.replace(/\.[^.]+$/, ".ktx2"), image.length, result.bytes, result.before, result.after);
}

function packStack({ group, size, layers, files, srgb }) {
  const path = `melt/${group}.ktx2`;
  const inputs = files.map((file) => join(source, "melt", file));
  const from = inputs.reduce((sum, file) => sum + statSync(file).size, 0);
  const before = textureMemory([size, size], false) * layers;
  const after = textureMemory([size, size], true) * layers;
  if (estimate) return writeEntry(path, path, from, null, before, after);
  const work = mkdtempSync(join(scratch, "stack-"));
  try {
    const digest = createHash("sha256").update(cacheVersion).update(JSON.stringify({ group, size, layers, srgb }));
    for (const input of inputs) digest.update(readFileSync(input));
    const cached = join(cache, digest.digest("hex") + ".array.ktx2");
    if (!existsSync(cached)) {
      const cutoff = srgb ? group === "trees" ? 0.45 : 0.4 : 0;
      const pictures = JSON.parse(execFileSync("python3", [
        preparation, "stack", work, String(size), String(layers), String(cutoff), ...inputs,
      ], { encoding: "utf8" }));
      const output = join(work, "stack.ktx2");
      execFileSync(toktx, [
        "--threads", "3", "--layers", String(layers), "--encode", "uastc", "--uastc_quality",
        group.startsWith("people") || group === "trees" ? "2" : "1",
        "--uastc_rdo_l", srgb && group !== "people" && group !== "trees" ? "1.65" : "0.65",
        "--zcmp", "10", "--assign_oetf", srgb ? "srgb" : "linear",
        "--assign_primaries", srgb ? "bt709" : "none", cutoff ? "--mipmap" : "--genmipmap",
        output, ...pictures,
      ], { stdio: ["ignore", "pipe", "pipe"] });
      renameSync(output, cached);
    }
    writeEntry(path, path, from, readFileSync(cached), before, after);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const manifest = inventory(source);
const selected = (file) => only.length === 0 || only.includes(file);
const failures = [];
try {
  if (!estimate) emit(".gitignore", "*\n");
  for (const file of estimate ? [] : ["basis_transcoder.js", "basis_transcoder.wasm", "README.md"]) {
    emit("basis/" + file, readFileSync(join(basis, file)));
  }
  for (const file of estimate ? [] : manifest.metadata) {
    const path = join(target, file);
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(join(source, file), path);
  }

  // Positional paths allow an early visual check without touching the full run.
  const stackJobs = new Map(manifest.stacks.map((stack) => [`melt/${stack.group}.ktx2`, stack]));
  const jobs = [...stackJobs.keys(), ...manifest.models, ...manifest.pictures].filter(selected);
  for (const file of only) if (!jobs.includes(file)) failures.push({ file, error: "Not in the inventory" });
  for (const file of jobs) {
    try {
      if (stackJobs.has(file)) {
        if (!estimate) console.error("Encoding array", file);
        packStack(stackJobs.get(file));
      } else if (/\.gl(?:b|tf)$/.test(file)) await packModel(file);
      else packPicture(file);
    } catch (error) {
      console.error(file, error.message);
      failures.push({ file, error: error.message });
    }
  }
  const report = { entries, failures, missingSourceSpecs: manifest.missing };
  if (estimate) console.log(JSON.stringify(report, null, 2));
  else emit(only.length ? "pack-sample.json" : "pack-report.json", JSON.stringify(report, null, 2) + "\n");
  console.error(`${estimate ? "Estimated" : "Packed"} ${entries.length}/${jobs.length} assets. Missing garage spec sources: ${manifest.missing.join(", ") || "none"}`);
  if (failures.length) process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
