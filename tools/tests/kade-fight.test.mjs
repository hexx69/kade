import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commands, consume } from "../../src/kade/commands.ts";
import cfg from "../../src/kade/data/fight.json" with {type: "json"};
import area from "../../src/kade/data/terrace.json" with {type: "json"};
import { clearLine, inCapsule, sweepBlade } from "../../src/kade/fight/blade.ts";
import { fightHits } from "../../src/kade/fight/hits.ts";
import { begin, phase, LIGHTS } from "../../src/kade/fight/state.ts";
import { createCombatPose } from "../../src/kade/figure/combat.ts";
import { readMoves, skeleton } from "../../src/kade/figure/moves.ts";
import { createLoop, STEP } from "../../src/kade/loop.ts";
import { v } from "../../src/kade/physics.ts";
import { read, restore, snapshot } from "../../src/kade/save.ts";
import { step } from "../../src/kade/systems.ts";
import { active, createWorld, place } from "../../src/kade/world.ts";

function run(w, count = 1, fields = {}) {
  const c = Object.assign(commands(), fields);
  for (let i = 0; i < count; i++) { step(w, c); consume(c); }
}
async function bout(cleared = 0) {
  const w = await createWorld(area);
  run(w, 1, {switch: true});
  place(active(w), -.7, .025, -10.35, Math.PI);
  w.camera.yaw = Math.PI; w.fight.cleared = cleared;
  run(w, 44, {draw: true});
  assert.equal(active(w).fight.drawn, true);
  run(w, 1, {use: true});
  assert.equal(w.fight.round, cleared + 1);
  return w;
}
function opponent(w, gap = 1.15) {
  const h = active(w), g = w.guards[0];
  place(g, h.pos.x, h.pos.y, h.pos.z - gap, 0); h.yaw = h.prevYaw = Math.PI;
  w.physics.world.step();
  return g;
}

test("four authored attacks chain from the input buffer; startup cannot be dodged", async () => {
  const w = await bout();
  const s = active(w).fight;
  w.fight.gap = 20;
  run(w, 1, {light: true});
  for (const [i, id] of LIGHTS.entries()) {
    assert.equal(s.move, id);
    const a = cfg.attacks[id];
    assert.equal(phase(a, s.time), "startup");
    if (i === 0) {
      run(w, 1, {dodge: true});
      assert.equal(s.move, id);
      run(w, 15);
      assert.equal(s.move, id, "startup press expired before recovery");
    }
    if (i < 3) {
      const remain = a.startup + a.active + a.recovery - s.time;
      run(w, Math.floor((remain - .065) / STEP));
      run(w, 1, {light: true});
      run(w, 5);
    } else {
      run(w, 22);
      assert.equal(phase(a, s.time), "recovery");
      run(w, 1, {dodge: true});
      assert.equal(s.move, "dodge");
    }
  }
});

