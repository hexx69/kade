import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRTextureBasisu } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { texturePacker } from "../pack/ship-textures.mjs";

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw new Error("Usage: node tools/assets/hound/pack.mjs source.glb destination.glb");
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
  "meshopt.decoder": MeshoptDecoder,
});
const doc = await io.read(source);
const work = mkdtempSync(join(tmpdir(), "hound-pack-"));
try {
  const pack = texturePacker(work, work);
  const texture = doc.getRoot().listTextures()[0];
  const image = join(work, "coat.jpg");
  writeFileSync(image, texture.getImage());
  texture.setImage(pack.image(image, "hound", true, 2048)).setMimeType("image/ktx2").setURI("");
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(destination, doc);
} finally {
  rmSync(work, { recursive: true, force: true });
}
