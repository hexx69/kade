import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { look, pose } from "../../src/kade/camera.ts";
import { RAPIER, v } from "../../src/kade/physics.ts";
import { commands, consume } from "../../src/kade/commands.ts";
import area from "../../src/kade/data/terrace.json" with {type: "json"};
import cfg from "../../src/kade/data/crab.json" with {type: "json"};
import { begin } from "../../src/kade/fight/state.ts";
import { read, restore, snapshot } from "../../src/kade/save.ts";
import { step } from "../../src/kade/systems.ts";
import { active, createWorld, place } from "../../src/kade/world.ts";

function run(w, count = 1, fields = {}) {
  const c = Object.assign(commands(), fields);
  for (let i = 0; i < count; i++) { step(w, c); consume(c); }
}

async function battle(hero = 1) {
  const w = await createWorld(area);
  w.active = hero;
  w.fight.cleared = 3;
  place(active(w), -.7, .025, -10.35, Math.PI);
  run(w, 1, {use: true});
  assert.equal(w.crab.move, "entrance");
  assert.equal(w.fight.cue[(w.fight.serial - 1) % w.fight.cue.length].sound, "bark");
  run(w, 181);
  assert.equal(w.crab.move, "stalk");
  return w;
}

function near(w, gap = 1.9) {
  const p = w.crab.pos;
  place(active(w), p.x, p.y, p.z + gap, Math.PI);
  w.crab.yaw = 0;
  w.physics.world.step();
}

test("the entrance preserves input and planted crab feet retain ground contact while stalking", async () => {
  const w = await battle(), c = w.crab;
  near(w, 4.2);
  let plants = 0, steps = 0;
  for (let i = 0; i < 110; i++) {
    const prev = c.feet.map(f => ({...f.at, t:f.t}));
    run(w);
    c.feet.forEach((f, n) => {
      if (prev[n].t === 1 && f.t === 1) {
        assert.deepEqual(f.at, {x:prev[n].x,y:prev[n].y,z:prev[n].z}); plants++;
      }
      if (f.t < 1) steps++;
    });
  }
  assert.ok(plants > 100 && steps > 0);
});

test("snap and sweep warn before damage, and a timed Halvar parry permits takedown", async () => {
  const w = await battle(), c = w.crab, h = active(w);
  near(w, 1.96);
  Object.assign(c, {move:"snap", time:cfg.snap - .15, struck:false});
  const hp = h.fight.hp;
  run(w, 7);
  assert.equal(h.fight.hp, hp);
  run(w, 4);
  assert.equal(h.fight.hp, hp - 18);
  w.fight.freeze = 0; near(w);
  begin(h.fight, "idle"); h.fight.drawn = true;
  Object.assign(c, {move:"sweep", time:cfg.sweep - .035, struck:false});
  run(w, 4, {guard:true});
  assert.equal(c.move, "tipped");
  run(w, 11); near(w, 1.45);
  run(w, 1, {takedown:true});
  assert.equal(c.move, "finish");
  run(w, 110);
  assert.equal(c.move, "dead");
  assert.equal(c.damageTiles, 8);
  const saved = read(JSON.stringify(snapshot(w)));
  const loaded = await createWorld(area);
  assert.equal(restore(loaded, saved), true);
  assert.equal(loaded.crab.move, "dead");
  assert.deepEqual(loaded.crab.pos, c.pos);
  assert.equal(loaded.fight.cleared, 3);
});

test("Kade levers the armoured roof, switching preserves the tip, and defeat reloads the retry", async () => {
  const w = await battle(0), c = w.crab, k = active(w);
  near(w, 1.45);
  Object.assign(c, {move:"roof", time:1});
  run(w, 1, {takedown:true});
  assert.equal(c.move, "tipped");
  assert.equal(k.fight.move, "tool");
  place(w.heroes[1], k.pos.x + 1.4, k.pos.y, k.pos.z, Math.PI);
  run(w, 1, {switch:true});
  assert.equal(active(w).name, "halvar");
  assert.equal(c.move, "tipped");
  const loaded = await createWorld(area);
  restore(loaded, read(JSON.stringify(snapshot(w))));
  assert.equal(loaded.crab.move, "heap");
  active(w).fight.hp = 0;
  run(w, 1);
  assert.equal(w.fight.mode, "lost");
  run(w, 136);
  assert.equal(c.move, "heap");
  assert.equal(w.fight.mode, "quiet");
  assert.equal(w.fight.cleared, 3);
});

test("roof armor rejects cuts and a shield stops a thrown tile", async () => {
  const w = await battle(), c = w.crab, h = active(w);
  near(w, 1.65);
  h.fight.drawn = true;
  Object.assign(c, {move:"roof", time:.8});
  begin(h.fight, "idle");
  run(w, 26, {light:true});
  assert.equal(c.hp, cfg.hp);

  begin(h.fight, "idle");
  Object.assign(c, {move:"tiles", time:cfg.tiles - .02, struck:false, yaw:0});
  Object.assign(c.aim, h.pos);
  const hp = h.fight.hp;
  run(w, 21, {guard:true});
  assert.equal(h.fight.hp, hp);
  assert.ok(c.debris.slice(8).some(tile => tile.state === 3));
  assert.ok(w.fight.cue.some(event => event.sound === "guard"));
});

test("close claw tells raise and widen the chase camera, then release it during recovery", async () => {
  const w = await battle(), c = w.crab;
  near(w, 1.94);
  c.move = "stalk";
  const eye = v(), at = v();
  const settle = () => {
    for (let i = 0; i < 48; i++) look(w, 1);
    pose(eye, at, w.camera);
  };
  settle();
  const base = { ...eye, arm: w.camera.arm };
  for (const move of ["snap", "sweep"]) {
    Object.assign(c, {move, time: .35});
    settle();
    assert.ok(w.camera.arm > base.arm + .5);
    assert.ok(eye.y > base.y + .4);
    assert.equal(Math.sign(eye.x - c.pos.x), move === "snap" ? 1 : -1);
    c.time = cfg[move] + .23;
    settle();
    assert.ok(Math.abs(w.camera.arm - base.arm) < .01);
    assert.ok(Math.abs(eye.y - base.y) < .03);
  }
});

test("a wall behind the attacking claw sends the close camera to the open flank", async () => {
  const w = await battle(), c = w.crab;
  near(w, 1.94);
  w.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(.2, 3, 1.1)
    .setTranslation(c.pos.x + .82, c.pos.y + 1, c.pos.z + 3.6));
  w.physics.world.step();
  Object.assign(c, {move: "snap", time: .35});
  for (let i = 0; i < 48; i++) look(w, 1);
  const eye = v();
  pose(eye, v(), w.camera);
  assert.ok(eye.x < c.pos.x - .5);
  assert.ok(w.camera.arm > 2.5);
  assert.ok(w.physics.free(eye, .18));
});

test("each packed Roofcrab shell LOD fits its triangle and draw budget", () => {
  const asset = readFileSync(new URL("../../lab/public/crab.glb", import.meta.url));
  assert.ok(asset.length < 2_500_000);
  const gltf = JSON.parse(asset.toString("utf8", 20, 20 + asset.readUInt32LE(12)));
  assert.equal(gltf.meshes.length, 3);
  for (const [name, limit] of [["Close", 30_000], ["Middle", 10_000], ["Far", 2_500]]) {
    const mesh = gltf.meshes.find(candidate => candidate.name === name);
    assert.equal(mesh.primitives.length, 1);
    assert.ok(gltf.accessors[mesh.primitives[0].indices].count / 3 <= limit);
  }
});
