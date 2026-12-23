import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three/webgpu";
import { Car } from "../../src/world/cars.ts";
import { Physics, RAPIER, STEP } from "../../src/world/physics.ts";
import { Player } from "../../src/world/player.ts";
import { ROADSTER, createRoadsterModel } from "../../src/world/roadster-model.ts";
import { ROADSTER_DOOR_NEEDED, ROADSTER_DOOR_STAND, roofPanel, roofWindow } from "../../src/world/roadster-motion.ts";

await RAPIER.init();

function parked() {
  const physics = new Physics();
  physics.box(0, -.5, 0, 30, .5, 30);
  const car = new Car(physics, { spec: ROADSTER }, "roadster", 0, 0, 0, 0);
  const held = { x: 0, y: 0, lookX: 0, lookY: 0 };
  const edges = new Set();
  const [x, z] = ROADSTER_DOOR_STAND;
  const original = globalThis.addEventListener;
  globalThis.addEventListener ??= () => {};
  let player;
  try {
    player = new Player({
      renderer: { domElement: { addEventListener() {} } }, camera: new PerspectiveCamera(), physics,
      garage: { cars: [car], night: { value: 0 } }, say() {}, at: [x, .02, z], to: [0, 1.5, z],
      keys: { axis: () => held, pressed: action => edges.delete(action), bind: () => false },
    });
  } finally {
    if (original) globalThis.addEventListener = original;
    else delete globalThis.addEventListener;
  }
  const advance = (count = 1) => {
    for (let i = 0; i < count; i++) {
      physics.step(STEP);
      car.pose();
    }
  };
  const press = action => { edges.add(action); advance(); };
  advance(60);
  return { physics, car, player, advance, press, held };
}

test("the roadster enters, can reverse its roof in motion and releases its driver", () => {
  const { car, player, advance, press, held } = parked();
  press("vehicle"); advance(170);
  assert.equal(player.car, car);
  assert.equal(player.shape.isEnabled(), false);
  press("roof"); advance(24);
  assert.equal(roofPanel(car.roadster.phase), 0);
  assert.ok(roofWindow(car.roadster.phase) > .6);
  advance(50);
  assert.ok(roofPanel(car.roadster.phase) > .2);
  press("roof"); advance(170);
  assert.equal(car.roadster.phase, 0);
  assert.equal(car.roofCollider.isEnabled(), true);
  press("roof"); held.y = 1; advance(145);
  assert.equal(car.gas, 0);
  assert.ok(car.roadSpeed < .1);
  held.y = 0; advance(24);
  assert.equal(car.roadster.phase, 1);
  assert.equal(car.roofCollider.isEnabled(), false);
  const checkpoint = player.save();
  assert.equal(checkpoint.car.roofOpen, true);
  press("vehicle"); advance(180);
  assert.equal(player.car, null);
  assert.equal(player.shape.isEnabled(), true);
  assert.ok(player.at.x > 1.15);
  assert.equal(car.door, 0);
  assert.equal(car.doorWindow, 0);
  press("vehicle"); advance(170);
  assert.equal(player.car, car);
  assert.equal(car.roadster.phase, 1);
  const restored = parked();
  assert.equal(restored.player.load(checkpoint), true);
  restored.advance();
  assert.equal(restored.car.roadster.phase, 1);
  assert.equal(restored.car.roofCollider.isEnabled(), false);
  delete checkpoint.car.roofOpen;
  assert.equal(restored.player.load(checkpoint), true);
  restored.advance();
  assert.equal(restored.car.roadster.phase, 0);
  assert.equal(restored.car.roofCollider.isEnabled(), true);
});

test("the door stops short of a wall and a low overhang blocks the roof swing", () => {
  const { physics, car, player, advance, press } = parked();
  const wall = physics.box(1.48, .8, -.05, .12, .8, 1.5);
  advance();
  const limit = car.roadster.doorLimit(1, 0, 1, player.body);
  assert.ok(limit > 0 && limit < ROADSTER_DOOR_NEEDED, String(limit));
  press("vehicle");
  assert.equal(player.car, null);
  assert.equal(player.script, null);
  advance(25);
  // The standing player can stop the panel before it reaches the wall.
  assert.ok(car.roadster.door > 0 && car.roadster.door <= limit + .015, String(car.roadster.door));
  physics.world.removeCollider(wall, true);
  advance(65); press("vehicle"); advance(170);
  assert.equal(player.car, car);
  physics.box(0, 1.69, -.14, 1, .07, .8);
  advance(); press("roof"); advance(160);
  assert.equal(car.roadster.phase, 0);
  assert.equal(player.roofMessage, "Roof blocked");
  physics.box(1.48, .8, -.05, .12, .8, 1.5);
  advance(); press("vehicle"); advance(25);
  assert.equal(player.car, car);
  assert.equal(player.script, null);
  assert.ok(car.roadster.door > .28 && car.roadster.door <= limit + .015);
});

test("the measured model exposes independent moving parts on the physics axes", () => {
  const { root, wheels, pose } = createRoadsterModel();
  const right = root.children.find(p => p.isGroup && p.position.x === ROADSTER.pivots.rightDoor[0]);
  const roof = root.children.find(p => p.isGroup && p.position.z === ROADSTER.pivots.roof[2]);
  const poseAt = (roofFraction, door) => pose({
    leftDoor: 0, rightDoor: door, leftWindow: 0, rightWindow: door,
    roof: roofFraction, steering: 0, accel: 0, brake: 0, head: 0, brakeLight: 0, windows: 0, exploded: false,
  });
  poseAt(0, 0);
  assert.equal(Math.abs(right.rotation.y), 0);
  assert.equal(Math.abs(roof.rotation.x), 0);
  poseAt(.5, 1);
  assert.ok(right.rotation.y < -1);
  assert.equal(roof.children.find(p => p.isGroup).rotation.x, -Math.PI);
  poseAt(1, 0);
  assert.ok(roof.rotation.x < -Math.PI);
  assert.equal(ROADSTER.wheels.FL.at[2] - ROADSTER.wheels.RL.at[2], 2.36);
  assert.equal(Object.keys(wheels).length, 4);
  assert.ok(Object.values(wheels).every(wheel => !wheel.matrixAutoUpdate));
  poseAt(0, 0);
  assert.equal(Math.abs(roof.rotation.x), 0);
});
