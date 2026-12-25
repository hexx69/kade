import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

const [original, replacement] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const old = (await io.read(original)).getRoot();
const next = (await io.read(replacement)).getRoot();

function rig(root) {
  const [skin] = root.listSkins();
  const joints = skin.listJoints();
  assert.equal(joints.length, 80);
  const markers = ["SwordHip", "SwordHand", "ShieldBack", "ShieldHand"];
  const locals = (node) => [node.getName(), node.getParentNode()?.getName(), node.getMatrix()];
  return {
    joints: joints.map(locals),
    markers: markers.map((name) => locals(root.listNodes().find((node) => node.getName() === name))),
    inverseBind: skin.getInverseBindMatrices().getArray(),
  };
}

assert.deepEqual(rig(next), rig(old));
assert.ok(statSync(replacement).size < 5_000_000);

for (const [lod, limit, draws] of [["near", 65_000, 8], ["middle", 22_000, 8], ["far", 5_000, 6]]) {
  const group = (root) => root.listNodes().find((node) => node.getExtras().lod === lod);
  const before = group(old), after = group(next);
  assert.deepEqual(after.getExtras(), before.getExtras());
  const props = (node, name) => node.listChildren().find((child) => child.getName() === name).getMesh();
  for (const name of ["Sword", "Shield", "Cloak"]) {
    assert.equal(props(after, name).listPrimitives().length, 1);
  }

  const beforeCape = props(before, "Cloak"), afterCape = props(after, "Cloak");
  assert.deepEqual(afterCape.getExtras(), beforeCape.getExtras());
  assert.deepEqual(afterCape.getWeights(), beforeCape.getWeights());
  const [a] = beforeCape.listPrimitives(), [b] = afterCape.listPrimitives();
  for (const attr of ["POSITION", "JOINTS_0", "WEIGHTS_0"]) {
    assert.deepEqual(b.getAttribute(attr).getArray(), a.getAttribute(attr).getArray());
  }
  assert.deepEqual(b.getIndices().getArray(), a.getIndices().getArray());
  assert.deepEqual(b.listTargets()[0].getAttribute("POSITION").getArray(),
    a.listTargets()[0].getAttribute("POSITION").getArray());

  const primitives = after.listChildren().flatMap((node) => node.getMesh().listPrimitives());
  const triangles = primitives.reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0);
  assert.ok(primitives.length <= draws);
  assert.ok(triangles <= limit);
  console.log(lod, triangles, "triangles,", primitives.length, "draws");
}

console.log(statSync(replacement).size, "bytes");
