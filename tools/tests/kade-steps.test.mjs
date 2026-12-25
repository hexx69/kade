import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { commands } from "../../src/kade/commands.ts";
import { readMoves } from "../../src/kade/figure/moves.ts";
import { CLIPS } from "../../src/kade/gait.ts";
import { STEP } from "../../src/kade/loop.ts";
import { footContacts } from "../../src/kade/sound/steps.ts";
import { step } from "../../src/kade/systems.ts";
import { active, createWorld } from "../../src/kade/world.ts";
import area from "../../src/kade/data/terrace.json" with { type: "json" };

const moves = readMoves(Uint8Array.from(readFileSync(new URL("../../src/kade/assets/moves.bin", import.meta.url))).buffer);
const flat = {
  ...area, name: "steps-test",
  spawns: { kade: { at: [0, .03, 0], yaw: 0 }, halvar: { at: [30, .03, 0], yaw: 0 } },
  pieces: [{ kit: "box", at: [0, -1, 0], size: [120, 1, 160], material: "paving" }],
  collision: [], triggers: [],
};

for (const [mode, clip] of [["walk", "walk"], ["run", "sprint"]]) {
  test(`ten seconds of ${mode} emit one step per baked foot contact`, async () => {
    const w = await createWorld(flat), hero = active(w);
    const actual = [], expected = [];
    const steps = footContacts(w, moves, (h, foot) => { if (h === hero) actual.push([w.steps, foot]); });
    const c = commands(), move = moves.clips[clip], index = CLIPS.indexOf(clip);
    c.moveY = 1;
    c[mode] = true;
    for (let i = 0; i < 120; i++) { step(w, c); steps.tick(); }
    actual.length = 0;
    const bits = () => move.contact[Math.round(hero.anim.time[index] * (move.frames - 1) / move.seconds)];
    let previous = bits();
    for (let i = 0; i < 10 / STEP; i++) {
      step(w, c);
      steps.tick();
      assert.ok(hero.anim.weight[index] > .95);
      const on = bits();
      if (on & ~previous & 1) expected.push([w.steps, 0]);
      if (on & ~previous & 2) expected.push([w.steps, 1]);
      previous = on;
    }
    assert.ok(expected.length > 15);
    assert.deepEqual(actual, expected);
  });
}

test("footstep surface queries use the colliders under the hero", async () => {
  const world = await createWorld(area);
  assert.equal(world.physics.groundMaterial(0, 4, 5), "paving");
  assert.equal(world.physics.groundMaterial(12, -.53, -33.3), "beach");
  assert.equal(world.physics.groundMaterial(-28, 4.72, 1), "meadow");
  assert.equal(world.physics.groundMaterial(-13, 1.1, -19), "wood");
});
