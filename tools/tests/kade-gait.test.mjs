import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWorld, place, active } from "../../src/kade/world.ts";
import { step } from "../../src/kade/systems.ts";
import { commands } from "../../src/kade/commands.ts";
import { climbAt, CLIPS } from "../../src/kade/gait.ts";
import { STEP } from "../../src/kade/loop.ts";

const json = (name) => JSON.parse(readFileSync(new URL(`../../src/kade/data/${name}.json`, import.meta.url)));
const area = json("terrace"), movement = json("movement"), anim = json("anim");
async function stand(x, y, z, yaw) {
  const w = await createWorld(area), h = active(w);
  place(h, x, y, z, yaw); w.camera.yaw = yaw; w.camera.cut = true; w.physics.world.step();
  run(w, .4);
  return [w, h];
}
function run(w, seconds, hands = () => {}) {
  const c = commands();
  for (let n = 0; n < Math.round(seconds / STEP); n++) { c.moveX = c.moveY = 0; hands(c, n); step(w, c); c.jump = false; }
}
/** The clips that are showing, strongest first. */
const showing = (h) => CLIPS.map((name, i) => [name, h.anim.weight[i]]).filter(([, w]) => w > .02).sort((a, b) => b[1] - a[1]);
const top = (h) => showing(h)[0][0];
const sum = (h) => h.anim.weight.reduce((a, b) => a + b, 0);

test("game speeds are within 8 % of the takes that show them", () => {
  for (const [speed, clip] of [["walk", "walk"], ["jog", "jog"], ["sprint", "sprint"]])
    assert.ok(Math.abs(movement[speed] / anim.clips[clip].speed - 1) <= .08, `${speed}: ${movement[speed]} m/s on a ${anim.clips[clip].speed} m/s take`);
});

test("speed chooses idle, walk, jog and sprint, and back to idle", async () => {
  for (const [clip, hands, speed] of [
    ["walk", (c) => { c.walk = true; }, movement.walk], ["walk", (c) => { c.moveY = .5; }, movement.walk],
    ["jog", () => {}, movement.jog], ["sprint", (c) => { c.run = true; }, movement.sprint],
  ]) {
    const [w, h] = await stand(0, 4, 24, Math.PI);
    assert.equal(top(h), "idle");
    run(w, 1.2, (c) => { c.moveY = 1; hands(c); });
    assert.ok(Math.abs(h.anim.speed - speed) < .06, `${clip}: ${h.anim.speed}`);
    assert.equal(top(h), clip);
    assert.ok(showing(h)[0][1] > .85 && Math.abs(sum(h) - 1) < 1e-5, JSON.stringify(showing(h)));
    run(w, 1.2);
    assert.equal(top(h), "idle");
    assert.ok(showing(h)[0][1] > .99);
  }
});

test("a speed between two takes blends them at one shared phase, and the legs follow the ground", async () => {
  const [w, h] = await stand(0, 4, 24, Math.PI);
  let covered = 0, cycles = 0, last = 0, mixed = false;
  run(w, 2, (c, n) => {
    c.moveY = 1; c.run = n > 60;
    const a = h.anim, i = CLIPS.indexOf("jog"), j = CLIPS.indexOf("sprint");
    if (a.weight[i] > .2 && a.weight[j] > .2) { mixed = true; assert.ok(Math.abs(a.time[i] / anim.clips.jog.seconds - a.time[j] / anim.clips.sprint.seconds) < 1e-5); }
    if (n > 20 && n <= 60) { covered += a.speed * STEP; cycles += (a.phase - last + 1) % 1; }
    last = a.phase;
  });
  assert.ok(mixed, "jog and sprint were shown together");
  const stride = anim.clips.jog.speed * anim.clips.jog.seconds;
  assert.ok(Math.abs(covered / cycles - stride) < stride * .08, `metres per cycle ${covered / cycles}, stride ${stride}`);
});

test("stairs never look like falling", async () => {
  const [w, h] = await stand(0, 4, 2, Math.PI);
  const seen = new Set();
  run(w, 4, (c) => { c.moveY = 1; seen.add(h.anim.state); });
  assert.ok(h.pos.y < .2, "reached the quay");
  assert.ok(!seen.has("fall") && !seen.has("jump") && !seen.has("land"), [...seen].join());
});

test("a jump shows take-off, air and landing", async () => {
  const [w, h] = await stand(0, 4, 24, Math.PI);
  const seen = [];
  run(w, 1.6, (c, n) => { c.jump = n === 1; const name = top(h); if (seen.at(-1) !== name) seen.push(name); });
  assert.deepEqual(seen, ["idle", "jumpStart", "jumpLoop", "jumpLand", "idle"]);
});

