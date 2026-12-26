import test from "node:test";
import assert from "node:assert/strict";
import area from "../../src/kade/data/terrace.json" with { type: "json" };
import { pose, swimPose } from "../../src/kade/camera.ts";
import { commands, consume } from "../../src/kade/commands.ts";
import { snapshot, restore } from "../../src/kade/save.ts";
import { SEA, surfaceFeet } from "../../src/kade/swim.ts";
import { floatOn, waveHeight } from "../../src/kade/swell.ts";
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

test("the open-water approaches each lead out at the bay or quay", async () => {
  const w = await createWorld(area);
  const paths = [
    { from: [-12, -38], via: [-4, -37], exit: [-4, -29], pull: true },
    { from: [19, -57], via: [19, -48], exit: [19, -33] },
    { from: [38, -54], via: [37, -47], exit: [37, -33] },
  ];
  function toward(goal, c) {
    const h = active(w), dx = goal[0] - h.pos.x, dz = goal[1] - h.pos.z;
    w.camera.yaw = Math.atan2(dx, dz);
    c.moveY = Math.min(1, Math.hypot(dx, dz) * 2);
  }
  for (const route of paths) {
    put(w, route.from[0], -5, route.from[1], 0);
    run(w, 6, c => { c.ascend = true; toward(route.via, c); });
    const h = active(w);
    assert.equal(h.water.mode, "swim", JSON.stringify(h.pos));
    run(w, 9, (c, i) => { toward(route.exit, c); c.jump = !!route.pull && i % 36 === 0; });
    assert.equal(h.water.mode, "", JSON.stringify(h.pos));
  }
});

test("weapon and attack commands are ignored while treading water", async () => {
  const w = await createWorld(area);
  w.active = 1;
  put(w, 8, -2.9, -56, Math.PI);
  run(w, 1.4, c => { c.light = c.heavy = c.draw = c.guard = c.use = true; });
  const h = active(w);
  assert.equal(h.water.mode, "swim");
  assert.equal(h.fight.move, "idle");
  assert.equal(h.fight.drawn, false);
  assert.equal(w.fight.mode, "quiet");
});


test("the drowned landing has a seabed and solid columns with a swim-through opening", async () => {
  const w = await createWorld(area);
  const depth = (x, z) => w.physics.ray(x, SEA, z, 0, -1, 0, 9);
  assert.ok(Math.abs(depth(15, -62) - 7) < .02);
  assert.ok(depth(16.55, -59.9) < 4.1);
  assert.ok(depth(14.625, -59.9) > 6);
  put(w, 14.625, -5.7, -58.55, Math.PI);
  run(w, 2, c => { c.moveY = 1; });
  assert.equal(active(w).water.mode, "swim");
  assert.ok(active(w).pos.z < -60.1, JSON.stringify(active(w).pos));
});

test("sprint swims down and up along the camera aim, with Space taking precedence", async () => {
  const w = await createWorld(area);
  put(w, 18, -2.8, -48, Math.PI);
  const h = active(w);
  run(w, .3);
  const surface = h.pos.y;
  run(w, 1.75, (c, i) => { c.moveY = 1; c.run = true; if (!i) c.lookY = .64; });
  assert.ok(h.pos.y < surface - .9 && h.pos.z < -50, JSON.stringify(h.pos));
  const depth = h.pos.y;
  run(w, .65, (c, i) => { c.moveY = 1; c.run = true; if (!i) c.lookY = -1.2; });
  assert.ok(h.pos.y > depth + .35, JSON.stringify(h.pos));
  run(w, 1.6, (c, i) => { c.moveY = 1; c.run = c.ascend = true; if (!i) c.lookY = 1.5; });
  assert.ok(Math.abs(h.pos.y - surface) < .13, JSON.stringify(h.pos));
  run(w, .65, (c, i) => { if (!i) c.lookY = -1.5; });
  const eye = {}, aim = {};
  pose(eye, aim, w.camera);
  assert.ok(eye.y > SEA && aim.y > eye.y, JSON.stringify({ eye, aim }));
});

