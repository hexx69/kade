import test from "node:test";
import assert from "node:assert/strict";
import area from "../../src/kade/data/terrace.json" with { type: "json" };
import lines from "../../src/kade/data/story/voices.json" with { type: "json" };
import text from "../../src/kade/data/story/regulator.json" with { type: "json" };
import { commands } from "../../src/kade/commands.ts";
import { begin } from "../../src/kade/fight/state.ts";
import { read, restore, snapshot } from "../../src/kade/save.ts";
import { step } from "../../src/kade/systems.ts";
import { active, createWorld, place } from "../../src/kade/world.ts";
import { has, mark, missionUse, props, task } from "../../src/kade/story/mission.ts";
import { closeSpeech } from "../../src/kade/story/dialogue.ts";
import { SEA } from "../../src/kade/swim.ts";

const make = () => createWorld(area, true);
const press = (w, input = {}) => step(w, { ...commands(), ...input });
const at = (w, p) => place(active(w), p.x, p.y, p.z);
const bell = { x: -1.25, y: 0, z: -9.1 };
const use = (w, p, action = press) => { closeSpeech(w); at(w, p); action(w, { use: true }); };
const person = (w, name) => w.life.people.find(p => p.spec.id === name).pos;
async function reload(w) {
  const fresh = await make(), save = snapshot(w);
  assert.ok(restore(fresh, read(JSON.stringify(save))));
  assert.equal(fresh.story.flags, w.story.flags);
  assert.equal(task(fresh), task(w));
  w.physics.world.free();
  return fresh;
}
function knockOutGuard(w) {
  const g = w.guards[0];
  g.fight.hp = 0; begin(g.fight, "fall"); g.fight.time = 1.02;
  press(w);
}

const routes = [
  ["old", "seller", "child", "trade", "lever", "fisher", "beach", "ring", "table"],
  ["child", "fisher", "beach", "ring", "lever", "seller", "old", "table"],
  ["ring", "lever", "child", "trade", "table", "beach", "old", "fisher"],
];

for (const [i, route] of routes.entries()) test(`mission route ${i + 1} survives reload after every step`, async () => {
  let w = await make();
  for (const stop of route) {
    if (i === 0) assert.equal(task(w), stop);
    if (stop === "trade" || stop === "seller") use(w, person(w, "seller"));
    else if (stop === "lever" || stop === "table") use(w, props[stop]);
    else if (stop === "beach") { at(w, props.shore); press(w); }
    else if (stop === "ring") {
      const p = w.story.ring;
      assert.ok(p && p.y < SEA - 4);
      assert.ok(w.physics.free({ ...p, y: p.y + .4 }, .33));
      use(w, p);
    } else use(w, person(w, stop));
    w = await reload(w);
  }
  assert.equal(task(w), "bell");
  use(w, bell);
  assert.equal(w.fight.mode, "quiet");
  assert.match(w.speech.lines[0], /Halvar/);
  press(w, { switch: true });
  assert.equal(active(w).name, "halvar");
  use(w, bell);
  assert.equal(w.fight.round, 1);
  assert.ok(has(w, mark.rung));
  if (i === 0) {
    active(w).fight.hp = 0;
    for (let frame = 0; frame < 200; frame++) press(w);
    assert.equal(task(w), "bell");
    assert.ok(has(w, mark.repaired));
    use(w, bell);
  }
  knockOutGuard(w);
  assert.equal(task(w), "crab");
  w = await reload(w);
  use(w, bell);
  assert.equal(w.crab.move, "entrance");
  active(w).fight.hp = 0;
  for (let frame = 0; frame < 200; frame++) press(w);
  assert.equal(task(w), "crab");
  use(w, bell);
  w.crab.hp = 0; press(w);
  assert.equal(task(w), "regulator");
  w = await reload(w);
  use(w, w.crab.pos);
  assert.equal(task(w), "end");
  w = await reload(w);
  use(w, bell);
  assert.equal(w.fight.round, 2);
  w.physics.world.free();
});

test("wrong hero can inspect parts and use the bench without spending progress", async () => {
  const w = await make();
  w.active = 1;
  use(w, w.story.ring);
  assert.ok(!has(w, mark.ring));
  assert.match(w.speech.lines[0], /Kade/);
  w.story.flags = mark.gear | mark.lever | mark.ring;
  use(w, props.table);
  assert.equal(task(w), "table");
  assert.match(w.speech.lines[0], /Maker/);
  w.physics.world.free();
});

test("a legacy save starts at the bench task and keeps both heroes' positions", async () => {
  const w = await make();
  const save = snapshot(w);
  delete save.story;
  save.heroes.kade.at[0] += 3;
  assert.ok(restore(w, read(JSON.stringify(save))));
  assert.equal(task(w), "old");
  assert.equal(w.heroes[0].pos.x, save.heroes.kade.at[0]);
  w.physics.world.free();
});

test("each resident can say every mood, and the paper strip lines fit", async () => {
  const w = await make();
  const later = { old: mark.old, seller: mark.gear, child: mark.spool,
    carrier: mark.gear, fisher: mark.fisher, carpenter: mark.gear | mark.lever | mark.ring };
  for (const [id, dialogue] of Object.entries(lines)) {
    for (const [mood, flags] of Object.entries({ first: 0, later: later[id], guards: mark.guards, end: mark.regulator })) {
      w.story.flags = flags;
      const p = person(w, id);
      use(w, id === "carpenter" ? { ...p, x: p.x - .75 } : p, missionUse);
      assert.deepEqual(w.speech.lines, dialogue[mood], `${id} ${mood}`);
      assert.ok(dialogue[mood].every(line => line.length <= 90));
    }
  }
  assert.ok(Object.values(text.chatter).flat().every(line => line.length <= 90));
  assert.ok(Object.values(text.tasks).every(({ hint }) => hint.length <= 90));
  w.physics.world.free();
});

test("leaving the guard or roof fight reloads at its bell step", async () => {
  const w = await make();
  w.story.flags = mark.gear | mark.lever | mark.ring | mark.repaired;
  w.active = 1;
  use(w, bell);
  assert.equal(task(w), "guards");
  const retry = await make();
  restore(retry, read(JSON.stringify(snapshot(w))));
  assert.equal(task(retry), "bell");
  use(retry, bell);
  knockOutGuard(retry);
  use(retry, bell);
  assert.equal(task(retry), "fight");
  restore(w, read(JSON.stringify(snapshot(retry))));
  assert.equal(task(w), "crab");
  assert.ok(has(w, mark.guards));
  w.physics.world.free();
  retry.physics.world.free();
});
