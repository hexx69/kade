import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Scene } from "three/webgpu";
import { uniform } from "three/tsl";
import { Lamps, LampSlots } from "../../src/world/street-lamps.ts";

test("distance changes spots while dark and keeps the fixture output independent", () => {
  const lamps = new Lamps(new Scene(), [[0, 0, 0, 0], [45, 0, 45, 0]], uniform(1), 1);
  const eye = { x: 0, z: 0 };
  for (let i = 0; i < 10; i++) lamps.update(eye, .05);
  assert.equal(lamps.lights[0].position.x, 0);
  assert.equal(lamps.fixtures[1].output, 1);
  eye.x = 45;
  lamps.update(eye, .05);
  assert.equal(lamps.lights[0].position.x, 0);
  assert.ok(lamps.lights[0].intensity > 0 && lamps.lights[0].intensity < 185);
  for (let i = 0; i < 16; i++) lamps.update(eye, .05);
  assert.equal(lamps.lights[0].position.x, 45);
  lamps.setWorking(1, false);
  lamps.update(eye, .05);
  assert.equal(lamps.fixtures[1].output, 0);
  assert.equal(lamps.lights[0].intensity, 0);
  lamps.setWorking(1, true);
  assert.equal(lamps.fixtures[1].output, 1);
});

test("distant, dark and broken fixtures leave the slot free", () => {
  const slots = new LampSlots(1);
  slots.update([{ x: 200, z: 0, output: 1 }, { x: 1, z: 0, output: 0 }], { x: 0, z: 0 }, .05);
  assert.deepEqual(slots.slots, [{ index: -1, gain: 0 }]);
});
