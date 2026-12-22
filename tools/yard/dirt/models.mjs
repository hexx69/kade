import { NodeIO } from "@gltf-transform/core";
import { MeshoptSimplifier } from "meshoptimizer";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

await MeshoptSimplifier.ready;
const root = "public/yard/dirt";
const io = new NodeIO();
for (const [source, output, target, pixels] of [
  ["pigeon", "pigeon-lod", 1100, 512],
  ["clothesline", "washing-lod", 1850, 512],
]) {
  const doc = await io.read(`${root}/${source}.glb`);
  const scene = doc.getRoot().getDefaultScene();
  const mesh = doc.getRoot().listMeshes()[0];
  const prim = mesh.listPrimitives()[0], material = prim.getMaterial();
  const pos = prim.getAttribute("POSITION"), positions = pos.getArray();
  let indices = Uint32Array.from(prim.getIndices().getArray());
  if (source === "clothesline") {
    const keep = [];
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = indices.subarray(i, i + 3);
      if (triangle.every(j => positions[j * 3 + 1] > .83 && Math.abs(positions[j * 3]) < 1.22)) keep.push(...triangle);
    }
    indices = Uint32Array.from(keep);
    const body = doc.getRoot().listNodes().find(node => node.getMesh() === mesh);
    scene.addChild(body);
    for (const node of doc.getRoot().listNodes()) if (node !== body) node.dispose();
    for (const item of doc.getRoot().listMeshes()) if (item !== mesh) item.dispose();
  }
  let [result] = MeshoptSimplifier.simplify(indices, positions, 3, target * 3, .023, ["Permissive", "RegularizeLight"]);
  if (result.length > target * 3 * 1.15) [result] = MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, target * 3, .09);
  const [map, count] = MeshoptSimplifier.compactMesh(result);
  const normalize = source === "pigeon" ? .167 : .66;
  for (const semantic of prim.listSemantics()) {
    const accessor = prim.getAttribute(semantic), size = accessor.getElementSize(), values = accessor.getArray();
    const compact = new Float32Array(count * size);
    for (let i = 0; i < map.length; i++) {
      const dest = map[i];
      if (dest === 0xffffffff) continue;
      for (let k = 0; k < size; k++) {
        let value = values[i * size + k];
        if (semantic === "POSITION") value = (value + (k === 1 ? source === "pigeon" ? .87713 : -1.59 : 0)) * normalize;
        compact[dest * size + k] = value;
      }
    }
    accessor.setArray(compact);
  }
  prim.getIndices().setArray(Uint16Array.from(result));
  const keep = new Set([material.getBaseColorTexture(), material.getNormalTexture()]);
  material.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(.86);
  for (const t of doc.getRoot().listTextures()) {
    if (!keep.has(t)) { t.dispose(); continue; }
    const tmp = `${root}/resize-source.jpg`, small = `${root}/resize-target.jpg`;
    writeFileSync(tmp, t.getImage());
    if (process.platform === "darwin") execFileSync("sips", ["-Z", String(pixels), tmp, "--out", small]);
    else execFileSync("python3", ["-c", "from PIL import Image; import sys; im=Image.open(sys.argv[1]); im.thumbnail((512,512)); im.save(sys.argv[2],quality=91)", tmp, small]);
    t.setImage(readFileSync(small));
    rmSync(tmp); rmSync(small);
  }
  for (const item of doc.getRoot().listMaterials()) if (item !== material) item.dispose();
  for (const item of doc.getRoot().listAccessors()) if (!item.listParents().includes(prim)) item.dispose();
  if (!scene.listChildren().length || result.length < 300) throw new Error(`Invalid prop ${source}`);
  await io.write(`${root}/${output}.glb`, doc);
  console.log(output, result.length / 3, "triangles", count, "vertices");
}