test("the beach shelf connects to the bed and old dive saves clear the new slope", async () => {
  const w = await createWorld(area);
  const ground = (x, z) => SEA - w.physics.ray(x, SEA, z, 0, -1, 0, 8);
  const near = ground(3.3, -37), across = ground(3.5, -37);
  assert.ok(Math.abs(near - across) < .12, JSON.stringify({ near, across }));
  assert.ok(ground(-1, -37) < near - 1 && Math.abs(ground(-10, -37) + 8.2) < .02);
  assert.ok(Math.abs(ground(18, -49.9) - ground(18, -50.1)) < .12);
  put(w, 3.3, -7.5, -37, Math.PI);
  const old = snapshot(w);
  old.heroes.kade.breath = 23;
  assert.ok(restore(w, old));
  assert.ok(Math.abs(active(w).pos.y - near - .05) < .02);
  assert.equal(active(w).water.mode, "swim");
  assert.equal(active(w).water.breath, 23);
});

test("the camera sweeps the boat hull and the segments between swimming frames", async () => {
  const w = await createWorld(area);
  const point = { x: 7.5, y: -.13, z: -33.1 };
  assert.equal(w.physics.free(point, .18), true);
  assert.equal(w.physics.free(point, .18, true), false);
  put(w, .4, -3.08, -37, Math.PI);
  const c = commands(), eye = {}, at = {}, last = {};
  let steps = 0, nearest = Infinity, maximum = 0, leg = 0;
  const route = [[1.4,-33.3],[-4,-34.9],[-5.1,-40],[.4,-43],
    [4.1,-46.2],[8,-50.3],[9.6,-54],[12.1,-55],[13.5,-52.2],[8.4,-50.8]];
  for (let i = 0; i < 180 * 60; i++) {
    const h = active(w), goal = route[leg % route.length];
    if (Math.hypot(goal[0] - h.pos.x, goal[1] - h.pos.z) < .52) leg++;
    const bearing = Math.atan2(goal[0] - h.pos.x, goal[1] - h.pos.z);
    const aim = bearing + Math.sin(i * .032) * .72;
    const delta = aim - w.camera.yaw;
    c.lookX = -Math.max(-.062, Math.min(.062, Math.atan2(Math.sin(delta), Math.cos(delta))));
    const direction = bearing - (w.camera.yaw - c.lookX);
    c.moveX = -Math.sin(direction); c.moveY = Math.cos(direction);
    const byBoat = Math.hypot(h.pos.x - 11, h.pos.z + 53) < 5.2;
    c.dive = byBoat ? h.pos.y > -4.15 : i % 900 >= 500 && i % 900 < 610;
    c.ascend = !byBoat && i % 900 >= 665 && i % 900 < 780;
    step(w, c);
    consume(c);
    if (!w.camera.swimView.on) continue;
    steps++;
    nearest = Math.min(nearest, w.camera.arm);
    for (const fraction of [.5, 1]) {
      pose(eye, at, w.camera);
      swimPose(eye, at, w.camera.swimView, fraction);
      assert.ok(w.physics.free(eye, .21, true), JSON.stringify({ i, leg, fraction, eye, h: h.pos }));
      if (steps > 1) maximum = Math.max(maximum, Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z));
      Object.assign(last, eye);
    }
  }
  assert.ok(steps > 10400 && leg > 16 && nearest < 1.2, JSON.stringify({ steps, leg, nearest }));
  assert.ok(maximum < .11, `Camera moved ${maximum} m in half a step`);
});

test("boats and a resting swimmer follow the same travelling surface", async () => {
  const position = {}, rotation = {};
  const w = await createWorld(area), h = active(w);
  put(w, 0, surfaceFeet(h), -54, Math.PI);
  let highest = -Infinity, lowest = Infinity;
  run(w, 12, (c, t) => {
    if (t < 120) return;
    const offset = h.pos.y - surfaceFeet(h);
    const water = waveHeight(h.pos.x, h.pos.z, w.steps / 60);
    highest = Math.max(highest, offset); lowest = Math.min(lowest, offset);
    assert.ok(Math.abs(offset - water) < .09, JSON.stringify({ offset, water }));
    if (t % 60) return;
    floatOn(position, rotation, 11, SEA, -53, w.steps / 60);
    assert.ok(Math.abs(position.y - SEA - waveHeight(11, -53, w.steps / 60)) < 1e-8);
    assert.ok(Math.abs(Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w) - 1) < 1e-8);
  });
  assert.ok(highest - lowest > .2, JSON.stringify({highest,lowest}));
});

