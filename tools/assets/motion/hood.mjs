// Packs just the CC0 hood's geometry. Colour and cloth shading come from the guard in the game.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const [input, output = "src/kade/assets/guard-hood.bin"] = process.argv.slice(2);
const gltf = JSON.parse(readFileSync(input, "utf8"));
const primitive = gltf.meshes[0].primitives[0];
function read(index, bytesPerElement) {
  const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView];
  const bytes = readFileSync(resolve(dirname(input), gltf.buffers[view.buffer].uri));
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (view.byteStride && view.byteStride !== bytesPerElement) throw new Error("Unexpected interleaved hood buffer");
  return bytes.subarray(start, start + a.count * bytesPerElement);
}
const positions = read(primitive.attributes.POSITION, 12);
const indices = read(primitive.indices, 2);
const header = Buffer.alloc(4);
header.writeUInt32LE(positions.length);
writeFileSync(output, Buffer.concat([header, positions, indices]));
