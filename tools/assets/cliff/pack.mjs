// node tools/assets/cliff/pack.mjs COAST_DIRECTORY OUTPUT_DIRECTORY
// Reuse completed coast bakes. The smaller 1024px bakes live under cliff-work.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const [coast, output] = process.argv.slice(2);
mkdirSync(output, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const names = ["mountainside", "rock_face_01", "rock_face_02", "namaqualand_cliff_01", "boulder_01"];

for (const name of names) {
  const source = (level) => {
    const filename = `${name}-${level}.glb`;
    const reused = join(coast, "bake", filename);
    return existsSync(reused) ? reused : join(coast, "cliff-work/bake", filename);
  };
  const doc = new Document();
  const scene = doc.createScene(), buffer = doc.createBuffer();
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  for (const [label, level, limit] of name === "boulder_01" ? [["near", 1, 850], ["far", 1, 170]] : [["far", 1, 1200], ["near", 1, 2800]]) {
    const primitive = (await io.read(source(level))).getRoot().listMeshes()[0].listPrimitives()[0];
    const p = primitive.getAttribute("POSITION").getArray();
    const uv = primitive.getAttribute("TEXCOORD_0").getArray();
    const n = primitive.getAttribute("NORMAL").getArray();
    const original = Uint32Array.from(primitive.getIndices().getArray());
    const [indices] = MeshoptSimplifier.simplifyWithAttributes(original, p, 3, uv, 2, [.24, .24], null,
      Math.min(original.length, limit * 3), .12, ["Permissive"]);
    const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, false);
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), texcoord = new Float32Array(count * 2);
    for (let old = 0; old < remap.length; old++) {
      const index = remap[old];
      if (index === 0xffffffff) continue;
      position.set(p.subarray(old * 3, old * 3 + 3), index * 3);
      normal.set(n.subarray(old * 3, old * 3 + 3), index * 3);
      texcoord.set(uv.subarray(old * 2, old * 2 + 2), index * 2);
    }
    const attr = (array, type) => doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
    const mesh = doc.createPrimitive().setIndices(attr(Uint16Array.from(indices), "SCALAR"))
      .setAttribute("POSITION", attr(position, "VEC3")).setAttribute("NORMAL", attr(normal, "VEC3"))
      .setAttribute("TEXCOORD_0", attr(texcoord, "VEC2"));
    scene.addChild(doc.createNode(label).setMesh(doc.createMesh().addPrimitive(mesh)));
    console.log(name, label, indices.length / 3);
  }
  writeFileSync(join(output, `${name}.glb`), await io.writeBinary(doc));
}
