import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";
import { Kit } from "../../src/world/kit.ts";
import { ShopRooms } from "../../src/world/shop-rooms.ts";
import { streamPath } from "../../src/world/streaming.ts";

test("predictive kit residency releases shared buffers only after the last batch and retains damaged transforms", () => {
  const scene = new THREE.Scene(), kit = new Kit(null, "");
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  const piece = { parts: [[geometry, material]], reach: 42 };
  const make = (x, i) => ({piece, x, i, z: 0, y: 0, ry: 0, scale: 1});
  const a = make(0, 0), b = make(180, 1);
  kit.ready.set("object", piece);
  kit.placed.set("object", [a, b]);
  const grass = new THREE.InstancedMesh(geometry, material, 1);
  grass.setMatrixAt(0, new THREE.Matrix4().makeTranslation(180, 0, 0));
  grass.computeBoundingSphere();
  grass.userData.reach = 42;
  scene.add(grass);
  kit.meshes.push(grass);
  let releases = 0;
  geometry.addEventListener("dispose", () => releases++);
  kit.bake(scene);
  const [im, slot] = b.meshes[0], broken = new THREE.Matrix4().makeScale(0, 0, 0);
  im.setMatrixAt(slot, broken);

  const eye = new THREE.Vector3();
  kit.look(eye);
  assert.equal(im.parent, null);
  assert.equal(grass.parent, null);
  assert.equal(releases, 0);
  kit.look(eye.set(-200, 0, 0));
  assert.equal(releases, 1);
  const path = { x: 0, z: 0 };
  streamPath(path, 40, 0);
  assert.equal(path.x, 65);
  kit.look(eye.set(66, 0, 0), 1, eye, path.x, path.z);
  assert.equal(im.parent, scene);
  assert.equal(im.visible, false);
  kit.look(eye.set(180, 0, 0));
  assert.equal(im.visible, true);
  const after = new THREE.Matrix4();
  im.getMatrixAt(slot, after);
  assert.deepEqual(after.elements, broken.elements);
});

test("shop fittings load ahead, stay out of scene until approach, and release after the player turns away", async () => {
  const scene = new THREE.Scene(), room = new THREE.Group(), near = new THREE.Group(), mid = new THREE.Group();
  near.name = "near"; mid.name = "mid";
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  near.add(new THREE.Mesh(geometry, material));
  mid.add(new THREE.Mesh(geometry, material));
  room.add(near, mid);
  let loads = 0, releases = 0;
  geometry.addEventListener("dispose", () => releases++);
  const gl = { loadAsync: async () => { loads++; return { scene: room }; } };
  const rooms = new ShopRooms(scene, gl, "", [{ house: "store", file: "room" }],
    [{ house: "store", x: 80, y: 0, z: 0, angle: 0 }], () => material);
  const eye = { x: 0, z: 0 };
  rooms.look(eye, eye, 65, 0);
  await Promise.resolve();
  rooms.look(eye, eye, 65, 0);
  assert.equal(loads, 1);
  assert.equal(scene.children.length, 0);
  assert.equal(releases, 0);
  rooms.look(eye, eye, -65, 0);
  assert.equal(releases, 1);
});
