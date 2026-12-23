import { test } from "node:test";
import assert from "node:assert/strict";
import { FrameProfile } from "../../src/world/frame-profile.ts";

test("frame traces keep long intervals and exclude pauses", () => {
  const profile = new FrameProfile();
  for (const now of [100, 115, 165, 230]) profile.frame(now);
  profile.pause();
  profile.frame(1000);
  profile.frame(1010);
  assert.deepEqual(profile.snapshot(), {
    framesMs: [15, 50, 65, 10], p50: 15, p95: 65, p99: 65, worst: 65,
    over16_67ms: 2, over20ms: 2, over50: 1,
  });
  profile.reset();
  assert.deepEqual(profile.snapshot().framesMs, []);
});

test("frame trace ring exports only retained intervals in capture order", () => {
  const profile = new FrameProfile();
  profile.frame(0);
  profile.frame(100);
  for (let i = 1; i <= 32767; i++) profile.frame(100 + 16 * i);
  profile.frame(100 + 16 * 32767 + 60);
  const trace = profile.snapshot();
  assert.equal(trace.framesMs.length, 32768);
  assert.equal(trace.framesMs[0], 16);
  assert.equal(trace.framesMs.at(-1), 60);
  assert.equal(trace.over50, 1);
});
