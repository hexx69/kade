import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWorld, place, active } from "../../src/kade/world.ts";
import { step, systems } from "../../src/kade/systems.ts";
import { createLoop, STEP } from "../../src/kade/loop.ts";
import { commands } from "../../src/kade/commands.ts";
import { pose } from "../../src/kade/camera.ts";
import { load, read, restore, snapshot, store } from "../../src/kade/save.ts";

const area = JSON.parse(readFileSync(new URL("../../src/kade/data/terrace.json", import.meta.url)));
const make = () => createWorld(area);
/** Runs seconds of game, one step per call of `hands(c, n)`. */
function run(w, seconds, hands = () => {}) {
  const c = commands();
  for (let n = 0; n < Math.round(seconds / STEP); n++) { hands(c, n); step(w, c); c.jump = c.switch = false; }
}
function stand(w, x, y, z, yaw) { place(active(w), x, y, z, yaw); w.camera.yaw = yaw; w.camera.cut = true; w.physics.world.step(); run(w, .2); }
const forward = (c) => { c.moveY = 1; };

test("systems run in the order of the book", () => {
  assert.deepEqual(systems.map(([name]) => name), ["input", "ai", "movement", "physics", "hits", "reactions", "events", "camera", "sound"]);
});

test("the same hands give the same result at 30, 60 and 120 drawn frames", async () => {
  const results = [];
  for (const rate of [30, 60, 120]) {
    const w = await make(), c = commands();
    let n = 0;
    const loop = createLoop((c) => {
      c.moveY = 1; c.run = n > 60; c.moveX = n > 100 && n < 140 ? .5 : 0; c.jump = n === 90; c.switch = n === 300; c.lookX = n === 30 ? .2 : 0;
      step(w, c); n++;
    });
    for (let f = 0; f < rate * 6; f++) loop.advance(1 / rate, c);
    assert.equal(n, 360, `steps at ${rate} frames`);
    results.push(JSON.stringify([w.active, w.heroes.map((h) => [h.pos, h.yaw]), w.camera.pivot, w.camera.arm]));
  }
  assert.equal(results[0], results[1]);
  assert.equal(results[1], results[2]);
});

test("a press between steps is kept, and used once", () => {
  const seen = [], loop = createLoop((c) => seen.push(c.jump)), c = commands();
  c.jump = true;
  loop.advance(STEP / 2, c); assert.deepEqual(seen, []);
  loop.advance(STEP * 1.6, c); assert.deepEqual(seen, [true, false]);
});

test("stairs carry the hero down to the quay and back up", async () => {
  const w = await make(), h = active(w);
  stand(w, 0, 4, 2, Math.PI);
  let air = 0;
  run(w, 5, (c) => { forward(c); if (!h.grounded) air++; });
  assert.ok(Math.abs(h.pos.y) < .1 && h.pos.z < -8, `bottom: ${JSON.stringify(h.pos)}`);
  assert.ok(air < 10, `stayed on the steps (${air} steps airborne)`);
  assert.equal(w.place, "quay");
  stand(w, 0, 0, -10, 0);
  run(w, 5, forward);
  assert.ok(Math.abs(h.pos.y - 4) < .1 && h.pos.z > 0, `top: ${JSON.stringify(h.pos)}`);
});

test("the ramp is walked up", async () => {
  const w = await make(), h = active(w);
  stand(w, 12, 4, 1.5, 0);
  run(w, 2.2, forward);
  assert.ok(Math.abs(h.pos.y - 5.2) < .1, JSON.stringify(h.pos));
});

test("jump at a 1.1 m thin wall vaults over it", async () => {
  const w = await make(), h = active(w);
  stand(w, -6, 4, 8.2, 0);
  let kind = "", top = 0;
  run(w, 1.2, (c, n) => { c.jump = n === 0; kind ||= h.move.kind; top = Math.max(top, h.pos.y); });
  assert.equal(kind, "vault");
  assert.ok(h.pos.z > 9.4 && Math.abs(h.pos.y - 4) < .1 && top > 5, JSON.stringify([h.pos, top]));
});

test("jump at a 2.4 m block climbs onto it", async () => {
  const w = await make(), h = active(w);
  stand(w, 5, 4, 7, 0);
  let kind = "";
  run(w, 1.6, (c, n) => { c.jump = n === 0; kind ||= h.move.kind; });
  assert.equal(kind, "climb");
  assert.ok(Math.abs(h.pos.y - 6.4) < .1 && h.pos.z > 7.5, JSON.stringify(h.pos));
});

