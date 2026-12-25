import assert from "node:assert/strict";
import test from "node:test";
import { clipLoader } from "../../src/kade/sound/clips.ts";
import { chooseVariant, voicePool } from "../../src/kade/sound/voices.ts";

test("random variants exclude the last played index", () => {
  assert.equal(chooseVariant(0), -1);
  assert.equal(chooseVariant(1), 0);
  for (let previous = 0; previous < 6; previous++) {
    const choices = Array.from({ length: 5 }, (_, i) => chooseVariant(6, previous, () => (i + .5) / 5));
    assert.deepEqual(choices, [0, 1, 2, 3, 4, 5].filter(index => index !== previous));
  }
});

test("the voice cap drops the quietest including new arrivals, and pause clears the pool", () => {
  const pool = voicePool();
  const source = level => ({
    started: false, stopped: false, disconnected: false, released: false,
    start() { this.started = true; },
    stop() { this.stopped = true; },
    disconnect() { this.disconnected = true; },
    level,
  });
  const play = voice => pool.play(voice, voice.level, () => { voice.released = true; }, 0);
  const voices = Array.from({ length: 32 }, (_, i) => source(i + 1));
  voices.forEach(play);
  const loud = source(40), quiet = source(.5);
  play(loud);
  play(quiet);
  assert.ok(voices[0].stopped && voices[0].released);
  assert.ok(loud.started && !loud.stopped);
  assert.ok(!quiet.started && quiet.disconnected && quiet.released);
  voices[1].onended();
  assert.ok(voices[1].released && !voices[1].stopped);
  pool.stop();
  assert.ok([...voices.slice(2), loud].every(voice => voice.stopped && voice.released));
});

test("missing, unreachable and corrupt recordings are silent and concurrent loads share a request", async () => {
  let calls = 0;
  const load = clipLoader(async () => { throw Error("Unsupported data"); }, async url => {
    calls++;
    if (url === "/offline") throw Error("Offline");
    return new Response(new Uint8Array([1]), { status: url === "/missing" ? 404 : 200 });
  });
  const missing = load("/missing");
  assert.equal(load("/missing"), missing);
  assert.deepEqual(await Promise.all([missing, load("/offline"), load("/corrupt")]), [undefined, undefined, undefined]);
  assert.equal(calls, 3);
});
