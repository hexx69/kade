import assert from "node:assert/strict";
import test from "node:test";
import { fetchAll } from "../../src/kade/render/assets.ts";

test("artwork progress uses decoded bytes and leaves compressed totals unknown", async (t) => {
  const plain = new Uint8Array([1, 2]);
  const decoded = new Uint8Array([3, 4, 5]);
  t.mock.method(globalThis, "fetch", async (url) => url === "/plain"
    ? new Response(plain, { headers: { "content-length": "2" } })
    : new Response(decoded, { headers: { "content-length": "1", "content-encoding": "br" } }));
  const progress = [];
  const assets = await fetchAll({ plain: "/plain", compressed: "/compressed" }, (...sample) => progress.push(sample));
  assert.deepEqual(new Uint8Array(assets.plain), plain);
  assert.deepEqual(new Uint8Array(assets.compressed), decoded);
  assert.deepEqual(progress.at(-1), [5, null]);
});

test("a network retry replaces the interrupted transfer's byte count", async (t) => {
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++attempts > 1) return new Response(new Uint8Array([1, 2]), { headers: { "content-length": "2" } });
    let chunks = 0;
    return new Response(new ReadableStream({
      pull(controller) {
        if (chunks++) controller.error(new TypeError("Interrupted network"));
        else controller.enqueue(new Uint8Array([1]));
      },
    }), { headers: { "content-length": "2" } });
  });
  const progress = [];
  const assets = await fetchAll({ art: "/art" }, (...sample) => progress.push(sample));
  assert.equal(attempts, 2);
  assert.ok(progress.some(([got]) => got === 1));
  assert.deepEqual(progress.at(-1), [2, 2]);
  assert.deepEqual(new Uint8Array(assets.art), new Uint8Array([1, 2]));
});
