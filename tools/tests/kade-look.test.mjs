import test from "node:test";
import assert from "node:assert/strict";
import { createLens } from "../../src/kade/attention.ts";
import { LOOK, readLook } from "../../src/kade/look.ts";

test("picture settings survive damaged storage and stay in range", () => {
  for (const bad of [null, "", "{", "null", "[]", '{"contrast":"x"}', '{"contrast":null}']) assert.deepEqual(readLook(bad), LOOK);
  assert.deepEqual(readLook('{"contrast":9,"saturation":-3,"depth":0.5}'), { quality: 0, contrast: 1.4, saturation: 0, depth: .5, distance: 2 });
});

test("detail distance is independent of quality and migrates the previous default blur", () => {
  assert.equal(readLook('{"quality":4,"depth":0.6}').depth, LOOK.depth);
  assert.equal(readLook('{"distance":2,"depth":0.6}').depth, .6);
  assert.deepEqual(readLook('{"distance":99,"quality":1}'), { ...LOOK, distance: 3, quality: 1 });
});

test("a speaker off-centre focuses at view depth while walking keeps the world sharp", () => {
  const lens = createLens(), eye = {x: 0, y: 1.6, z: 0}, gaze = {x: 0, y: 1.6, z: 1};
  const hero = {x: 0, y: 1.6, z: 3};
  const speaker = {x: 3, y: 1.6, z: 4}, seen = {kind: "talk", other: true, at: speaker, tension: 0};
  const talking = lens.update(eye, hero, seen, 0, gaze);
  assert.ok(Math.abs(talking.near - 3.6) < .001 && Math.abs(talking.far - 4.56) < .001);
  const walking = lens.update(eye, hero, {kind: "walk", other: false, at: hero, tension: 0}, 2, gaze);
  assert.ok(walking.blur < .1 && walking.far > 9);
});
