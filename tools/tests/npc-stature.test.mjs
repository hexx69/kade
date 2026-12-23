import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three/webgpu";
import { Crowd, People } from "../../src/world/people.ts";
import { Physics } from "../../src/world/physics.ts";
import { Play } from "../../src/world/play.ts";

function cast() {
  const people = new People(null, "/", new THREE.Scene(), 64);
  const root = new THREE.Group();
  for (const [name, height] of [["near", 1.8], ["far", 1.78]]) {
    const geometry = new THREE.BoxGeometry(.3, height, .2).translate(0, height / 2, 0);
    const count = geometry.attributes.position.count;
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(count * 4, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(count * 4, 4));
    const body = new THREE.Mesh(geometry);
    body.name = name;
    body.isSkinnedMesh = true;
    root.add(body);
  }
  const idle = { row: 0, n: 2, long: 1, whole: true };
  const clips = {
    idle_1: idle, walk_m: { ...idle, speed: 1.2 },
    sit: { ...idle, crown: 1.45 }, sprint: { ...idle, speed: 4.4 },
  };
  const kind = people.shape({ name: "man_2", index: 0, neck: 0, clips, root, under: new Set(), bones: [] });
  people.kinds.set(kind.name, kind);
  return { people, kind };
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .00001, `${actual} ≠ ${expected}`);
}

test("measured adult stature and wardrobe survive respawn and both crowd LODs", async () => {
  const { people, kind } = cast();
  close(kind.height, 1.8);
  const sample = await Promise.all(Array.from({ length: 32 }, (_, i) => people.add(kind.name, "civilian", "walker/" + i)));
  assert.ok(Math.max(...sample.map(p => p.scale)) - Math.min(...sample.map(p => p.scale)) > .11);
  const restored = await cast().people.add(kind.name, "civilian", "walker/0");
  assert.equal(sample[0].scale, restored.scale);
  assert.deepEqual(sample[0].appearance, restored.appearance);
  const camera = new THREE.PerspectiveCamera(62, 1, .1, 200);
  for (const actor of sample.slice(1)) actor.off = true;
  const p = sample[0];
  p.y = .15;
  for (const [depth, level] of [[12, "near"], [20, "far"]]) {
    camera.position.set(0, 1.6, depth);
    camera.updateMatrixWorld();
    people.draw(0, camera);
    const geometry = kind[level][0].geometry;
    assert.equal(geometry.instanceCount, 1);
    const style = geometry.getAttribute("wardrobe");
    close(style.getX(0), p.appearance.tint[0]);
    assert.equal(style.getW(0), p.appearance.gear);
    close(geometry.getAttribute("stature").getX(0), p.scale);
    close(geometry.getAttribute("who").getY(0), .15);
  }
  const crowd = new Crowd(people, { before: [] }, null, null, null);
  crowd.walkPose(p, 1.2);
  close(p.rate * p.scale, 1);
  crowd.body = () => {};
  const bench = await crowd.still(1, 0, 1, 0, "sit", kind.name);
  assert.equal(bench.p.scale, 1);
});

test("cabin roof fit and a successful eject keep the same rider", async () => {
  const { people, kind } = cast();
  const p = await people.add(kind.name, "rider", "seat/1");
  assert.ok(p.scale < 1 && p.scale >= .93);
  const appearance = p.appearance;
  const physics = await Physics.make();
  try {
    const crowd = new Crowd(people, physics, null, null, null);
    const runner = crowd.base({ x: 0, y: 0, z: 0, t: 0, off: true });
    crowd.body(runner);
    runner.body.setEnabled(false);
    const car = {
      name: "sedan", kind: { roof: 1.29 }, pos: new THREE.Vector3(), yaw: 0,
      fwd: { x: 0, z: 1 }, body: physics.fixed, width: 1.8, height: 1.42,
      matrix: new THREE.Matrix4(), driven: true,
    };
    const seat = { p, car, row: 0, side: 0, detached: false };
    people.motorist = {};
    people.riders = [seat];
    p.play("sit");
    people.seatRiders(car.pos);
    close(p.y + p.clip.crown * p.scale, car.kind.roof - .07);
    const game = Object.assign(Object.create(Play.prototype), {
      people, crowd, physics, driverPool: [runner], player: { under: () => .15 },
    });
    physics.ray = () => Infinity;
    runner.p.off = false;
    game.eject(car);
    assert.equal(seat.detached, false);
    runner.p.off = true;
    game.eject(car);
    assert.equal(seat.detached, true);
    assert.equal(runner.p, p);
    assert.equal(p.appearance, appearance);
    assert.equal(p.clip, kind.clips.sprint);
    crowd.push(runner);
    close(runner.sensor.radius(), .28 * p.scale);
    close(runner.sensor.halfHeight(), .55 * p.scale);
    close(runner.next.y, p.y + .85 * p.scale);
    const foot = p.y;
    people.seatRiders(car.pos);
    assert.equal(p.y, foot);
  } finally {
    physics.world.free();
  }
});
