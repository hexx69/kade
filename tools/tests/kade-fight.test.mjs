import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Quaternion, Vector3 } from "three";
import { commands, consume } from "../../src/kade/commands.ts";
import cfg from "../../src/kade/data/fight.json" with {type: "json"};
import area from "../../src/kade/data/terrace.json" with {type: "json"};
import { clearLine, inCapsule, sweepBlade } from "../../src/kade/fight/blade.ts";
import { fightHits } from "../../src/kade/fight/hits.ts";
import { attackOf, begin, blade, duration, phase, LIGHTS } from "../../src/kade/fight/state.ts";
import { CUTS, cutBlade } from "../../src/kade/fight/cuts.ts";
import { createFluid } from "../../src/kade/figure/fluid.ts";
import { createPoser, groundRay } from "../../src/kade/figure/pose.ts";
import { createCombatPose, SWORD_GRIP } from "../../src/kade/figure/combat.ts";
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
const bytes = readFileSync(new URL("../../src/kade/assets/moves.bin", import.meta.url));
const moves = readMoves(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

function opponent(w, gap = 1.15) {
  const h = active(w), g = w.guards[0];
  place(g, h.pos.x, h.pos.y, h.pos.z - gap, 0); h.yaw = h.prevYaw = Math.PI;
  w.physics.world.step();
  return g;
}

test("the four light paths chain from the input buffer and startup cannot be dodged", async () => {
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
      const at = a.startup + a.active + .055;
      for (let ticks = 0; s.time < at && ticks < 90; ticks++) run(w);
      assert.equal(phase(a, s.time), "recovery");
      run(w, 1, {dodge: true});
      assert.equal(s.move, "dodge");
    }
  }
});

