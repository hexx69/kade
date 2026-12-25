import test from "node:test";
import assert from "node:assert/strict";
import { createPad } from "../../src/kade/pad.ts";
import { commands, consume } from "../../src/kade/commands.ts";
import { createInput } from "../../src/kade/input.ts";
import { createQuality } from "../../src/kade/quality.ts";
import { summary } from "../../src/kade/stats.ts";

const pad = (axes = [0, 0, 0, 0], ...held) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i) })) });

test("pad sticks, dead zone and presses", () => {
  const read = createPad();
  let s = read(pad([.1, -1, .5, 0]), .5);
  assert.deepEqual([s.moveX, s.moveY, s.yaw > 0, s.pitch], [0, 1, true, 0]);
  s = read(pad(undefined, 0, 3, 5), .016);
  assert.deepEqual([s.jump, s.switch, s.run, s.pause], [true, true, true, false]);
  s = read(pad(undefined, 0, 3, 5), .016);
  assert.deepEqual([s.jump, s.switch, s.run], [false, false, true], "a held button is one press");
  assert.equal(read(null, .016).run, false);
});

test("keys and mouse become commands", () => {
  const page = new EventTarget(), canvas = new EventTarget();
  globalThis.window = page;
  globalThis.document = Object.assign(new EventTarget(), { pointerLockElement: null });
  Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [] }, configurable: true });
  let playing = true, pauses = 0;
  const input = createInput(canvas, { playing: () => playing, pause: () => { pauses++; playing = false; }, resume: () => { playing = true; }, stats() {}, record() {} });
  const send = (target, type, extra) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), extra));
  const c = commands();
  send(page, "keydown", { code: "KeyW" }); send(page, "keydown", { code: "KeyD" }); send(page, "keydown", { code: "ShiftLeft" }); send(page, "keydown", { code: "Space" });
  send(page, "keyup", { code: "Space" });
  input.read(c, .016);
  assert.ok(Math.abs(Math.hypot(c.moveX, c.moveY) - 1) < 1e-9 && c.run && c.jump && !c.switch, "a tap between frames is not lost");
  input.read(c, .016);
  assert.ok(c.jump, "kept until a step has used it");
  consume(c);
  send(canvas, "mousedown", {}); send(page, "mousemove", { movementX: 100, movementY: -50 }); send(page, "mouseup", {});
  input.read(c, .016);
  assert.ok(c.lookX > 0 && c.lookY < 0 && !c.jump);
  send(page, "keydown", { code: "Escape" });
  input.read(c, .016);
  assert.equal(pauses, 1);
  assert.deepEqual([c.moveX, c.moveY, c.run], [0, 0, false]);
});

test("render size drops as far as a slow frame asks, at once and soon, and climbs back one step at a time", () => {
  const run = (ms, q = createQuality()) => {
    const changes = [];
    let time = 0;
    for (let i = 0; i < 1800; i++) { time += ms / 1000; if (q.frame(ms / 1000)) changes.push([time, q.ratio]); }
    return { q, changes };
  };
  assert.equal(createQuality().ratio, 1.6, "starts at the sharper preset");
  const slow = run(52);
  assert.deepEqual(slow.changes.map(([, r]) => r), [1]);
  assert.ok(slow.changes[0][0] < 3.2, `took ${slow.changes[0][0]} s`);
  // A little over budget is one step per change.
  const near = run(19);
  assert.deepEqual(near.changes.map(([, r]) => r), [1.5, 1.4, 1.3, 1.2, 1.1, 1]);
  assert.ok(near.changes[1][0] - near.changes[0][0] >= 1.99);
  for (let i = 0; i < 60 * 120; i++) slow.q.frame(1 / 60);
  assert.equal(slow.q.ratio, 2, "and climbs back when frames are fast again");
});

test("slowest 1 % is the mean of the slowest hundredth", () => {
  const times = new Float32Array(200).fill(10);
  times[5] = 30; times[9] = 50;
  const s = summary(times, 200, new Float32Array(200));
  assert.equal(s.slowest, 40); assert.equal(s.worst, 50);
});
