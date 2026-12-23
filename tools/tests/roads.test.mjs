import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RoadGraph } from '../../src/world/roads.ts';

describe('RoadGraph', () => {
  const layout = { X: [0, 10, 20], Z: [0, 10] }; // 3x2 grid, 6 nodes

  it('index returns row-major id or -1 for out of bounds', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.index(0, 0), 0);
    assert.equal(g.index(1, 0), 1);
    assert.equal(g.index(2, 0), 2);
    assert.equal(g.index(0, 1), 3);
    assert.equal(g.index(1, 1), 4);
    assert.equal(g.index(2, 1), 5);
    assert.equal(g.index(-1, 0), -1);
    assert.equal(g.index(0, 2), -1);
    assert.equal(g.index(3, 0), -1);
  });

  it('open checks grid bounds', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.open(0, 0), true);
    assert.equal(g.open(2, 1), true);
    assert.equal(g.open(3, 0), false);
    assert.equal(g.open(0, 2), false);
    assert.equal(g.open(-1, 0), false);
  });

  it('links returns true for adjacent open edges', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.links(0, 1), true);   // right
    assert.equal(g.links(1, 0), true);   // left
    assert.equal(g.links(0, 3), true);   // down
    assert.equal(g.links(3, 0), true);   // up
    assert.equal(g.links(0, 4), false);  // diagonal
    assert.equal(g.links(0, 2), false);  // two apart
  });

  it('close blocks and unblocks edges symmetrically', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.links(0, 1), true);
    g.close(0, 1, true);
    assert.equal(g.links(0, 1), false);
    assert.equal(g.links(1, 0), false);
    assert.equal(g.revision, 1);
    g.close(0, 1, false);
    assert.equal(g.links(0, 1), true);
    assert.equal(g.revision, 2);
  });

  it('close with same state does not bump revision', () => {
    const g = new RoadGraph(layout);
    g.close(0, 1, true);
    const rev = g.revision;
    g.close(0, 1, true);
    assert.equal(g.revision, rev);
  });

  it('distance computes Euclidean shortest path on open grid', () => {
    const g = new RoadGraph(layout);
    // 0→1 is one step right = 10
    assert.ok(Math.abs(g.distance(0, 1) - 10) < 1e-9);
    // 0→4 is right+down = 20
    assert.ok(Math.abs(g.distance(0, 4) - 20) < 1e-9);
    // 0→5 is right+right+down = 30
    assert.ok(Math.abs(g.distance(0, 5) - 30) < 1e-9);
    assert.equal(g.distance(0, 0), 0);
  });

  it('distance returns Infinity for invalid ids', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.distance(-1, 0), Infinity);
    assert.equal(g.distance(0, 99), Infinity);
  });

  it('distance reroutes around blocked edge', () => {
    const g = new RoadGraph(layout);
    // block direct right from 0→1, must go down then right then up = 30
    g.close(0, 1, true);
    assert.ok(Math.abs(g.distance(0, 1) - 30) < 1e-9);
  });

  it('distance returns Infinity when no path exists', () => {
    const g = new RoadGraph({ X: [0, 10], Z: [0] }); // 2 nodes, 1 edge
    g.close(0, 1, true);
    assert.equal(g.distance(0, 1), Infinity);
  });

  it('route returns inclusive shortest path', () => {
    const g = new RoadGraph(layout);
    const r = g.route(0, 5);
    assert.deepEqual(r, [0, 1, 2, 5]);
  });

  it('route returns [] when unreachable', () => {
    const g = new RoadGraph({ X: [0, 10], Z: [0] });
    g.close(0, 1, true);
    assert.deepEqual(g.route(0, 1), []);
  });

  it('route returns [] for invalid ids', () => {
    const g = new RoadGraph(layout);
    assert.deepEqual(g.route(-1, 0), []);
    assert.deepEqual(g.route(0, 99), []);
  });

  it('route to self returns single-element path', () => {
    const g = new RoadGraph(layout);
    assert.deepEqual(g.route(3, 3), [3]);
  });

  it('nearest finds closest node by Euclidean distance', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.nearest(1, 1), 0);     // closest to (0,0)
    assert.equal(g.nearest(9, 1), 1);     // closest to (10,0)
    assert.equal(g.nearest(19, 9), 5);    // closest to (20,10)
    assert.equal(g.nearest(11, 9), 4);    // closest to (10,10)
  });

  it('point returns world coordinates', () => {
    const g = new RoadGraph(layout);
    assert.deepEqual(g.point(0), { x: 0, z: 0 });
    assert.deepEqual(g.point(1), { x: 10, z: 0 });
    assert.deepEqual(g.point(3), { x: 0, z: 10 });
    assert.deepEqual(g.point(5), { x: 20, z: 10 });
  });

  it('revision starts at 0 and increments on close', () => {
    const g = new RoadGraph(layout);
    assert.equal(g.revision, 0);
    g.close(0, 1, true);
    assert.equal(g.revision, 1);
    g.close(3, 4, true);
    assert.equal(g.revision, 2);
  });

  it('repeated distance queries leave the closure revision unchanged', () => {
    const g = new RoadGraph(layout);
    const d1 = g.distance(0, 5);
    const rev = g.revision;
    const d2 = g.distance(0, 5);
    assert.equal(d1, d2);
    assert.equal(g.revision, rev); // no rebuild triggered
  });
});

it('routes an irregular directed network and only connects levels at a ramp', () => {
  const nodes = [
    { x: -5, z: 0 }, { x: 0, z: 0 }, { x: 8, z: 3 },
    { x: 0, z: 0, y: 8, layer: 1 }, { x: 14, z: 8, y: 8, layer: 1 },
  ];
  const edges = [
    { from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 1 },
    { from: 2, to: 4, ramp: true }, { from: 4, to: 3 },
  ];
  const graph = new RoadGraph({ nodes, edges });
  assert.equal(graph.nearest(0, 0, 8), 3);
  assert.equal(graph.nearest(0, 0, 8, 0), 1);
  assert.deepEqual(graph.route(0, 3), [0, 1, 2, 4, 3]);
  assert.deepEqual(graph.route(3, 0), []);
  assert.throws(() => new RoadGraph({ nodes, edges: [{ from: 1, to: 3 }] }), /ramp/);
  graph.closeDirection(1, 2, true);
  assert.deepEqual(graph.route(0, 3), []);
  assert.equal(graph.links(2, 1), true);
  graph.closeDirection(1, 2, false);
  assert.deepEqual(graph.route(0, 3), [0, 1, 2, 4, 3]);
});