test("vault and climb clips follow the move the physics makes", async () => {
  for (const [kind, x, z] of [["vault", -6, 8.2], ["climb", 5, 7]]) {
    const [w, h] = await stand(x, 4, z, 0);
    let checked = 0;
    run(w, 1.6, (c, n) => {
      c.jump = n === 0;
      if (h.move.kind !== kind || h.move.t < .3) return;
      assert.equal(top(h), kind);
      const share = kind === "climb" ? climbAt(h.move.t) : h.move.t;
      assert.ok(Math.abs(h.anim.time[CLIPS.indexOf(kind)] - share * anim.clips[kind].seconds) < 1e-5);
      checked++;
    });
    assert.ok(checked > 10, `${kind}: ${checked}`);
  }
});

test("a turn at speed leans, a straight line does not", async () => {
  const [w, h] = await stand(0, 4, 24, Math.PI);
  run(w, 1, (c) => { c.moveY = 1; c.run = true; });
  assert.ok(Math.abs(h.anim.lean) < .01);
  let most = 0;
  run(w, .25, (c) => { c.moveX = 1; c.run = true; most = Math.abs(h.anim.lean) > Math.abs(most) ? h.anim.lean : most; });
  assert.ok(Math.abs(most) > .08 && Math.abs(most) <= anim.lean + 1e-6, `lean ${most}`);
  // Turning to the right (moveX 1, seen from behind) lowers the yaw.
  assert.ok(most < 0);
});

test("a steady jog never stalls on flat ground", async () => {
  const [w, h] = await stand(-17, 4, 24, Math.PI / 2);
  run(w, .5, (c) => { c.moveY = 1; });
  let slowest = 9;
  run(w, 7, (c, n) => { c.moveY = 1; if (n) slowest = Math.min(slowest, h.anim.speed); });
  assert.ok(slowest > movement.jog * .97, `slowest step ${slowest} m/s`);
});

test("sent the other way from standing, he turns on the spot with the right clip, then sets off", async () => {
  // Yaw 0 faces +z; positive yaw is to the left.
  for (const [x, z, clip] of [[0, -1, "turnAround"], [1, -.4, "turnLeft"], [-1, -.4, "turnRight"]]) {
    const [w, h] = await stand(0, 4, 24, 0);
    const start = { ...h.pos };
    let shown = "", moved = 0, steps = 0;
    run(w, 1, (c) => {
      // Camera looks along +z, so moveX is towards -x.
      c.moveX = -x; c.moveY = z;
      if (h.turn.t < 1) { steps++; moved = Math.max(moved, Math.hypot(h.pos.x - start.x, h.pos.z - start.z)); if (h.turn.t > .5) shown ||= top(h); }
    });
    assert.equal(shown, clip);
    assert.ok(moved < .01 && steps > 8 && steps < 30, `${clip}: moved ${moved} m over ${steps} steps`);
    assert.ok(Math.abs(Math.atan2(Math.sin(h.yaw - Math.atan2(x, z)), Math.cos(h.yaw - Math.atan2(x, z)))) < .05, `${clip}: ends at ${h.yaw}`);
    assert.ok(Math.hypot(h.pos.x - start.x, h.pos.z - start.z) > 1, "then walks");
  }
});

test("a small change of direction needs no turn on the spot", async () => {
  const [w, h] = await stand(0, 4, 24, 0);
  run(w, .1, (c) => { c.moveX = -.7; c.moveY = .7; });
  assert.equal(h.turn.t, 1);
});

test("a run grows out of a walk and eases back into it, without a jump in speed", async () => {
  const [w, h] = await stand(0, 4, 24, Math.PI);
  let last = 0, up = 0, down = 0;
  run(w, .6, (c) => { c.moveY = 1; c.walk = true; });
  assert.ok(Math.abs(h.anim.speed - movement.walk) < .06, `walks at ${h.anim.speed}`);
  last = h.anim.speed;
  run(w, 1.3, (c) => { c.moveY = 1; c.run = true; up = Math.max(up, h.anim.speed - last); last = h.anim.speed; });
  assert.ok(Math.abs(h.anim.speed - movement.sprint) < .06, `runs at ${h.anim.speed}`);
  run(w, 1.2, (c) => { c.moveY = 1; c.walk = true; down = Math.max(down, last - h.anim.speed); last = h.anim.speed; });
  assert.ok(Math.abs(h.anim.speed - movement.walk) < .06, `walks again at ${h.anim.speed}`);
  assert.ok(up / STEP < 5 && down / STEP < 7.5, `${up / STEP} and ${down / STEP} m/s²`);
});
