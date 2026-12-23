import assert from "node:assert/strict";
import { test } from "node:test";
import { Crowd } from "../../src/world/people.ts";

function scene() {
  const crowd = new Crowd(null, { before: [], ray: () => 2 }, null, null, null);
  const person = () => ({
    ...crowd.base({ x: 0, y: .15, z: 0, t: 0, kind: { clips: {} },
      play(name, rate) { this.name = name; this.rate = rate; } }),
    fixed: [0, .15, 0, 0, "idle_1"],
  });
  return { crowd, person };
}

test("only a recoverable knockdown stands up again", () => {
  const { crowd, person } = scene();
  for (const lethal of [false, true]) {
    const w = person();
    crowd.injure(w, 100, 1, 0, "flee", lethal);
    for (let i = 0; i < 1500 && w.down > 0; i++) crowd.lie(w, 1 / 60);
    assert.equal(w.down > 0, lethal);
    assert.equal(w.p.rate, lethal ? 0 : 1);
    assert.equal(w.hp === 0, lethal);
    assert.ok(w.p.x > 0 && Number.isFinite(w.p.y));
  }
});

test("conversation changes speakers and skips a downed participant", () => {
  const { crowd, person } = scene();
  const group = { all: [person(), person(), person()], turn: 0, t: 0 };
  group.all[1].down = Infinity;
  crowd.converse(group, 1);
  assert.equal(group.turn, 2);
  assert.equal(group.all[0].p.gaze, group.all[2].p);
  crowd.converse(group, 10);
  assert.equal(group.turn, 0);
  assert.equal(group.all[1].p.name, undefined);
});
