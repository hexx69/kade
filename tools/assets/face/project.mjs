// Decode just the source meshes required by carve.py, including meshopt and normalized accessors.
import { writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

const [kade, rock, output] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder });

function project(node) {
  const primitive = node.getMesh().listPrimitives()[0];
  const position = primitive.getAttribute("POSITION");
  const uv = primitive.getAttribute("TEXCOORD_0");
  const point = [], texel = [];
  const positions = [], uvs = [];
  for (let i = 0; i < position.getCount(); i++) {
    positions.push(...position.getElement(i, point));
    uvs.push(...uv.getElement(i, texel));
  }
  return { positions, uvs, indices: Array.from(primitive.getIndices().getArray()) };
}

const hero = (await io.read(kade)).getRoot().listNodes();
const shell = (await io.read(rock)).getRoot().listNodes();
const take = (nodes, name) => project(nodes.find((node) => node.getName() === name));
writeFileSync(output, JSON.stringify({
  head: take(hero, "Head"),
  curls: take(hero, "Curls"),
  eyes: take(hero, "Eyes"),
  far: take(shell, "far"),
  near: take(shell, "near"),
}));