test("the controller's held ascent can board the rocking boat or pull up at the quay", async () => {
  const w = await createWorld(area), h = active(w);
  put(w, 11.7, -4, -55.1, -.32);
  let boarded = false;
  const boat = run(w, 4, c => {
    boarded ||= h.grounded && w.physics.groundMaterial(h.pos.x, h.pos.y, h.pos.z) === "wood";
    c.moveY = boarded ? 0 : .6; c.ascend = !boarded;
  });
  assert.ok(boat.has("swim") && boarded && h.grounded, JSON.stringify(h.pos));
  assert.equal(w.physics.groundMaterial(h.pos.x, h.pos.y, h.pos.z), "wood");
  run(w, 2.8, c => { c.moveY = 1; w.camera.yaw = 2.82; });
  assert.equal(h.water.mode, "swim", JSON.stringify(h.pos));
  put(w, -1.8, -4, -34.4, 0);
  const quay = run(w, 6, c => { c.moveY = 1; c.ascend = true; });
  assert.ok(quay.has("swim") && quay.has("") && h.pos.y > -.1, JSON.stringify(h.pos));
});

test("holding ascent under the deck takes the swimmer to a side where they can climb", async () => {
  const w = await createWorld(area), h = active(w);
  put(w, 11.08, -5.5, -53.04, 0);
  let boarded = false;
  run(w, 9, c => {
    boarded ||= h.grounded && w.physics.groundMaterial(h.pos.x, h.pos.y, h.pos.z) === "wood";
    w.camera.yaw = Math.atan2(11 - h.pos.x, -53 - h.pos.z);
    c.moveY = boarded ? 0 : .6; c.ascend = !boarded;
  });
  assert.ok(boarded && !h.water.mode, JSON.stringify(h.pos));
});

test("the view clears the rocking hull and follows the player onto the deck", async () => {
  for (const phase of [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5]) {
    const w = await createWorld(area), h = active(w), eye = {}, aim = {};
    w.steps = Math.round(phase * 60);
    w.physics.tide(phase);
    put(w, 11.1, -4.5, -55, 0);
    let boardedAt = -1, framed = 0;
    run(w, 6, (c, i) => {
      if (boardedAt < 0 && h.grounded && w.physics.groundMaterial(h.pos.x, h.pos.y, h.pos.z) === "wood") boardedAt = i;
      if (boardedAt < 0) w.camera.yaw = Math.atan2(11 - h.pos.x, -53 - h.pos.z);
      c.moveY = boardedAt < 0 ? .6 : 0;
      c.ascend = boardedAt < 0;
      if (h.move.kind === "climb" && h.move.t > .43 && h.move.t < .8) {
        const focus = { x: h.pos.x, y: h.pos.y + h.height * .67, z: h.pos.z };
        pose(eye, aim, w.camera);
        swimPose(eye, aim, w.camera.swimView, 1, focus);
        const gap = Math.hypot(focus.x - eye.x, focus.y - eye.y, focus.z - eye.z);
        const dot = ((focus.x - eye.x) * (aim.x - eye.x) + (focus.y - eye.y) * (aim.y - eye.y)
          + (focus.z - eye.z) * (aim.z - eye.z)) / (gap * Math.hypot(aim.x - eye.x, aim.y - eye.y, aim.z - eye.z));
        assert.ok(dot > .90 && Math.hypot(eye.x - focus.x, eye.z - focus.z) > .57,
          JSON.stringify({ phase, dot, eye, focus }));
        framed++;
      }
      if (boardedAt < 0 || i < boardedAt + 50) return;
      pose(eye, aim, w.camera);
      swimPose(eye, aim, w.camera.swimView, 1);
      assert.ok(eye.y > 0 && w.physics.free(eye, .21, true), JSON.stringify({ phase, eye, feet: h.pos }));
    });
    assert.ok(boardedAt >= 0 && !h.water.mode && framed > 10, JSON.stringify({ phase, feet: h.pos, framed }));
    w.physics.world.free();
  }
});
