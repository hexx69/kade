import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Quaternion } from "three";
import { createAttention, createLens } from "../../src/kade/attention.ts";
import { createFluid } from "../../src/kade/figure/fluid.ts";
import { createCombatPose } from "../../src/kade/figure/combat.ts";
import { begin } from "../../src/kade/fight/state.ts";
import { readMoves, skeleton } from "../../src/kade/figure/moves.ts";
import { active, createWorld } from "../../src/kade/world.ts";
import { speak } from "../../src/kade/story/dialogue.ts";

const read = (path) => readFileSync(new URL("../../src/kade/" + path, import.meta.url));
const area = JSON.parse(read("data/terrace.json")), file = read("assets/moves.bin");
const moves = readMoves(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const world = () => createWorld(area, true);

test("attention goes to the speaker, the attacker and the crab, and tension rises before the blow", async () => {
  const w = await world(), attend = createAttention(), h = active(w);
  assert.equal(attend(w, .016).kind, "walk");
  for (let i = 0; i < 200; i++) attend(w, .016);
  assert.equal(attend(w, .016).kind, "rest");
  const person = w.life.people[2];
  speak(w, "Orren", ["x"], person);
  assert.deepEqual([attend(w, .016).kind, attend(w, .016).at.x], ["talk", person.pos.x]);
  w.speech.person = null;
  w.fight.mode = "active"; w.fight.round = 1; w.fight.turn = 0;
  const calm = attend(w, .016).tension, g = w.guards[0];
  begin(g.fight, "guardHeavy"); g.fight.time = .7;
  const threat = attend(w, .016);
  assert.equal(threat.kind, "threat"); assert.ok(threat.tension > calm + .4);
  g.fight.time = 1.2;
  assert.equal(attend(w, .016).kind, "fight");
  h.fight.hp = 5; assert.ok(attend(w, .016).tension > calm);
  w.fight.mode = "lost"; assert.equal(attend(w, .016).tension, 1);
});

test("the lens glides to its subject, keeps both fighters sharp and cuts when told to", () => {
  const glass = createLens(), eye = { x: 0, y: 0, z: 0 }, hero = { x: 0, y: 0, z: 3 };
  const seen = { kind: "walk", at: { ...hero }, other: false, tension: 0 };
  glass.update(eye, hero, seen, .016);
  const start = glass.lens.far;
  Object.assign(seen, { kind: "threat", at: { x: 0, y: 0, z: 6 }, tension: .8 });
  let before = start;
  for (let i = 0; i < 90; i++) { const f = glass.update(eye, hero, seen, .016).far; assert.ok(Math.abs(f - before) < .6); before = f; }
  assert.ok(glass.lens.near < 3 && glass.lens.far > 6 && glass.lens.far < 7.5);
  assert.ok(glass.lens.tension > .75);
  Object.assign(seen, { kind: "talk", at: { x: 0, y: 0, z: 4.5 } }); glass.cut(); glass.update(eye, hero, seen, .016);
  assert.ok(glass.lens.near > 3.5 && glass.lens.near < 4.5);
});

/** Drives the joints with a body that runs and then stands, at a given frame rate. */
async function rush(fps) {
  const w = await world(), h = active(w), root = skeleton(moves), fluid = createFluid(root, h), at = { x: 0, y: 0, z: 0, yaw: 0 };
  const bone = root.getObjectByName("Bip01_R_UpperArm"), rest = bone.quaternion.clone(), out = [];
  for (let i = 0; i < fps * 5; i++) {
    const speed = i < fps ? 5 : 0;
    at.z += speed / fps;
    fluid.before(); fluid.step(at, 1 / fps, false); fluid.apply(at, 1 / fps, null);
    out.push(bone.quaternion.angleTo(rest));
  }
  fluid.before();
  return { out, clean: bone.quaternion.angleTo(rest) };
}
test("joints follow through and come to rest, the same at 30 and 120 frames", async () => {
  const slow = await rush(30), fast = await rush(120);
  for (const r of [slow, fast]) {
    const peak = Math.max(...r.out);
    assert.ok(peak > .05 && peak < .6, `peak ${peak}`);
    assert.ok(r.out.at(-1) < .04, `rest ${r.out.at(-1)}`);
    assert.ok(r.clean < 1e-6);
  }
  assert.ok(Math.abs(Math.max(...slow.out) - Math.max(...fast.out)) < .09);
});

test("a new move takes over without a jump in any joint", async () => {
  const w = await world(), h = w.heroes[1], root = skeleton(moves), pose = createCombatPose(root, moves, h), ground = () => 0;
  const arm = root.getObjectByName("Bip01_R_UpperArm"), last = new Quaternion();
  h.fight.drawn = true;
  let worst = 0;
  const run = (n) => { for (let i = 0; i < n; i++) { h.fight.previous = h.fight.time; h.fight.time += 1 / 60; last.copy(arm.quaternion); pose.update(1, ground, 1 / 60); if (i || worst) worst = Math.max(worst, arm.quaternion.angleTo(last)); } };
  run(20); begin(h.fight, "light1"); run(14); begin(h.fight, "guard"); run(20); begin(h.fight, "idle"); run(40);
  assert.ok(worst < .75, `largest step ${worst}`);
});
