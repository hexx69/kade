import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three/webgpu";
import { Car } from "../../src/world/cars.ts";
import { Physics, RAPIER, STEP } from "../../src/world/physics.ts";
import { Player } from "../../src/world/player.ts";
import { sound } from "../../src/world/sound.ts";

await RAPIER.init();
const specs = JSON.parse(readFileSync(new URL("../../public/city/garage/specs.json", import.meta.url)));

function street() {
  const physics = new Physics();
  physics.box(0, -.5, 0, 25, .5, 200);
  const car = new Car(physics, { spec: specs.polestar }, "polestar", 0, .05, 0, 0);
  car.driven = true;
  return { physics, car };
}

function view(physics, car) {
  car.pose();
  const player = Object.assign(Object.create(Player.prototype), {
    physics, car, camera: new PerspectiveCamera(62), aim: new Vector3(), look: new Vector3(),
    opt: { fov: 58, driveFar: 1, sway: 1 }, swing: 0, lift: 0, rest: 0, was: 0,
    on(action) { return action === "lookBack" && this.back; }, pose() {},
    say(text) { this.hint = text; }, leave() { this.car = null; },
  });
  player.camera.position.set(0, 2, -5);
  return player;
}

test("a light opposing pedal brakes at road speed and engages reverse only near rest", () => {
  const { physics, car } = street();
  const step = (frames) => { for (let i = 0; i < frames; i++) physics.step(STEP); };
  step(90);
  car.gas = 1;
  step(145);
  assert.ok(car.v > 7, `parked start reached ${car.v} m/s`);
  const speed = car.v;
  car.gas = -.15;
  step(1);
  assert.equal(car.brakeLight, 1);
  assert.equal(car.driveLoad, 0);
  assert.notEqual(car.gear, "R");
  assert.equal(car.car.wheelEngineForce(0), 0);

  car.gas = -1;
  step(12);
  assert.ok(car.v < speed && car.v > .3, `hard braking reached ${car.v} m/s`);
  for (let i = 0; i < 240 && car.driveLoad === 0 && car.v > .3; i++) step(1);
  assert.ok(car.v >= -.3 && car.v <= .3);
  assert.equal(car.gear, "R");
  step(110);
  assert.ok(car.v < -1 && car.driveLoad > 0);
  assert.equal(car.brakeLight, 0);

  car.gas = .15;
  step(1);
  assert.equal(car.brakeLight, 1);
  assert.equal(car.driveLoad, 0);
  assert.equal(car.gear, "R");
});

test("steering and tyres still respond through a slow corner and handbrake slide", () => {
  const { physics, car } = street();
  for (let i = 0; i < 90; i++) physics.step(STEP);
  car.body.setLinvel({ x: 0, y: 0, z: 4 }, true);
  car.gas = .2;
  car.turn = .65;
  for (let i = 0; i < 18; i++) physics.step(STEP);
  assert.ok(car.steer > .2 && car.v > 3 && car.v < 5);
  assert.ok(car.body.rotation().y > .04);
  car.hand = true;
  car.body.setLinvel({ x: 7, y: 0, z: 1 }, true);
  physics.step(STEP);
  assert.ok(car.slide > 2.2 && car.roadSpeed > 7);
  assert.equal(car.brakeLight, 1);
  assert.ok(car.car.wheelFrictionSlip(2) < car.car.wheelFrictionSlip(0));
});

test("the follow heading blends at walking speeds and stays behind the chassis in reverse", () => {
  const { physics, car } = street();
  const player = view(physics, car);
  const heading = (forward) => {
    car.v = forward;
    car.body.setLinvel({ x: 4, y: 0, z: forward }, true);
    player.frame(STEP, 0);
    return Math.atan2(player.look.x - car.pos.x, player.look.z - car.pos.z);
  };
  assert.equal(heading(-6), 0);
  assert.equal(heading(3), 0);
  assert.ok(heading(3.9) > 0);
  assert.ok(heading(4.1) - heading(3.9) < .05);
  assert.ok(heading(5) > .25);
  assert.equal(heading(2), 0);
});

