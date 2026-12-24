import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { harborNetwork, harborSurface } from "../../src/ui/district-surface.ts";
import { harborCrossesLink, harborPromenade } from "../../src/world/harbor-data.ts";

const data = JSON.parse(readFileSync(new URL("../../public/harbor/district.json", import.meta.url)));

test("the surveyed waterfront routes connect Washington Street and both waterfront destinations", () => {
  const network = harborNetwork(data.links);
  const surface = harborSurface(data);
  let origin = data.spawn;
  for (const id of ["washington-water", "empire-stores", "fulton-ferry"]) {
    const destination = surface.points.find(point => point.id === id);
    const route = network.route(origin, destination);
    assert.ok(route.length > 1, id);
    assert.deepEqual(route[0], network.snap(origin), id);
    assert.deepEqual(route.at(-1), { x: destination.x, z: destination.z }, id);
    origin = destination;
  }
});

test("the Empire Stores pin stays at the centre of a continuous promenade", () => {
  const ring = harborPromenade(data.links);
  const destination = data.pois.find(point => point.id === "empire-stores");
  const west = data.links.find(link => link.id === "174065");
  const east = data.links.find(link => link.id === "174066");
  const count = west.points.length + east.points.length - 1;
  assert.equal(ring.length, count * 2);
  const join = west.points.length - 1;
  const [a, b] = [ring[join], ring.at(-1 - join)];
  assert.ok(Math.abs((a[0] + b[0]) / 2 - destination.x) < 1e-9);
  assert.ok(Math.abs((a[1] + b[1]) / 2 - destination.z) < 1e-9);
  assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - 4.9) < 1e-9);
  assert.equal(harborPromenade([west]), undefined);
});

test("both roadbed seams at Washington and Water leave physical space for the walking link", () => {
  const washington = data.links.filter(link => link.id === "58971");
  assert.equal(washington.length, 1);
  const junction = data.roads.find(road => road.id === "21350000323.0").rings[0];
  const split = junction.findIndex(([x, z]) => x === 652 && z === 336.8);
  assert.notEqual(split, -1);
  const a = junction[(split + junction.length - 1) % junction.length], b = junction[split];
  const c = junction[(split + 1) % junction.length];
  assert.ok(harborCrossesLink(washington, a, b));
  assert.ok(harborCrossesLink(washington, b, c));
  assert.equal(harborCrossesLink(washington, [646.9, 344.3], [647.1, 339.7]), false);
});
