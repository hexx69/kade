import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { HarborWildlife, pigeonThreat, wildlifeActivity } from '../../src/world/harbor-wildlife.ts';

test('pigeons react to a nearby player or moving car, but not distant or parked cars', () => {
  const far = { x: 30, z: 30 };
  assert.equal(pigeonThreat(0, 0, { x: 1, z: 0 }, []), true);
  assert.equal(pigeonThreat(0, 0, far, [{ x: 2, z: 0, speed: 2 }]), true);
  assert.equal(pigeonThreat(0, 0, far, [{ x: 2, z: 0, speed: 0 }]), false);
  assert.equal(pigeonThreat(0, 0, far, [{ x: 20, z: 0, speed: 5 }]), false);
});
test('day, rain and authoritative fixture output gate activity', () => {
  assert.equal(wildlifeActivity('butterfly', 12, 0, 0), 1);
  assert.equal(wildlifeActivity('butterfly', 0, 0, 1), 0);
  assert.equal(wildlifeActivity('butterfly', 12, 1, 0), 0);
  assert.equal(wildlifeActivity('insect', 0, 0, 1, 1), 1);
  assert.equal(wildlifeActivity('insect', 0, 0, 1, 0), 0);
});
test('fixed pools fade with distance and fixture failure, and dispose', () => {
  const scene = new THREE.Scene(), lamp = { x: 0, y: 9, z: 0, output: 1 };
  const w = new HarborWildlife(scene, [lamp], [], [{ x: 0, y: .15, z: 0 }], []);
  const camera = { x: 0, z: 0 }, player = { x: 100, z: 100 };
  for (let i = 0; i < 100; i++) w.update(.1, camera, player, [], 0, 0, 1);
  const insect = w.items.find(a => a.kind === 'insect');
  assert.ok(insect.alpha > .9); const count = w.items.length;
  lamp.output = 0;
  for (let i = 0; i < 100; i++) w.update(.1, camera, player, [], 0, 0, 1);
  assert.ok(insect.alpha < .01); assert.equal(w.items.length, count);
  camera.x = 100;
  for (let i = 0; i < 100; i++) w.update(.1, camera, player, [], 12, 0, 0);
  assert.ok(w.items.every(a => a.alpha < .01));
  w.dispose(); assert.equal(scene.children.length, 0);
});

test('insect swarms recycle onto fixtures beyond the first pool of lamps', () => {
  const scene = new THREE.Scene();
  const lamps = Array.from({ length: 40 }, (_, i) => ({ x: i * 20, y: 9, z: 0, output: 1 }));
  const wildlife = new HarborWildlife(scene, lamps, [], [], []);
  const camera = { x: 0, z: 0 }, player = { x: 1000, z: 0 };
  for (let frame = 0; frame < 30; frame++) wildlife.update(.1, camera, player, [], 0, 0, 1);
  assert.ok(wildlife.swarms.some(swarm => swarm.site === lamps[0]));
  camera.x = 780;
  for (let frame = 0; frame < 60; frame++) wildlife.update(.1, camera, player, [], 0, 0, 1);
  assert.ok(wildlife.swarms.some(swarm => swarm.site === lamps[39]));
  assert.ok(wildlife.swarms.every(swarm => swarm.site !== lamps[0]));
  assert.equal(wildlife.items.length, 96);
  assert.equal(scene.children.length, 1);
});

test('the pigeon pool opens wings gradually to scatter and folds them on landing', () => {
  const wildlife = new HarborWildlife(new THREE.Scene(), [], [], [{ x: 0, y: .15, z: 0 }], []);
  const camera = { x: 0, z: 0 }, player = { x: 10, z: 10 };
  const bird = wildlife.items[0];
  const wing = bird.mesh.geometry.getAttribute('wingPose');
  wildlife.update(.1, camera, player, [], 12, 0, 0);
  assert.equal(wing.getY(0), 0);
  player.x = player.z = 1;
  wildlife.update(.1, camera, player, [], 12, 0, 0);
  assert.ok(wing.getY(0) > 0 && wing.getY(0) < .4);
  for (let i = 0; i < 15; i++) wildlife.update(.1, camera, player, [], 12, 0, 0);
  assert.ok(wing.getY(0) > .95);
  player.x = player.z = 10;
  for (let i = 0; i < 60; i++) wildlife.update(.1, camera, player, [], 12, 0, 0);
  assert.ok(wing.getY(0) < .01);
});