test("a close wall and a corner along the smoothing path shorten the driving camera", () => {
  const { physics, car } = street();
  const player = view(physics, car);
  const wall = physics.box(0, 1.6, -1.15, 1, 1.6, .1);
  physics.world.step();
  player.frame(STEP, 0);
  const near = player.camera.position.z;
  assert.ok(near > -1.05 && near < -.5, `wall near camera at z=${near}`);

  physics.world.removeCollider(wall, false);
  physics.box(-1.7, 1.9, -2, .25, .9, .25);
  physics.world.step();
  player.camera.position.set(-4, 2, -4);
  player.frame(STEP, 0);
  assert.ok(player.aim.z < -5, "the preferred camera angle is clear");
  assert.ok(player.camera.position.z > -2.2, "the interpolated angle is occluded");
  for (let i = 0; i < 90; i++) player.frame(STEP, 0);
  assert.ok(player.camera.position.z < -5, "the camera returns to its normal radius");
});

test("orbit release and driving FOV agree at 30, 60 and 120 Hz", () => {
  const samples = [30, 60, 120].map((hz) => {
    const { physics, car } = street();
    const player = view(physics, car);
    car.v = car.roadSpeed = 30;
    player.swing = 1;
    player.lift = .4;
    player.rest = 1.403;
    for (let i = 0; i < hz; i++) player.frame(1 / hz, 1000 * i / hz);
    assert.equal(player.swing, 1);
    player.camera.fov = 56;
    for (let i = 0; i < hz; i++) player.frame(1 / hz, 1000 * (1 + i / hz));
    return [player.swing, player.lift, player.camera.fov];
  });
  for (const sample of samples.slice(1)) sample.forEach((value, i) => assert.ok(Math.abs(value - samples[0][i]) < 1e-10));
  assert.ok(samples[0][0] < .2 && samples[0][2] > 67);
});

test("look-back switches immediately and a fast lateral slide blocks exit and its hint", () => {
  const { physics, car } = street();
  const player = view(physics, car);
  player.back = true;
  player.frame(STEP, 0);
  assert.ok(player.camera.position.z > 5);
  player.back = false;
  car.roadSpeed = 5;
  player.frame(STEP, 0);
  assert.ok(player.camera.position.z < -5);
  assert.equal(player.hint, "");
  player.use();
  assert.equal(player.car, car);
  car.roadSpeed = 3.9;
  player.frame(STEP, 0);
  assert.equal(player.hint, "Get out");
  player.use();
  assert.equal(player.car, null);
});

test("engine and road audio follow drivetrain load, mute and exit", (t) => {
  const gains = [];
  class AudioNode {
    gain = { value: 0, setTargetAtTime(value) { this.value = value; } };
    frequency = { setTargetAtTime() {} };
    Q = { value: 0 };
    connect(node) { return node; }
    start() {}
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "AudioContext", original);
    else delete globalThis.AudioContext;
  });
  globalThis.AudioContext = class {
    currentTime = 0;
    sampleRate = 32;
    createBuffer() { return { getChannelData: () => new Float32Array(128) }; }
    createGain() { const node = new AudioNode(); gains.push(node.gain); return node; }
    createBufferSource() { return new AudioNode(); }
    createBiquadFilter() { return new AudioNode(); }
    createWaveShaper() { return new AudioNode(); }
    createOscillator() { return new AudioNode(); }
  };
  const audio = sound();
  const [, city, air, tyre, engine] = gains;
  const car = { roadSpeed: 10, rpm: .5, slide: 3, gear: "R", driveLoad: .8 };
  audio.set(car, 0);
  assert.ok(engine.value > .15 && air.value > 0 && tyre.value > 0);
  car.driveLoad = 0;
  audio.set(car, 0);
  assert.equal(engine.value, .1);
  audio.vol.engine = 0;
  audio.set(car, 0);
  assert.deepEqual([engine.value, air.value, tyre.value], [0, 0, 0]);
  assert.ok(city.value > 0);
  audio.vol.engine = 1;
  audio.set(null, 0);
  assert.deepEqual([engine.value, air.value, tyre.value], [0, 0, 0]);
});
