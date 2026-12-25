import test from "node:test";
import assert from "node:assert/strict";
import area from "../../src/kade/data/terrace.json" with { type: "json" };
import { commands } from "../../src/kade/commands.ts";
import { clearRound } from "../../src/kade/fight/round.ts";
import { stepPeople } from "../../src/kade/life/people.ts";
import { snapshot, read, restore } from "../../src/kade/save.ts";
import { step } from "../../src/kade/systems.ts";
import { active, createWorld, place } from "../../src/kade/world.ts";

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const forward = () => Object.assign(commands(), { moveY: 1 });
function advanceResidents(w, frames, danger) {
  for (let i = 0; i < frames; i++) {
    stepPeople(w, danger);
    for (const p of w.life.people) assert.ok(p.map.free(p.pos.x, p.pos.z), `${p.spec.id} at ${JSON.stringify(p.pos)}`);
  }
}

test("residents occupy clear marks through the local routine and both evacuation legs", async () => {
  const w = await createWorld(area);
  advanceResidents(w, 3600, false);
  place(active(w), -2.15, 0, -9.6, Math.PI);
  w.physics.world.step();
  step(w, Object.assign(commands(), { use: true }));
  assert.equal(w.fight.mode, "active");
  assert.ok(w.life.people.every(p => p.alarm > 0));
  advanceResidents(w, 1200, true);
  for (const p of w.life.people) assert.ok(p.hidden, p.spec.id);
  clearRound(w);
  advanceResidents(w, 1560, false);
  for (const p of w.life.people) {
    assert.equal(p.hidden, false);
    assert.equal(p.alarm, 0);
    assert.ok(Math.min(...p.route.map(r => distance(p.pos, r.target))) < 4, p.spec.id);
  }
});

test("a person steps aside and creates no obstacle for player movement", async () => {
  const w = await createWorld(area), child = w.life.people.find(p => p.spec.id === "child");
  const hero = active(w), start = { ...child.pos };
  // The run crosses the child's authored starting mark.
  place(hero, start.x, start.y, start.z + 1.5, Math.PI);
  w.camera.yaw = Math.PI; w.camera.cut = true;
  w.physics.world.step();
  const c = forward();
  for (let i = 0; i < 100; i++) step(w, c);
  assert.ok(hero.pos.z < start.z - .3, JSON.stringify(hero.pos));
  assert.ok(distance(child.pos, start) > .4);
});

test("reload reconstructs ambient residents while preserving a cleared round", async () => {
  const before = await createWorld(area), after = await createWorld(area);
  before.fight.cleared = 1;
  advanceResidents(before, 800, true);
  assert.equal(restore(after, read(JSON.stringify(snapshot(before)))), true);
  assert.equal(after.fight.cleared, 1);
  for (const p of after.life.people) {
    assert.deepEqual(p.pos, p.route[0].target);
    assert.equal(p.alarm, 0);
  }
});
