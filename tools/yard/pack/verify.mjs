import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const source = process.env.YARD_SOURCE ?? "public/yard";
const target = process.env.YARD_TARGET ?? "public/yard-packed";
const report = JSON.parse(readFileSync(join(target, process.argv[2] ?? "pack-report.json"), "utf8"));
assert.deepEqual(report.failures, []);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

function view(array) {
  return Buffer.from(array.buffer, array.byteOffset, array.byteLength);
}

function ktx(bytes, srgb, layers = 0) {
  const data = view(bytes);
  assert.equal(data.subarray(0, 12).toString("hex"), "ab4b5458203230bb0d0a1a0a");
  const width = data.readUInt32LE(20);
  const height = data.readUInt32LE(24);
  assert.ok(width > 0 && height > 0 && width % 4 === 0 && height % 4 === 0);
  assert.equal(data.readUInt32LE(32), layers, "KTX2 layer count");
  assert.equal(data.readUInt32LE(40), Math.floor(Math.log2(Math.max(width, height))) + 1);
  assert.equal(data.readUInt32LE(44), 2, "UASTC uses Zstandard supercompression");
  const dfd = data.readUInt32LE(48);
  assert.equal(data[dfd + 12], 166, "UASTC color model");
  if (srgb !== undefined) assert.equal(data[dfd + 14], srgb ? 2 : 1, "KTX2 transfer function");
}

function sameList(original, packed, check) {
  assert.equal(packed.length, original.length);
  original.forEach((item, index) => check(item, packed[index]));
}

function sameProperty(a, b) {
  assert.equal(b.getName(), a.getName());
  assert.deepEqual(b.getExtras(), a.getExtras());
}

function exactAccessor(a, b) {
  if (!a) return assert.equal(b, a);
  sameProperty(a, b);
  assert.equal(b.getType(), a.getType());
  assert.equal(b.getNormalized(), a.getNormalized());
  assert.equal(b.getComponentType(), a.getComponentType());
  assert.ok(view(a.getArray()).equals(view(b.getArray())), "Accessor contents changed");
}

function indices(a, b, triangles) {
  if (!triangles || !a || !b) return exactAccessor(a, b);
  const from = a.getArray();
  const to = b.getArray();
  assert.equal(to.length, from.length);
  for (let i = 0; i < from.length; i += 3) {
    const offset = to[i] === from[i] ? 0 : to[i] === from[i + 1] ? 1 : 2;
    assert.ok(to[i] === from[i + offset] && to[i + 1] === from[i + (offset + 1) % 3] &&
      to[i + 2] === from[i + (offset + 2) % 3], "Triangle order or winding changed");
  }
}

async function verifyModel(file, path) {
  const from = await io.read(join(source, file));
  const to = await io.read(join(target, path));
  const a = from.getRoot(), b = to.getRoot();
  assert.deepEqual(b.getExtras(), a.getExtras());
  assert.deepEqual(b.getAsset().extras, a.getAsset().extras);
  const sourceNodes = a.listNodes(), packedNodes = b.listNodes();
  const nodeIds = (nodes, list) => nodes.map((node) => list.indexOf(node));
  sameList(sourceNodes, packedNodes, (left, right) => {
    sameProperty(left, right);
    assert.deepEqual(nodeIds(left.listChildren(), sourceNodes), nodeIds(right.listChildren(), packedNodes));
  });
  sameList(a.listMaterials(), b.listMaterials(), (left, right) => {
    sameProperty(left, right);
    const factors = [
      "getBaseColorFactor", "getEmissiveFactor", "getMetallicFactor", "getRoughnessFactor",
      "getNormalScale", "getOcclusionStrength", "getAlphaMode", "getAlphaCutoff", "getDoubleSided",
    ];
    for (const factor of factors) assert.deepEqual(left[factor](), right[factor]());
  });
  sameList(a.listSkins(), b.listSkins(), (left, right) => {
    sameProperty(left, right);
    assert.deepEqual(nodeIds(left.listJoints(), sourceNodes), nodeIds(right.listJoints(), packedNodes));
    assert.equal(sourceNodes.indexOf(left.getSkeleton()), packedNodes.indexOf(right.getSkeleton()));
    exactAccessor(left.getInverseBindMatrices(), right.getInverseBindMatrices());
  });
  sameList(a.listAnimations(), b.listAnimations(), (left, right) => {
    sameProperty(left, right);
    const sourceSamplers = left.listSamplers(), packedSamplers = right.listSamplers();
    sameList(sourceSamplers, packedSamplers, (x, y) => {
      sameProperty(x, y);
      assert.equal(x.getInterpolation(), y.getInterpolation());
      exactAccessor(x.getInput(), y.getInput());
      exactAccessor(x.getOutput(), y.getOutput());
    });
    sameList(left.listChannels(), right.listChannels(), (x, y) => {
      sameProperty(x, y);
      assert.equal(x.getTargetPath(), y.getTargetPath());
      assert.equal(sourceNodes.indexOf(x.getTargetNode()), packedNodes.indexOf(y.getTargetNode()));
      assert.equal(sourceSamplers.indexOf(x.getSampler()), packedSamplers.indexOf(y.getSampler()));
    });
  });
  sameList(a.listMeshes(), b.listMeshes(), (left, right) => {
    sameProperty(left, right);
    sameList(left.listPrimitives(), right.listPrimitives(), (x, y) => {
      sameProperty(x, y);
      assert.equal(x.getMode(), y.getMode());
      indices(x.getIndices(), y.getIndices(), x.getMode() === 4);
      assert.deepEqual(x.listSemantics().sort(), y.listSemantics().sort());
      for (const semantic of x.listSemantics()) {
        const original = x.getAttribute(semantic), packed = y.getAttribute(semantic);
        if (!/^(NORMAL|TANGENT)$/.test(semantic) || original.getComponentType() === packed.getComponentType()) {
          exactAccessor(original, packed);
          continue;
        }
        assert.equal(packed.getNormalized(), true);
        assert.equal(packed.getCount(), original.getCount());
        const values = original.getArray(), quantized = packed.getArray();
        for (let i = 0; i < values.length; i++) assert.ok(Math.abs(values[i] - quantized[i] / 32767) < 0.00002);
      }
    });
  });
  sameList(a.listTextures(), b.listTextures(), (original, packed) => {
    sameProperty(original, packed);
    assert.equal(packed.getMimeType(), "image/ktx2");
    const roles = from.getGraph().listParentEdges(original).map((edge) => edge.getName());
    ktx(packed.getImage(), roles.some((slot) => /^(baseColor|emissive|diffuse|specularColor|sheenColor)Texture$/.test(slot)));
  });
}

const index = JSON.parse(readFileSync(join(source, "melt/index.json"), "utf8"));
for (const { file, path } of report.entries) {
  try {
    if (path.endsWith(".glb")) await verifyModel(file, path);
    if (path.startsWith("melt/") && path.endsWith(".ktx2")) {
      const group = path.slice("melt/".length, -".ktx2".length);
      ktx(readFileSync(join(target, path)), !group.endsWith("-n"), index[group.replace(/-n$/, "")].layers);
    } else if (path.endsWith(".ktx2")) {
      ktx(readFileSync(join(target, path)), /(?:^|[_/-])diff(?:[_.-]|$)/i.test(file));
    }
  } catch (error) {
    throw new Error(`Asset verification failed for ${path}: ${error.message}`, { cause: error });
  }
}
console.log(`Verified ${report.entries.length} asset entries with Three.js's Meshopt decoder.`);