test("the authored blade hits in front and misses behind an unlocked Halvar", async () => {
  const w = await bout(), h = active(w), g = opponent(w);
  w.fight.gap = 20;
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

function cutInput(w, name) {
  const h = active(w), s = h.fight;
  if (name === "heavy") { s.charge = 1; return { heavy: true }; }
  if (name === "thrust" || name === "running") return { light: true, moveY: 1, run: name === "running" };
  if (name === "rising") { begin(s, "dodge"); s.time = s.previous = .28; return { light: true }; }
  const link = LIGHTS.indexOf(name);
  if (link > 0) { s.chain = link - 1; s.link = .17; }
  return { light: true };
}

for (const [name, path] of Object.entries(CUTS)) test(`Halvar's ${name} lands from .8, 1.6 and 2.6 metres with the sword held on the path`, async (t) => {
  let tipError = 0, gripError = 0, swing = 0;
  for (const gap of [.8, 1.6, 2.6]) {
    const w = await bout(), h = active(w), g = opponent(w, gap);
    place(w.heroes[0], -4.5, .025, -13.2, Math.PI);
    begin(g.fight, "broken"); w.fight.gap = 20;
    const root = skeleton(moves), ground = groundRay(w.physics);
    root.scale.setScalar(1.86 / 1.75);
    const combat = createCombatPose(root, moves, h), fluid = createFluid(root, h, 1), poser = createPoser(root, moves);
    const hand = root.getObjectByName("Bip01_R_Hand");
    const joints = moves.skeleton.map(spec => root.getObjectByName(spec.name));
    const previous = joints.map(() => new Quaternion()), q = new Quaternion(), handAt = new Vector3(), weaponAt = new Vector3(), tip = new Vector3();
    const shown = blade(), target = blade(), a = attackOf(name);
    const update = () => {
      const at = { ...h.pos, yaw: h.yaw };
      fluid.before(); fluid.step(at, STEP, w.fight.freeze > 0);
      poser.update(at, h.anim, 1, STEP, ground, null, fluid.dip);
      combat.update(1, ground);
      fluid.apply(at, STEP, null);
      combat.driveSword(1, STEP);
    };
    for (let i = 0; i < 15; i++) { run(w); update(); }
    joints.forEach((joint, i) => previous[i].copy(joint.quaternion));
    for (let i = 0; i < Math.ceil((duration(a) + .35) / STEP); i++) {
      run(w, 1, i === 0 ? cutInput(w, name) : {});
      update();
      if (i === 0) assert.equal(h.fight.move, name);
      const grip = combat.mountSword(shown, q);
      // The mounted mesh's hilt and the same point transformed by the displayed hand.
      weaponAt.copy(SWORD_GRIP).multiplyScalar(root.scale.x).applyQuaternion(q);
      const mount = grip.clone().sub(weaponAt);
      hand.localToWorld(handAt.set(.030, -.009, -.029));
      gripError = Math.max(gripError, weaponAt.add(mount).distanceTo(handAt));
      if (h.fight.move === name && h.fight.time >= a.startup && h.fight.time <= a.startup + a.active && h.fight.stoppedAt < 0) {
        cutBlade(path, a, h.fight.time, h, 1, target);
        tipError = Math.max(tipError, tip.set(shown.tip.x, shown.tip.y, shown.tip.z).distanceTo(target.tip));
      }
      joints.forEach((joint, n) => {
        const angle = joint.quaternion.angleTo(previous[n]);
        const weaponArm = /_R_(UpperArm|Forearm|Hand)$/.test(joint.name);
        assert.ok(angle <= (weaponArm ? .62 : .30), `${name} at ${gap} m, ${joint.name} turned ${angle.toFixed(3)} rad in one step`);
        swing = Math.max(swing, angle);
        previous[n].copy(joint.quaternion);
      });
    }
    assert.equal(g.fight.hp, 50 - a.damage, `${name} missed or hit twice from ${gap} m`);
    w.physics.world.free();
  }
  assert.ok(gripError < .01, `grip error ${gripError}`);
  assert.ok(tipError < .01, `tip error ${tipError}`);
  t.diagnostic(`largest grip error ${(gripError * 100).toFixed(2)} cm, tip error ${(tipError * 100).toFixed(2)} cm, joint step ${swing.toFixed(3)} rad`);
});

test("Halvar can carry a cut into guard, dodge, sprint or a jump once the matching window opens", async () => {
  const a = attackOf("light1");
  for (const [fields, move] of [
    [{ guard: true }, "guard"], [{ dodge: true }, "dodge"],
    [{ moveY: 1, run: true }, "idle"], [{ run: true, jump: true, moveY: 1 }, "idle"],
  ]) {
    const w = await bout(), h = active(w);
    opponent(w, 2.6); w.fight.gap = 20;
    run(w, 1, { light: true });
    assert.equal(h.fight.move, "light1");
    run(w, 1, fields);
    assert.equal(h.fight.move, "light1", "the opening cannot cancel the cut");
    w.fight.freeze = 0;
    h.fight.time = h.fight.previous = a.startup + a.active + .19;
    run(w, 1, fields);
    assert.equal(h.fight.move, move);
    if (fields.jump) assert.ok(h.vel.y > 0);
    if (fields.moveY && !fields.jump) assert.ok(Math.hypot(h.vel.x, h.vel.z) > 0);
    w.physics.world.free();
  }
});

test("a cut stops correcting its heading in the last 60 ms and leaves room for an evasion", async () => {
  const w = await bout(), h = active(w), g = opponent(w, 2.6), a = attackOf("light1");
  w.fight.gap = 20;
  run(w, 1, { light: true });
  run(w, Math.ceil((a.startup - .06) / STEP));
  assert.equal(h.fight.move, "light1");
  const yaw = h.yaw;
  place(g, h.pos.x + 1.45, h.pos.y, h.pos.z - .6, 0);
  w.physics.world.step();
  run(w, Math.ceil((a.active + .06) / STEP));
  assert.equal(h.yaw, yaw);
  assert.equal(g.fight.hp, 50);
  w.physics.world.free();
});

test("a light click reaches the enemy in under .3 s", async () => {
  const { CUTS } = await import("../../src/kade/fight/cuts.ts");
  const { attacks } = JSON.parse(readFileSync(new URL("../../src/kade/data/fight.json", import.meta.url)));
  for (const name of ["light1", "light2", "light3", "thrust", "running", "rising"]) {
    assert.ok(CUTS[name]);
    // The blade crosses the body in front of him near the middle of its path.
    const lands = attacks[name].startup + attacks[name].active * .5;
    assert.ok(lands <= .29, `${name} lands after ${lands.toFixed(3)} s`);
  }
});
