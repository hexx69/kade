import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWorld, place, active } from "../../src/kade/world.ts";
import { endCinema, step } from "../../src/kade/systems.ts";
import { commands } from "../../src/kade/commands.ts";
import { facing, fitting, SHOTS } from "../../src/kade/cinema.ts";
import { STEP } from "../../src/kade/loop.ts";

const json = (name) => JSON.parse(readFileSync(new URL(`../../src/kade/data/${name}.json`, import.meta.url)));
const area = json("terrace"), data = json("cinema");

async function stand(x, y, z, yaw) {
  const w = await createWorld(area), h = active(w);
  place(h, x, y, z, yaw); w.camera.yaw = yaw; w.camera.cut = true; w.physics.world.step();
  const c = commands();
  const run = (seconds, hands = () => {}) => {
    for (let n = 0; n < Math.round(seconds / STEP); n++) { c.moveX = c.moveY = 0; hands(c, n); step(w, c); c.jump = c.switch = c.cinema = false; }
  };
  run(.4);
  return { w, h, run };
}
const press = (c, n) => { c.cinema = n === 0; };
/** Keys that send the hero along a world direction, whatever the camera is doing. */
function towards(w, c, dx, dz) {
  const film = w.cinema, yaw = !Number.isNaN(film.hold) ? film.hold : film.on && film.shot !== "chase" ? facing(film) : w.camera.yaw;
  c.moveY = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
  c.moveX = -Math.cos(yaw) * dx + Math.sin(yaw) * dz;
}
/** A walk through the places on a list; returns true while there is somewhere left to go. */
function route(points) {
  let i = 0;
  return (w, c) => {
    const h = active(w);
    if (i < points.length && Math.hypot(points[i][0] - h.pos.x, points[i][1] - h.pos.z) < .6) i++;
    if (i >= points.length) return false;
    const [x, z] = points[i], far = Math.hypot(x - h.pos.x, z - h.pos.z);
    towards(w, c, (x - h.pos.x) / far, (z - h.pos.z) / far);
    return true;
  };
}
/** Every cut of a run, with the worst time the hero was out of sight and the worst eye position. */
function watch(w) {
  const cuts = [], out = { cuts, hidden: 0, buried: 0 };
  let count = 0, blind = 0;
  out.step = () => {
    const film = w.cinema, h = active(w);
    if (!film.on || film.shot === "chase") return;
    if (film.count !== count) { count = film.count; cuts.push({ shot: film.shot, side: film.side, at: w.steps, seconds: film.seconds, speed: h.anim.speed }); }
    if (!w.physics.free(film.eye, .15)) out.buried++;
    const seen = [.92, .62].some((up) => w.physics.sight(film.eye, { x: h.pos.x, y: h.pos.y + h.height * up, z: h.pos.z }, h.walker.shape));
    blind = seen ? 0 : blind + STEP;
    out.hidden = Math.max(out.hidden, blind);
  };
  return out;
}

test("shots are chosen by what he does", () => {
  assert.deepEqual(fitting(0, false), ["orbit", "close", "wide"]);
  assert.ok(fitting(1.4, false).includes("close") && !fitting(1.4, false).includes("orbit"));
  assert.ok(!fitting(5, false).includes("close"), "no face shot while sprinting");
  assert.equal(fitting(1.4, true)[0], "high");
  for (const list of [fitting(0, false), fitting(3, false), fitting(3, true)]) assert.ok(list.every((s) => SHOTS.includes(s)) && list.length >= 3);
});

test("a 35 s walk shows at least five shots, never buries the eye or loses him", async () => {
  const { w, h, run } = await stand(-6, 4, 16, Math.PI);
  const seen = watch(w);
  // Stand, walk the terrace, go down the stairs, walk the quay, stand.
  const walk = route([[0, 5], [0, -13], [-9, -16]]);
  run(.1, press);
  run(5, () => seen.step());
  run(30, (c) => { c.walk = true; walk(w, c); seen.step(); });
  const shots = seen.cuts.map((c) => c.shot);
  assert.ok(new Set(shots).size >= 5, shots.join());
  for (let i = 1; i < shots.length; i++) assert.notEqual(shots[i], shots[i - 1], shots.join());
  assert.equal(shots[0], "orbit", "he was standing when it began");
  assert.ok(shots.includes("high"), `stairs: ${shots.join()}`);
  assert.equal(seen.buried, 0);
  assert.ok(seen.hidden <= .3, `hidden for ${seen.hidden} s`);
  for (let i = 1; i < seen.cuts.length; i++) {
    const length = (seen.cuts[i].at - seen.cuts[i - 1].at) * STEP;
    assert.ok(length <= data.maxSeconds + .6, `${shots[i - 1]} held ${length} s`);
  }
  const turned = seen.cuts.filter((c, i) => i && c.side !== seen.cuts[i - 1].side).length;
  assert.ok(turned <= 2, `changed side ${turned} times`);
  assert.ok(h.pos.y < .2, "reached the quay");
});

