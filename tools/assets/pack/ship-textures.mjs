import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const prepare = fileURLToPath(new URL("./prepare.py", import.meta.url));
const ktx = process.env.TOKTX ?? (existsSync("/tmp/ktx/usr/local/bin/toktx") ? "/tmp/ktx/usr/local/bin/toktx" : "toktx");
const localPillow = existsSync("/tmp/ktx/python") ? "/tmp/ktx/python" : "";
const env = { ...process.env, PYTHONPATH: [process.env.PYTHONPATH, localPillow].filter(Boolean).join(":") };
const cache = resolve(process.env.KADE_PACK_CACHE ?? join(tmpdir(), "kade-ship-cache"));
const require = createRequire(import.meta.url);

function footprint(bytes) {
  let width = bytes.readUInt32LE(20);
  let height = bytes.readUInt32LE(24);
  const layers = bytes.readUInt32LE(32) || 1;
  const levels = bytes.readUInt32LE(40);
  let pixels = 0;
  for (let mip = 0; mip < levels; mip++) {
    pixels += Math.ceil(width / 4) * Math.ceil(height / 4) * 16;
    width = Math.max(width >> 1, 1);
    height = Math.max(height >> 1, 1);
  }
  return pixels * layers;
}

export function texturePacker(root, output) {
  mkdirSync(cache, { recursive: true });
  const version = process.env.KADE_PACK_CACHE_SEED ?? createHash("sha256").update(readFileSync(prepare))
    .update(readFileSync(fileURLToPath(import.meta.url))).digest("hex");
  const manifest = {};
  const stats = {};
  const add = (group, disk, gpu) => {
    const stat = stats[group] ??= { disk: 0, gpu: 0 };
    stat.disk += disk;
    stat.gpu += gpu;
  };
  const basis = resolve(dirname(require.resolve("three")), "../examples/jsm/libs/basis");
  mkdirSync(join(output, "basis"), { recursive: true });
  for (const name of ["basis_transcoder.js", "basis_transcoder.wasm", "README.md"]) {
    copyFileSync(join(basis, name), join(output, "basis", name));
  }

  function encode(inputs, options, build, group) {
    const hash = createHash("sha256").update(version).update(JSON.stringify(options));
    for (const input of inputs) hash.update(input ? readFileSync(input) : "missing-layer");
    const entry = join(cache, hash.digest("hex") + ".ktx2");
    if (!existsSync(entry)) {
      const work = mkdtempSync(join(cache, "encode-"));
      try {
        const images = build(work);
        const compression = options.etc
          ? ["--encode", "etc1s", "--clevel", "1", "--qlevel", String(options.qlevel ?? 220)]
          : ["--encode", "uastc", "--uastc_quality", "0", "--uastc_rdo_l", String(options.rdo), "--zcmp", "6"];
        const args = [
          "--threads", "4", ...compression,
          "--assign_oetf", options.srgb ? "srgb" : "linear",
          "--assign_primaries", options.srgb ? "bt709" : "none",
          options.explicit ? "--mipmap" : "--genmipmap",
        ];
        if (options.layers) args.push("--layers", String(options.layers));
        const destination = join(work, "texture.ktx2");
        execFileSync(ktx, [...args, destination, ...images], { maxBuffer: 1024 * 1024 });
        copyFileSync(destination, entry + ".tmp");
        copyFileSync(entry + ".tmp", entry);
        rmSync(entry + ".tmp");
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    }
    const bytes = readFileSync(entry);
    add(group, bytes.length, footprint(bytes));
    return bytes;
  }

  const prepareImages = (args) => JSON.parse(execFileSync("python3", [prepare, ...args], {
    env, encoding: "utf8", maxBuffer: 1024 * 1024,
  }));

  function image(input, group, srgb, maximum, flip = false, etc = false, qlevel, cutoff = 0) {
    const options = { srgb, maximum, rdo: srgb ? 2.35 : 1.0, explicit: Boolean(cutoff), flip, ...(cutoff ? { cutoff } : {}), ...(etc ? { etc } : {}), ...(qlevel ? { qlevel } : {}) };
    return encode([input], options, (work) => prepareImages([input, work, String(maximum), flip ? "1" : "0", String(cutoff)]).levels, group);
  }

  function picture(source, logical, srgb, maximum, flip = false) {
    const path = logical.replace(/\.[^.]+$/, ".ktx2");
    const road = srgb && /^tex\/asphalt_02\//.test(logical);
    const brick = logical === "tex/brick_wall_001/diff-1k.jpg";
    const bytes = image(join(root, source), logical.split("/")[0], srgb, maximum, flip,
      srgb && !brick, road ? 255 : undefined);
    const destination = join(output, path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, bytes);
    manifest[logical] = { path, srgb };
  }

  function stacks(meltRoot) {
    const index = JSON.parse(readFileSync(join(meltRoot, "index.json"), "utf8"));
    const shipped = {};
    const sizes = { cars: 640, people: 1024, trees: 1024, props: 512, "people-n": 384 };
    for (const [group, item] of Object.entries(index)) {
      shipped[group] = { layers: item.layers, packed: true };
      for (const [name, sourceList, legacyList] of [
        [group, item.sources, item.files],
        ...(item.normalSources || item.normals ? [[group + "-n", item.normalSources, item.normals]] : []),
      ]) {
        console.log("Encoding", name, item.layers, "layers");
        const srgb = !name.endsWith("-n");
        const cutoff = !srgb ? 0 : name === "trees" ? 0.45 : 0.4;
        const size = sourceList ? Math.min(item.size, sizes[name]) : item.size;
        const inputs = (sourceList ?? legacyList).map((file) => file && join(meltRoot, file));
        const options = { srgb, size, layers: item.layers, explicit: Boolean(cutoff), rdo: name === "people" ? 5.5 : srgb ? 2.5 : 0.8, cutoff, ...(name === "props" ? { etc: true } : {}) };
        const bytes = encode(inputs, options, (work) => {
          if (!sourceList) return prepareImages(["stack", work, String(size), String(item.layers), String(cutoff), ...inputs]);
          const sources = join(work, "layers.json");
          writeFileSync(sources, JSON.stringify(inputs));
          return prepareImages(["layers", work, String(size), String(cutoff), sources]);
        }, name);
        writeFileSync(join(output, "melt", name + ".ktx2"), bytes);
      }
    }
    writeFileSync(join(output, "melt/index.json"), JSON.stringify(shipped));
  }

  function report() {
    writeFileSync(join(output, "textures.json"), JSON.stringify(manifest));
    return stats;
  }
  return { stacks, picture, image, add, report };
}
