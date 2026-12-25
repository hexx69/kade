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
const halvar = old.listNodes().some((node) => node.getName() === "Halvar");

function rig(root) {
  const [skin] = root.listSkins();
  const joints = skin.listJoints();
  assert.equal(joints.length, 80);
  const markers = halvar ? ["SwordHip", "SwordHand", "ShieldBack", "ShieldHand"] : [];
  const locals = (node) => [node.getName(), node.getParentNode()?.getName(), node.getMatrix()];
  return {
    joints: joints.map(locals),
    markers: markers.map((name) => locals(root.listNodes().find((node) => node.getName() === name))),
    inverseBind: skin.getInverseBindMatrices().getArray(),
  };
}

assert.deepEqual(rig(next), rig(old));
assert.ok(statSync(replacement).size < 5_000_000);

const ceilings = halvar ? [8, 8, 6] : [6, 6, 4];
for (const [index, [lod, limit]] of [["near", 65_000], ["middle", 22_000], ["far", 5_000]].entries()) {
  const group = (root) => root.listNodes().find((node) => node.getExtras().lod === lod);
  const before = group(old), after = group(next);
  assert.deepEqual(after.getExtras(), before.getExtras());
  const part = (node, name) => node.listChildren().find((child) => child.getName() === name).getMesh();
  const morphs = (name) => {
    const previous = part(before, name), current = part(after, name);
    assert.deepEqual(current.getExtras(), previous.getExtras());
    assert.deepEqual(current.getWeights(), previous.getWeights());
    const [a] = previous.listPrimitives(), [b] = current.listPrimitives();
    assert.equal(b.listTargets().length, a.listTargets().length);
    for (const [index, target] of a.listTargets().entries()) {
      assert.deepEqual(b.listTargets()[index].getAttribute("POSITION").getArray(),
        target.getAttribute("POSITION").getArray());
    }
    return [a, b];
  };
  morphs("Head");
  if (halvar) {
    for (const name of ["Sword", "Shield", "Cloak"]) {
      assert.equal(part(after, name).listPrimitives().length, 1);
    }
    const [a, b] = morphs("Cloak");
    for (const attr of ["POSITION", "JOINTS_0", "WEIGHTS_0"]) {
      assert.deepEqual(b.getAttribute(attr).getArray(), a.getAttribute(attr).getArray());
    }
    assert.deepEqual(b.getIndices().getArray(), a.getIndices().getArray());
  }

  const primitives = after.listChildren().flatMap((node) => node.getMesh().listPrimitives());
  const triangles = primitives.reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0);
  assert.ok(primitives.length <= ceilings[index]);
  assert.ok(triangles <= limit);
  console.log(lod, triangles, "triangles,", primitives.length, "draws");
}

console.log(statSync(replacement).size, "bytes");
