import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { createWorld, place, active } from "../../src/kade/world.ts";
import { step } from "../../src/kade/systems.ts";
import { commands } from "../../src/kade/commands.ts";
import { STEP } from "../../src/kade/loop.ts";
import { readMoves, skeleton } from "../../src/kade/figure/moves.ts";
import { createPoser, groundRay, ledgeOf } from "../../src/kade/figure/pose.ts";
import { createFluid } from "../../src/kade/figure/fluid.ts";
import { createCombatPose } from "../../src/kade/figure/combat.ts";
import { begin } from "../../src/kade/fight/state.ts";

const read = (path) => readFileSync(new URL("../../src/kade/" + path, import.meta.url));
const area = JSON.parse(read("data/terrace.json")), anim = JSON.parse(read("data/anim.json"));
const file = read("assets/moves.bin");
const moves = readMoves(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/** A hero with a bare figure that is posed after every step, as the drawing does after every frame. */
async function stand(x, y, z, yaw, hero = 0, fullPose = false) {
  const w = await createWorld(area);
  w.active = hero;
  const h = active(w), root = skeleton(moves), poser = createPoser(root, moves);
  if (hero === 1) root.scale.setScalar(1.86 / 1.75);
  const fluid = fullPose ? createFluid(root, h, hero) : null, combat = fullPose ? createCombatPose(root, moves, h) : null;
  const ground = groundRay(w.physics), ledge = { x: 0, y: 0, z: 0, dx: 0, dz: 0, t: 0, climb: false }, c = commands();
  place(h, x, y, z, yaw); w.camera.yaw = yaw; w.camera.cut = true; w.physics.world.step();
  const pose = () => {
    const at = { x: h.pos.x, y: h.pos.y, z: h.pos.z, yaw: h.yaw };
    fluid?.before();
    fluid?.step(at, STEP, false);
    poser.update(at, h.anim, 1, STEP, ground, ledgeOf(h, ledge), fluid?.dip);
    combat?.update(1, ground, STEP);
    fluid?.apply(at, STEP, null);
  };
  const run = (seconds, hands = () => {}, after = () => {}) => {
    for (let n = 0; n < Math.round(seconds / STEP); n++) {
      c.moveX = c.moveY = 0; c.run = c.walk = false; hands(c, n); step(w, c); c.jump = false;
      pose();
      after(n);
    }
  };
  run(.6);
  return { w, h, root, poser, ground, run, pose };
}
/**
 * How far the soles move while they touch the ground, measured on the bones and not on what the poser believes:
 * a heel or ball within 1.5 cm of the floor under it is touching, and the slip of one touch is the farthest it
 * gets from where it came down.
 */
function slipMeter(figure) {
  const feet = ["L", "R"].map((s) => figure.root.getObjectByName(`Bip01_${s}_Foot`));
  const touch = [null, null, null, null], point = new Vector3();
  const out = { worst: 0, touches: 0, down: 0, steps: 0, sink: 0, at: "" };
  out.step = () => {
    out.steps++;
    let down = 0;
    figure.poser.feet.forEach((f, side) => ["heel", "ball"].forEach((end, e) => {
      feet[side].localToWorld(point.copy(f[end]));
      const floor = figure.ground(point.x, figure.h.pos.y, point.z), key = side * 2 + e;
      // A toe may reach into the riser of the next step; only what is under the foot counts as sinking.
      if (floor - point.y < .1) out.sink = Math.max(out.sink, floor - point.y);
      if (point.y - floor > .015 || floor - point.y > .1) return (touch[key] = null);
      down = 1;
      if (!touch[key]) { touch[key] = { at: point.clone(), t: out.steps }; out.touches++; return; }
      const slip = Math.hypot(point.x - touch[key].at.x, point.z - touch[key].at.z);
      if (slip > out.worst) { out.worst = slip; out.at = `${end} ${side ? "R" : "L"} step ${out.steps} (down since ${touch[key].t}) planted ${f.planted} at z ${point.z.toFixed(2)}`; }
    }));
    out.down += down;
  };
  return out;
}

test("the clip file holds what the gait expects, under 3 MB", () => {
  assert.ok(file.byteLength < 3e6);
  for (const [name, c] of Object.entries(anim.clips)) {
    const move = moves.clips[name];
    assert.ok(move, name);
    assert.ok(Math.abs(move.seconds - c.seconds) < .01, `${name}: ${move.seconds} s in the file, ${c.seconds} s in anim.json`);
    if (c.speed) assert.equal(move.speed, c.speed, name);
  }
  for (const name of ["crouchIdle", "crouchWalk", "roll", "slide", "push", "kneel", "swordA", "swordB", "swordC", "block", "hit", "death"]) assert.ok(moves.clips[name], name);
});

for (const [name, hands, seconds] of [
  ["walking", (c) => { c.moveY = 1; c.walk = true; }, 10], ["jogging", (c) => { c.moveY = 1; }, 5], ["sprinting", (c) => { c.moveY = 1; c.run = true; }, 3.5],
]) test(`planted feet slip under 1 cm when ${name} on flat ground`, async (t) => {
  const figure = await stand(-17, 4, 24, Math.PI / 2, 0, true);
  figure.run(1, hands);
  const slip = slipMeter(figure);
  figure.run(seconds, hands, slip.step);
  t.diagnostic(`${name}: worst slip ${(slip.worst * 100).toFixed(2)} cm over ${slip.touches} touches, a foot touches ${(slip.down / slip.steps * 100).toFixed(0)} % of the time, deepest ${(slip.sink * 100).toFixed(1)} cm ${slip.at}`);
  assert.ok(slip.worst < .01, `slip ${slip.worst}`);
  assert.ok(slip.down / slip.steps > .3, "a foot is on the ground often enough");
});

for (const [name, z, yaw] of [["down", 2, Math.PI], ["up", -10, 0]]) test(`planted feet slip under 1 cm on the stairs, going ${name}`, async (t) => {
  const figure = await stand(0, name === "down" ? 4 : 0, z, yaw, 0, name === "down");
  const slip = slipMeter(figure);
  figure.run(9.5, (c) => { c.moveY = 1; c.walk = true; }, slip.step);
  t.diagnostic(`stairs ${name}: worst slip ${(slip.worst * 100).toFixed(2)} cm over ${slip.touches} touches, deepest ${(slip.sink * 100).toFixed(1)} cm ${slip.at}`);
  assert.ok(slip.worst < .01, `slip ${slip.worst}`);
  assert.ok(Math.abs(figure.h.pos.y - (name === "down" ? 0 : 4)) < .2, "got there");
});

test("standing still, the soles rest on the ground", async () => {
  const figure = await stand(0, 4, 24, 0), slip = slipMeter(figure);
  figure.run(3, () => {}, slip.step);
  assert.ok(slip.down === slip.steps && slip.worst < .003 && slip.sink < .01, JSON.stringify({ ...slip, step: undefined }));
});

test("the hands are on the ledge while he climbs", async () => {
  const figure = await stand(5, 4, 7, 0), hands = ["L", "R"].map((s) => figure.root.getObjectByName(`Bip01_${s}_Hand`));
  const at = new Vector3();
  let worst = 0, checked = 0;
  figure.run(1.6, (c, n) => { c.jump = n === 0; }, () => {
    const m = figure.h.move;
    if (m.kind !== "climb" || m.t < .16 || m.t > .42) return;
    for (const hand of hands) {
      at.setFromMatrixPosition(hand.matrixWorld);
      worst = Math.max(worst, Math.abs(at.y - (m.crest - .07)), Math.abs(at.z - (m.z + m.hang + figure.h.radius + .07)));
    }
    checked++;
  });
  assert.ok(checked > 10 && worst < .1, `${checked} steps, hand ${worst} m from the edge`);
});

test("over an obstacle the feet stay near the body's foot point and do not float", async () => {
  for (const [kind, x, z] of [["vault", -6, 8.2], ["climb", 5, 7]]) {
    const figure = await stand(x, 4, z, 0), point = new Vector3();
    let high = 0, checked = 0;
    figure.run(1.6, (c, n) => { c.jump = n === 0; }, () => {
      const m = figure.h.move;
      if (m.kind !== kind || m.t < .5 || m.t > .85) return;
      high = Math.max(high, Math.min(...["L", "R"].map((s, side) => figure.root.getObjectByName(`Bip01_${s}_Foot`).localToWorld(point.copy(figure.poser.feet[side].ball)).y)) - figure.h.pos.y);
      checked++;
    });
    assert.ok(checked > 5 && high < .2, `${kind}: the lower foot is ${high.toFixed(2)} m above the body's foot point`);
  }
});

test("the figure never moves the body", async () => {
  const bare = await createWorld(area), posed = await stand(0, 4, 2, Math.PI);
  const h = active(bare), c = commands();
  place(h, 0, 4, 2, Math.PI); bare.camera.yaw = Math.PI; bare.camera.cut = true; bare.physics.world.step();
  for (let n = 0; n < 36; n++) step(bare, c);
  c.moveY = 1;
  for (let n = 0; n < 200; n++) step(bare, c);
  posed.run(200 * STEP, (k) => { k.moveY = 1; });
  assert.deepEqual(posed.h.pos, h.pos);
});

function jointMeter({ root, h }) {
  const joints = moves.skeleton.map(({ name }) => root.getObjectByName(name));
  const last = joints.map(joint => joint.quaternion.clone());
  return () => {
    for (const [i, joint] of joints.entries()) {
      const angle = last[i].angleTo(joint.quaternion);
      assert.ok(angle <= .3, `${h.name} ${joint.name}: ${angle.toFixed(3)} rad in ${h.anim.state}/${h.fight.move}`);
      last[i].copy(joint.quaternion);
    }
  };
}

for (const hero of [0, 1]) test(`hero ${hero + 1} keeps each displayed joint below .3 radians per step`, async () => {
  const figure = await stand(-17, 4, 24, Math.PI / 2, hero, true);
  const { w, h, run, pose } = figure, measured = jointMeter(figure);
  const walk = c => { c.moveY = 1; c.walk = true; };
  const hips = figure.root.getObjectByName("Bip01"), point = new Vector3();
  const hipHeight = () => hips.getWorldPosition(point).y - h.pos.y;
  const standingHeight = hipHeight();
  run(1.2, walk, () => {
    measured();
    assert.ok(hipHeight() >= standingHeight - .14, `${h.name} drops into a crouch starting a level walk`);
  });
  run(1.15, c => { c.moveY = 1; c.run = true; }, measured);
  run(1.1, walk, measured);
  run(.6, undefined, measured);
  w.camera.yaw = -Math.PI / 2;
  run(1.1, walk, measured);
  run(1.5, (c, i) => { c.jump = i === 0; }, measured);
  for (const move of ["draw", ...(hero ? ["light1", "light2", "light3", "light4"] : ["tool"]), "guard", "stagger", "idle"]) {
    begin(h.fight, move);
    h.fight.drawn = move !== "idle";
    for (let i = 0; i < 65; i++) {
      h.fight.previous = h.fight.time;
      h.fight.time += STEP;
      pose();
      measured();
    }
  }
  w.physics.world.free();

  for (const [x, z] of [[-6, 8.2], [5, 7]]) {
    const figure = await stand(x, 4, z, 0, hero, true);
    const measured = jointMeter(figure);
    figure.run(1.8, (c, i) => { c.jump = i === 0; }, measured);
    figure.w.physics.world.free();
  }
});

test("the leg he stands on comes nearly straight in every walking step, or the walk reads as a slow jog", async () => {
  const figure = await stand(-17, 4, 24, Math.PI / 2), walk = (c) => { c.moveY = 1; c.walk = true; };
  const joint = (name) => new Vector3().setFromMatrixPosition(figure.root.getObjectByName("Bip01_" + name).matrixWorld);
  const bend = (s) => { const k = joint(s + "_Calf"); return Math.PI - joint(s + "_Thigh").sub(k).angleTo(joint(s + "_Foot").sub(k)); };
  figure.run(1.5, walk);
  const best = [[], []];
  let hip = [Infinity, -Infinity], since = 0;
  figure.run(4.4, walk, () => {
    figure.root.updateMatrixWorld(true);
    const y = joint("Pelvis").y; hip = [Math.min(hip[0], y), Math.max(hip[1], y)];
    const cycle = Math.floor(since++ / 66);
    ["L", "R"].forEach((s, i) => { if (figure.poser.feet[i].planted) best[i][cycle] = Math.min(best[i][cycle] ?? 9, bend(s)); });
  });
  for (const side of best) for (const angle of side.slice(0, 3)) assert.ok(angle < .32, `${angle * 57.3} degrees at best`);
  assert.ok(hip[1] - hip[0] < .1, `hips move ${hip[1] - hip[0]} m`);
});
