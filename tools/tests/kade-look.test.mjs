import test from "node:test";
import assert from "node:assert/strict";
import { LOOK, readLook } from "../../src/kade/look.ts";

test("picture settings survive damaged storage and stay in range", () => {
  for (const bad of [null, "", "{", "null", "[]", '{"contrast":"x"}', '{"contrast":null}']) assert.deepEqual(readLook(bad), LOOK);
  assert.deepEqual(readLook('{"contrast":9,"saturation":-3,"depth":0.5}'), { quality: 0, contrast: 1.4, saturation: 0, depth: .5, distance: 2 });
});

test("detail distance is independent of quality and migrates the previous default blur", () => {
  assert.equal(readLook('{"quality":4,"depth":0.6}').depth, 0);
  assert.equal(readLook('{"distance":2,"depth":0.6}').depth, .6);
  assert.deepEqual(readLook('{"distance":99,"quality":1}'), { ...LOOK, distance: 3, quality: 1 });
});
