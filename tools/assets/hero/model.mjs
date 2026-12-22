import { NodeIO } from "@gltf-transform/core";
import { readFile, mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";

const [input, maps, output] = process.argv.slice(2);
const io = new NodeIO();
const doc = await io.read(input);
const root = doc.getRoot();
await mkdir(output, { recursive: true });
for (const m of root.listMaterials()) {
  const name = m.getName();
  for (const kind of ["color", "normal"]) {
    if (kind === "normal" && name.includes("opacity")) continue;
    const mask = name.includes("opacity");
    const file = name + "_" + kind + (mask ? ".png" : ".jpg");
    const t = doc.createTexture(file).setMimeType(mask ? "image/png" : "image/jpeg")
      .setImage(await readFile(join(maps, file)));
    if (kind === "color") m.setBaseColorTexture(t);
    else m.setNormalTexture(t);
  }
  m.getMetallicRoughnessTexture()?.dispose();
}
const eye = root.listMaterials().find(m => /head/.test(m.getName())).clone()
  .setName("hero_eye").setNormalTexture(null);
for (const node of root.listNodes()) {
  const skin = node.getSkin();
  if (!skin || !node.getMesh()) continue;
  const eyeJoints = skin.listJoints().map(j => /[LR]Eye$/.test(j.getName()));
  for (const primitive of node.getMesh().listPrimitives()) {
    if (!/head/.test(primitive.getMaterial().getName())) continue;
    const index = primitive.getIndices();
    const data = index.getArray();
    const joints = primitive.getAttribute("JOINTS_0").getArray();
    const weights = primitive.getAttribute("WEIGHTS_0").getArray();
    const body = [], eyes = [];
    const isEye = vertex => {
      let weight = 0;
      for (let i = vertex * 4; i < vertex * 4 + 4; i++) if (eyeJoints[joints[i]]) weight += weights[i];
      return weight > .95;
    };
    for (let i = 0; i < data.length; i += 3) {
      const a = data[i], b = data[i + 1], c = data[i + 2];
      (isEye(a) && isEye(b) && isEye(c) ? eyes : body).push(a, b, c);
    }
    if (!eyes.length) continue;
    const eyeIndex = index.clone().setArray(new data.constructor(eyes));
    const headIndex = index.clone().setArray(new data.constructor(body));
    node.getMesh().addPrimitive(primitive.clone().setMaterial(eye).setIndices(eyeIndex));
    primitive.setIndices(headIndex);
    if (!index.listParents().some(p => p.propertyType === "Primitive")) index.dispose();
    console.log(node.getName(), eyes.length / 3, "eye triangles");
  }
}
for (const t of root.listTextures()) {
  if (!t.listParents().some(p => p.propertyType === "Material")) t.dispose();
}
await io.write(join(output, "player.glb"), doc);
await copyFile(new URL("../../../raw/people/ROCKETBOX-LICENSE.md", import.meta.url), join(output, "ROCKETBOX-LICENSE.md"));
