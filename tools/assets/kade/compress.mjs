import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const [file, images, target] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
  "meshopt.decoder": MeshoptDecoder,
});
const doc = await io.read(file);
for (const texture of doc.getRoot().listTextures()) {
  texture.setImage(readFileSync(join(images, texture.getName() + ".ktx2"))).setMimeType("image/ktx2");
}
for (const mesh of doc.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const normal = primitive.getAttribute("NORMAL");
  normal.setArray(Int8Array.from(normal.getArray(), (value) => Math.round(Math.max(-1, Math.min(1, value)) * 127)))
    .setNormalized(true);
}
doc.createExtension(KHRTextureBasisu).setRequired(true);
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(target, doc);
const bytes = statSync(target).size;
if (bytes > 8_000_000) throw new Error(`Kade is ${bytes} bytes, above the 8 MB budget`);
console.log(`Kade is ${bytes} bytes`);
