import { test } from "node:test";
import assert from "node:assert/strict";
import { Holster } from "../../src/ui/holster.ts";

test("tap holsters and restores only an available previous weapon", () => {
  const h = new Holster();
  const inventory = Array.from({length:8}, () => ({available:true}));
  assert.equal(h.tap(0,inventory),0);
  assert.equal(h.tap(3,inventory),0);
  assert.equal(h.tap(0,inventory),3);
  assert.equal(h.tap(6,inventory),0);
  inventory[6].available = false;
  assert.equal(h.tap(0,inventory),0);
});