test("a 3.4 m wall is too high, and walking into it stops", async () => {
  const w = await make(), h = active(w);
  stand(w, -15, 4, 21.5, 0);
  let kind = "";
  run(w, 2, (c, n) => { forward(c); c.jump = n === 60; kind ||= h.move.kind; });
  assert.equal(kind, "");
  assert.ok(h.pos.z < 22.7 - h.radius + .05 && h.pos.y < 5.1, JSON.stringify(h.pos));
});

test("a running jump crosses the 4 m gap", async () => {
  const w = await make(), h = active(w);
  stand(w, -14.6, 1.1, -19, Math.PI / 2);
  w.camera.yaw = Math.PI / 2;
  let jumped = false;
  run(w, 1.7, (c) => { c.run = true; c.moveY = h.pos.x < -6 ? 1 : 0; c.jump = !jumped && h.pos.x > -11.1; jumped ||= c.jump; });
  assert.ok(Math.abs(h.pos.y - 1.1) < .1 && h.pos.x > -7, JSON.stringify(h.pos));
});

test("switch swaps control only near each other", async () => {
  const w = await make(), [kade, halvar] = w.heroes;
  run(w, .5, (c, n) => { c.switch = n === 1; });
  assert.equal(w.active, 1);
  const before = { ...kade.pos };
  run(w, 1, forward);
  assert.ok(Math.hypot(halvar.pos.x + 1.8, halvar.pos.z - 3) > 1 && Math.hypot(kade.pos.x - before.x, kade.pos.z - before.z) < .01);
  place(halvar, 19, 0, -29); w.physics.world.step();
  run(w, .5, (c, n) => { c.moveY = 0; c.switch = n === 1; });
  assert.equal(w.active, 1);
  assert.match(w.notice, /Too far/);
});

test("the camera never ends up inside a solid", async () => {
  const w = await make(), h = active(w), out = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 };
  const inside = (p, pad) => w.solids.filter((s) => s.shape === "box" && s.solid).find((s) =>
    Math.abs(p.x - s.x) < s.hx - pad && Math.abs(p.y - s.y) < s.hy - pad && Math.abs(p.z - s.z) < s.hz - pad);
  const spots = [[-15, 4, 22.3], [-19.6, 4, 29.6], [0, 4, 29.6], [-10.3, 4, 14.4], [2.6, 2, -4], [13, 4, 17], [16.3, 4, 17], [-6, 4, 8.3]];
  for (const [x, y, z] of spots) {
    stand(w, x, y, z, 0);
    run(w, 4, (c, n) => {
      c.moveY = 0; c.lookX = .06; c.lookY = Math.sin(n / 17) * .05;
      const cam = w.camera;
      pose(out, to, cam);
      const hit = inside(out, 0);
      assert.ok(!hit, `eye ${JSON.stringify(out)} inside ${JSON.stringify(hit)} from hero ${JSON.stringify(h.pos)}`);
    });
  }
  stand(w, -15, 4, 22.3, Math.PI);
  run(w, .3);
  assert.ok(w.camera.arm < .5, `back to the wall, arm ${w.camera.arm}`);
  pose(out, to, w.camera);
  assert.ok(out.y - h.pos.y > h.height + .7, `rises over the head: ${out.y - h.pos.y}`);
  // The top of his head must be on screen: its angle from the view axis is inside half the vertical field of view.
  const view = [to.x - out.x, to.y - out.y, to.z - out.z], head = [h.pos.x - out.x, h.pos.y + h.height - out.y, h.pos.z - out.z];
  const angle = Math.acos(view.reduce((sum, a, i) => sum + a * head[i], 0) / Math.hypot(...view) / Math.hypot(...head));
  assert.ok(angle < 55 / 2 * Math.PI / 180, `head ${(angle * 180 / Math.PI).toFixed(1)} degrees off the view axis`);
});

test("save keeps both heroes and survives a round trip", async () => {
  const w = await make();
  stand(w, 3, 4, 12, 1);
  run(w, .3, (c, n) => { c.switch = n === 0; });
  stand(w, 0, 0, -12, 2);
  const slot = new Map(), box = { getItem: (k) => slot.get(k) ?? null, setItem: (k, v) => slot.set(k, v) };
  assert.ok(store(w, box));
  const fresh = await make();
  assert.ok(restore(fresh, load(box)));
  assert.deepEqual(snapshot(fresh), snapshot(w));
  assert.equal(fresh.active, 1);
  run(fresh, .5);
  assert.ok(Math.hypot(fresh.heroes[1].pos.x, fresh.heroes[1].pos.z + 12) < .05);
});

test("damaged or unknown saves are ignored", () => {
  for (const bad of [null, "", "{", "{}", '{"version":99}', '{"version":1,"active":"kade","heroes":{}}']) assert.equal(read(bad), null);
  assert.equal(load({ getItem() { throw Error("refused"); }, setItem() {} }), null);
});
