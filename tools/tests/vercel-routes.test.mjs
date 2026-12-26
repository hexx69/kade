import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { routes } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url)));
const cache = (path) => routes.find((r) => r.headers && new RegExp(r.src).test(path))?.headers["Cache-Control"];

test("hashed files are kept by the browser and pages are always asked for", () => {
  assert.match(cache("/assets/kade-DznqeoEP.js"), /immutable/);
  assert.match(cache("/city/audio/voice.bin"), /no-cache/);
  assert.match(cache("/version.json"), /no-store/);
  assert.match(cache("/"), /no-cache/);
  assert.match(cache("/kade.html"), /no-cache/);
});