test("a live blade sample hits in front with an unobstructed path", async () => {
  const w = await bout(), h = active(w), g = opponent(w);
  w.fight.gap = 20;
  const bytes = readFileSync(new URL("../../src/kade/assets/moves.bin", import.meta.url));
  const moves = readMoves(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const root = skeleton(moves); root.scale.setScalar(1.86 / 1.75);
  const pose = createCombatPose(root, moves, h);
  w.fight.sampler = (_, out) => { pose.update(1); pose.blade(out); };
  run(w, 26, {light: true});
  assert.equal(g.fight.hp, 40);
  assert.equal(h.fight.charge, .25);
  assert.ok(w.fight.markIndex > 0);
  place(g, h.pos.x, h.pos.y, h.pos.z + 1, Math.PI);
  w.physics.world.step();
  w.fight.lock = -1;
  run(w, 22);
  run(w, 35, {light: true});
  assert.equal(g.fight.hp, 40);
});

test("shaft sweep clips at a wall and detects only the body it intersects", () => {
  const before = { base: v(0, 1, 0), tip: v(0, 1, 1.2) }, after = { base: v(.6, 1, 0), tip: v(.6, 1, 1.2) };
  const target = v(.3, 0, .8), wall = v();
  const clear = (_x, _y, _z, _dx, _dy, _dz, far) => far;
  const blocked = (_x, _y, z, _dx, _dy, dz, far) => dz > 0 ? Math.min(far, (.39 - z) / dz) : far;
  let hit = false;
  const visit = p => { hit ||= inCapsule(p, target, 1.7, .2); };
  assert.equal(sweepBlade(before, after, clear, wall, visit), false);
  assert.ok(hit);
  hit = false;
  assert.equal(sweepBlade(before, after, blocked, wall, visit), true);
  assert.equal(hit, false);
  assert.equal(clearLine(blocked, before.base, before.tip), false);
});

test("parry ends at 150 ms; broken guards are finished once", async () => {
  const w = await bout(), h = active(w), g = opponent(w);
  w.fight.turn = 0;
  w.fight.sampler = (_, blade) => {
    Object.assign(blade.base, {x: h.pos.x, y: h.pos.y + .91, z: h.pos.z - .6});
    Object.assign(blade.tip, {x: h.pos.x, y: h.pos.y + .91, z: h.pos.z});
  };
  function incoming(time) {
    begin(h.fight, "guard"); h.fight.time = time;
    begin(g.fight, "guardCut"); g.fight.time = .56;
    w.fight.freeze = 0; fightHits(w);
  }
  incoming(.151);
  assert.equal(g.fight.balance, 40);
  assert.equal(h.fight.balance, 76);
  incoming(.150);
  assert.equal(g.fight.balance, 5);
  assert.equal(w.fight.freeze, .09);
  incoming(.05);
  assert.equal(g.fight.move, "broken");
  w.fight.freeze = 0; w.fight.turn = -1; w.fight.gap = 4;
  run(w, 45, {takedown: true});
  assert.equal(g.fight.hp, 0);
  assert.equal(g.fight.move, "fall");
  assert.equal(w.fight.markIndex, 3);
});

test("three guards take one turn, reloading goes to the stairs, pause does not advance", async () => {
  const w = await bout(2);
  for (let i = 0; i < 310; i++) {
    run(w);
    assert.ok(w.guards.filter(g => g.fight.move.startsWith("guard") && g.fight.move !== "guard").length <= 1);
  }
  const loop = createLoop(c => step(w, c)), time = w.steps;
  loop.advance(0, commands());
  assert.equal(w.steps, time);
  run(w, 1, {switch: true});
  assert.equal(w.active, 0);
  assert.ok(w.fight.switchSafe > .3);
  restore(w, read(JSON.stringify(snapshot(w))));
  assert.equal(w.fight.mode, "quiet");
  assert.equal(w.fight.cleared, 2);
  assert.equal(active(w).pos.y, 4);
  assert.ok(w.guards.every(g => !g.walker.shape.isEnabled()));
});

test("the bell gates each larger wave and a lost round returns to the stairs", async () => {
  const w = await bout();
  for (let round = 1; round <= 3; round++) {
    assert.equal(w.fight.round, round);
    assert.equal(w.guards.filter(g => g.walker.shape.isEnabled()).length, round);
    if (round === 3) break;
    for (let i = 0; i < round; i++) {
      const g = w.guards[i];
      g.fight.hp = 0; begin(g.fight, "fall");
    }
    run(w, 62);
    assert.equal(w.fight.cleared, round);
    assert.equal(w.fight.mode, "quiet");
    run(w, 80);
    assert.equal(w.fight.mode, "quiet", "waiting never starts another round");
    run(w, 1, {use: true});
  }
  active(w).fight.hp = 0; begin(active(w).fight, "fall");
  run(w, 1);
  assert.equal(w.fight.mode, "lost");
  run(w, 134);
  assert.equal(w.fight.mode, "quiet");
  assert.equal(w.fight.cleared, 2);
  assert.ok(Math.abs(active(w).pos.y - 4) < .001);
});

test("ringing the bell or clicking draws a sheathed sword", async () => {
  const w = await createWorld(area);
  run(w, 1, {switch: true});
  place(active(w), -.7, .025, -10.35, Math.PI);
  run(w, 40);
  run(w, 1, {use: true});
  assert.equal(w.fight.mode, "active");
  run(w, 44);
  assert.equal(active(w).fight.drawn, true, "the bell draws the sword");
  w.fight.gap = 20;
  begin(active(w).fight, "idle"); active(w).fight.drawn = false;
  run(w, 1, {light: true}); run(w, 44);
  assert.equal(active(w).fight.drawn, true, "a click draws the sword");
});

test("Halvar's back stays above the cut's lean limit throughout the blend-free pose", async () => {
  const w = await bout(), h = active(w);
  const bytes = readFileSync(new URL("../../src/kade/assets/moves.bin", import.meta.url));
  const moves = readMoves(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const root = skeleton(moves), pose = createCombatPose(root, moves, h);
  const neck = root.getObjectByName("Bip01_Neck");
  const spine = root.getObjectByName("Bip01_Spine");
  for (const move of [...LIGHTS, "heavy"]) {
    begin(h.fight, move);
    const {startup, active, recovery} = cfg.attacks[move];
    for (let t = 0; t < startup + active + recovery; t += 1 / 120) {
      h.fight.time = t;
      pose.update(1);
      const a = neck.matrixWorld.elements, b = spine.matrixWorld.elements;
      const lean = Math.atan2(Math.hypot(a[12] - b[12], a[14] - b[14]), a[13] - b[13]);
      assert.ok(lean <= (move === "heavy" ? Math.PI / 4 : Math.PI / 6), `${move} at ${t.toFixed(2)} s: ${(lean * 180 / Math.PI).toFixed(1)}°`);
    }
  }
});
