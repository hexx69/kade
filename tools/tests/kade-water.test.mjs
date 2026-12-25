import test from "node:test";
import assert from "node:assert/strict";
import area from "../../src/kade/data/terrace.json" with { type: "json" };
import { commands, consume } from "../../src/kade/commands.ts";
import { snapshot, restore } from "../../src/kade/save.ts";
import { SEA } from "../../src/kade/swim.ts";
import { step } from "../../src/kade/systems.ts";
import { createWorld, active, place } from "../../src/kade/world.ts";

function run(w, seconds, hands = () => {}) {
  const c = commands();
  const modes = new Set();
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    hands(c, i);
    step(w, c);
    modes.add(active(w).water.mode);
    consume(c);
  }
  return modes;
}

function put(w, x, y, z, yaw) {
  place(active(w), x, y, z, yaw);
  w.camera.yaw = yaw;
  w.physics.world.step();
}

test("both heroes wade at the bay, swim, and walk back out", async () => {
  const w = await createWorld(area);
  for (const n of [0, 1]) {
    w.active = n;
    put(w, 12, .03, -29, Math.PI);
    const modes = run(w, 7, c => { c.moveY = 1; });
    assert.ok(modes.has("wade") && modes.has("swim"), JSON.stringify(active(w).pos));
    w.camera.yaw = 0;
    run(w, 9, c => { c.moveY = 1; });
    assert.equal(active(w).water.mode, "", JSON.stringify(active(w).pos));
    assert.ok(active(w).pos.y > SEA);
  }
});

test("the quay jump enters water and Space pulls up at the low quay edge", async () => {
  const w = await createWorld(area);
  put(w, 1, 0, -28.8, Math.PI);
  run(w, 1.65, (c, i) => { c.moveY = 1; c.jump = i === 0; });
  assert.equal(active(w).water.mode, "swim");
  w.camera.yaw = 0;
  const modes = run(w, 4, (c, i) => { c.moveY = 1; c.jump = i % 25 === 0; });
  assert.ok(modes.has("") && active(w).pos.y > SEA, JSON.stringify(active(w).pos));
});

test("quay steps lead from submerged stone back to dry ground", async () => {
  const w = await createWorld(area);
  put(w, -4, SEA - 1.5, -36, 0);
  run(w, 6, (c, i) => { c.moveY = 1; c.jump = i % 35 === 0; });
  assert.equal(active(w).water.mode, "", JSON.stringify(active(w).pos));
  assert.ok(active(w).pos.y >= -.1);
});

test("diving, breath, automatic ascent, switch, and reload work offshore", async () => {
  const w = await createWorld(area);
  put(w, 5, SEA - 1.5, -61, Math.PI);
  run(w, 4, c => { c.dive = true; });
  const h = active(w);
  assert.ok(h.pos.y < -5 && h.water.breath < 39);
  const save = snapshot(w);
  const reload = await createWorld(area);
  assert.ok(restore(reload, save));
  assert.equal(active(reload).pos.y, h.pos.y);
  assert.ok(Math.abs(active(reload).water.breath - h.water.breath) < .02);
  run(w, 1 / 60, c => { c.switch = true; });
  assert.equal(w.active, 1);
  run(w, 1 / 60, c => { c.switch = true; });
  assert.equal(w.active, 0);
  let lowest = 40;
  run(w, 51, c => { c.dive = true; lowest = Math.min(lowest, h.water.breath); });
  assert.equal(lowest, 0);
  run(w, 5, c => { c.ascend = true; });
  assert.ok(h.pos.y + h.height > SEA && h.water.breath > 25);
  run(w, 28, c => { c.moveY = c.run = 1; });
  assert.ok(Math.hypot(h.pos.x, h.pos.z + 33) < 63, JSON.stringify(h.pos));
});

test("the upper terrace leads onto the meadow and the haystack can be entered and left", async () => {
  const w = await createWorld(area);
  put(w, -17, 4, 7, -Math.PI / 2);
  run(w, 5, c => { c.moveY = 1; });
  assert.equal(w.place, "olive meadow", JSON.stringify(active(w).pos));
  assert.ok(active(w).pos.x < -28 && active(w).pos.y > 4.5);
  put(w, -28, 4.72, -3.8, Math.PI);
  run(w, .95, (c, i) => { c.moveY = 1; c.jump = i === 0; });
  assert.ok(active(w).pos.y > 5.4, JSON.stringify(active(w).pos));
  w.camera.yaw = 0;
  run(w, 2, (c, i) => { c.moveY = 1; c.jump = i === 0; });
  assert.ok(active(w).pos.z > -3.8 && active(w).pos.y < 5, JSON.stringify(active(w).pos));
});