test("he is never filmed from inside a wall, wherever he stands", async () => {
  for (const [x, y, z] of [[-15, 4, 22.3], [-19.6, 4, 29.6], [2.6, 2, -4], [13, 4, 17], [-6, 4, 8.3], [-10.3, 4, 14.4]]) {
    const { w, run } = await stand(x, y, z, 0);
    const seen = watch(w);
    run(.1, press);
    run(16, () => seen.step());
    assert.equal(seen.buried, 0, `${x},${z}`);
    assert.ok(seen.hidden <= .3, `${x},${z}: hidden ${seen.hidden} s`);
  }
});

test("held keys keep their direction across cuts, and take the new view once released", async () => {
  const { w, h, run } = await stand(-14, 4, 24, Math.PI / 2);
  const seen = watch(w);
  run(1, (c) => { c.moveY = 1; c.walk = true; });
  const yaw = h.yaw;
  let worst = 0;
  run(14, (c, n) => { c.cinema = n === 0; c.moveY = 1; c.walk = true; seen.step(); worst = Math.max(worst, Math.abs(h.yaw - yaw)); });
  assert.ok(seen.cuts.length >= 3, `${seen.cuts.length} cuts`);
  assert.ok(worst < .01, `turned by ${worst}`);
  run(.3);
  assert.ok(Number.isNaN(w.cinema.hold));
  const view = facing(w.cinema);
  run(.5, (c) => { c.moveY = 1; c.walk = true; });
  assert.ok(Math.abs(Math.atan2(Math.sin(h.yaw - view), Math.cos(h.yaw - view))) < .05, `forward is now where the camera looks: ${h.yaw} ${view}`);
});

test("R again returns to the play camera within 0.6 s", async () => {
  const { w, run } = await stand(0, 4, 20, Math.PI);
  const play = w.camera.yaw;
  run(4, press);
  assert.ok(w.cinema.on && w.cinema.shot !== "chase");
  run(.02, (c) => { c.cinema = true; });
  assert.ok(!w.cinema.on && w.cinema.back > .9);
  assert.equal(w.camera.yaw, play, "he stood still, so the view is where it was");
  run(data.returnSeconds + .05);
  assert.equal(w.cinema.back, 0);
});

test("it ends on switch, on pause and before a long fall, not on stairs or a small jump", async () => {
  let { w, run } = await stand(0, 4, 6, Math.PI);
  run(1, press);
  run(.1, (c, n) => { c.switch = n === 0; });
  assert.ok(!w.cinema.on && w.active === 1, "switch");

  ({ w, run } = await stand(0, 4, 20, Math.PI));
  run(2, press);
  endCinema(w, false);
  assert.ok(!w.cinema.on && w.cinema.back === 0, "pause cuts, with nothing left to blend");

  ({ w, run } = await stand(0, 4, 24, Math.PI));
  run(1, press);
  run(1.2, (c, n) => { c.jump = n === 0; });
  assert.ok(w.cinema.on, "a hop on flat ground");

  ({ w, run } = await stand(0, 4, 1.5, Math.PI));
  run(.1, press);
  run(4, (c) => { c.moveY = 1; });
  assert.ok(w.cinema.on, "stairs");

  ({ w, run } = await stand(0, 4, 20, Math.PI));
  const h = active(w);
  run(1, press);
  place(h, 0, 14, 20); h.grounded = false; w.physics.world.step();
  run(.2);
  assert.ok(!w.cinema.on, "a ten metre fall");
});

test("R on the keyboard and View on a pad ask for it once", async () => {
  const { createPad } = await import("../../src/kade/pad.ts");
  const { createInput } = await import("../../src/kade/input.ts");
  const read = createPad(), view = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 8 })) };
  assert.equal(read(view, .016).cinema, true);
  assert.equal(read(view, .016).cinema, false, "held is one press");
  const page = new EventTarget();
  globalThis.window = page;
  globalThis.document = Object.assign(new EventTarget(), { pointerLockElement: null });
  Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [] }, configurable: true });
  const input = createInput(new EventTarget(), { playing: () => true, pause() {}, resume() {}, stats() {}, record() {} });
  const c = commands();
  page.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { code: "KeyR" }));
  input.read(c, .016);
  assert.equal(c.cinema, true);
});
