import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Matrix4, PerspectiveCamera, Vector3 } from "three/webgpu";
import { Car } from "../../src/world/cars.ts";
import { Damage, DAMAGE } from "../../src/world/damage.ts";
import { People } from "../../src/world/people.ts";
import { Police, POLICE } from "../../src/world/police.ts";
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

test("a sedan crosses a shallow-angle kerb and stops at the waterfront rail", t => {
  const physics = new Physics();
  physics.box(0, -.5, 4, 70, .5, 40);
  const outline = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 9 }, { x: 0, y: 9 }];
  physics.pavement(0, 4.5, 100, 9, .15, outline);
  physics.box(0, .85, 8.6, 50, .7, .06);
  const car = new Car(physics, { spec: specs.sedan71 }, "sedan71", -18, 0, -2, 1.22);
  const advance = frames => { for (let i = 0; i < frames; i++) physics.step(STEP); };
  car.driven = true;
  advance(60);
  car.gas = 1;
  for (let i = 0; i < 240 && car.body.translation().z < 3; i++) advance(1);
  const crossed = car.body.translation();
  car.pose();
  const ground = physics.ray(0, 1, 4, 0, -1, 0, 2);
  assert.ok(Math.abs(ground - .85) < .001);
  assert.ok(Object.values(car.wheel).every(wheel => wheel.elements[14] > 0), JSON.stringify(crossed));
  assert.ok(crossed.y > .10 && crossed.y < .24, JSON.stringify(crossed));
  assert.equal(car.onGround, 4);
  let closestZ = crossed.z;
  for (let i = 0; i < 240; i++) {
    advance(1);
    closestZ = Math.max(closestZ, car.body.translation().z);
  }
  t.diagnostic(JSON.stringify({ crossed, ground, closestZ }));
  assert.ok(closestZ > 6.4 && closestZ < 8.4);
  assert.ok(car.body.translation().y < .4);
});

test("light pedal crosses the kerb head-on and from nearly parallel", t => {
  const approaches = [["sedan71", 0], ["sedan71", 1.35], ["compact", 1.35]];
  for (const [name, yaw] of approaches) {
    const physics = new Physics();
    physics.box(0, -.5, 0, 80, .5, 30);
    const outline = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 12 }, { x: 0, y: 12 }];
    physics.pavement(0, 6, 100, 12, .15, outline);
    const car = new Car(physics, { spec: specs[name] }, name, -25, 0, -2, yaw);
    car.driven = true;
    for (let i = 0; i < 60; i++) physics.step(STEP);
    car.gas = .18;
    let crossed = false, steps = 0;
    for (; steps < 480 && !crossed; steps++) {
      physics.step(STEP);
      car.pose();
      crossed = Object.values(car.wheel).every(wheel => wheel.elements[14] > .12);
    }
    assert.ok(crossed, `${name} at ${yaw} radians`);
    t.diagnostic(`${name} at ${yaw} radians crossed after ${(steps * STEP).toFixed(2)} s`);
  }
});

test("sports, classic, compact and heavy vehicles have distinct launches and reverse ratios", t => {
  const result = {};
  for (const name of ["polestar", "vette", "sedan71", "fiat126", "bus"]) {
    const physics = new Physics();
    physics.box(0, -.5, 0, 20, .5, 200);
    const car = new Car(physics, { spec: specs[name] }, name, 0, 0, 0, 0);
    const advance = frames => { for (let i = 0; i < frames; i++) physics.step(STEP); };
    car.driven = true;
    advance(60);
    car.gas = 1;
    advance(180);
    const forward = car.v;
    car.move(0, 0, 0, 0);
    car.gas = 0;
    advance(60);
    car.gas = -1;
    advance(180);
    assert.equal(car.gear, "R");
    assert.ok(-car.v <= car.n.reverse);
    result[name] = [forward, -car.v].map(speed => Math.round(speed * 100) / 100);
  }
  t.diagnostic(JSON.stringify(result));
  for (let i = 0; i < 2; i++) {
    assert.ok(result.polestar[i] > result.sedan71[i] && result.vette[i] > result.sedan71[i]);
    assert.ok(result.sedan71[i] > result.fiat126[i] && result.fiat126[i] > result.bus[i]);
  }
});

test("repeated low-speed shunts spare the engine while severe damage and existing fires persist", () => {
  const { physics, car } = street(), effects = [];
  physics.step(STEP);
  const damage = new Damage({ effect: kind => effects.push(kind) });
  const state = damage.add("test", car);
  const impact = delta => damage.contact(car, 0, .45, 2, 0, 0, -1, car.body.mass() * delta / STEP, STEP);
  for (let i = 0; i < 30; i++) {
    assert.equal(impact(2.5), false);
    impact(0);
  }
  assert.equal(state.power, 1);
  assert.equal(state.fire, 0);
  assert.ok(impact(9));
  damage.step(.2);
  assert.ok(state.power < 1 && !state.fire && effects.includes("smoke"));
  impact(0);
  assert.equal(impact(9), false, "one empty solver frame is still the same impact");
  for (let i = 0; i < 10; i++) impact(0);
  assert.ok(impact(9));
  const legacy = damage.save();
  legacy[0].integrityLost = .85;
  legacy[0].fire = 1;
  damage.restore(legacy);
  damage.step(DAMAGE.fireSeconds - 1);
  assert.equal(state.exploded, true);
  assert.equal(effects.filter(kind => kind === "explosion").length, 1);
});

test("the seated crown clears the measured roof and an open cabin keeps its seat height", () => {
  const matrix = new Matrix4().makeTranslation(2, .15, 3);
  const car = { name: "sedan71", width: 2, length: 5, height: 1.45, kind: { roof: 1.36 },
    driven: true, pos: { x: 2, z: 3 }, matrix };
  const p = { clip: { crown: 1.49 } };
  const people = Object.assign(Object.create(People.prototype), {
    riders: [{ p, car: null, row: 0 }], motorist: { car },
  });
  people.seatRiders(car.pos);
  assert.equal(p.off, false);
  assert.ok(Math.abs(p.y + p.clip.crown - (.15 + car.kind.roof - .07)) < 1e-6);
  car.kind.roof = Infinity;
  people.seatRiders(car.pos);
  assert.ok(Math.abs(p.y - (.15 + car.height - 1.36)) < 1e-6);
});

test("a lost vehicle lead sends one officer on foot while backup sweeps and sight can restart pursuit", () => {
  const witness = { x: 0, y: 0, z: -7, fx: 0, fz: 1, active: true, officer: true };
  const actors = [], movements = [];
  let visible = true;
  const p = new Police({
    witnesses: [witness], lineOfSight: () => visible,
    spawn: i => (actors[i] = { ...witness, slot: i, inCar: true }),
    move: (o, mode, x, z, speed) => movements.push([o.slot, mode, speed]),
    exit: o => { o.inCar = false; }, release() {}, shoot() {},
  });
  const driver = { x: 0, y: 0, z: 0, speed: 7, inCar: true, health: 100 };
  assert.ok(p.crime("injury", 0, 0, 0));
  p.step(.2, driver);
  assert.equal(p.state.phase, "chase");
  visible = false;
  for (let i = 0; i < Math.ceil(POLICE.lostAfter * 10) + 5; i++) p.step(.1, driver);
  assert.equal(p.state.phase, "search");
  assert.equal(actors[0].inCar, false);
  assert.equal(actors[1].inCar, true);
  assert.ok(movements.some(([slot, mode, speed]) => slot === 1 && mode === "search" && speed === 6));
  p.restore(JSON.parse(JSON.stringify(p.save())));
  p.step(.1, driver);
  assert.equal(actors[0].inCar, false);
  assert.equal(actors[1].inCar, true);
  visible = true;
  for (let i = 0; i < 3; i++) p.step(.1, driver);
  assert.equal(p.state.phase, "chase");
  assert.equal(p.state.unseen, 0);
  visible = false;
  for (let i = 0; i < 280; i++) p.step(.1, driver);
  assert.equal(p.state.phase, "clear");
  assert.equal(p.state.level, 0);
  assert.ok(p.state.escapedUntil > 0);
});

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
  const gains = [], panners = [];
  class AudioNode {
    gain = { value: 0, setTargetAtTime(value) { this.value = value; } };
    frequency = { setTargetAtTime() {} };
    pan = { value: 0, setTargetAtTime(value) { this.value = value; }, setValueAtTime(value) { this.value = value; } };
    Q = { value: 0 };
    connect(node) { return node; }
    start() {}
    stop() {}
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "AudioContext", original);
    else delete globalThis.AudioContext;
  });
  globalThis.AudioContext = class {
    currentTime = 0;
    state = "running";
    sampleRate = 32;
    createBuffer() { return { getChannelData: () => new Float32Array(128) }; }
    createGain() { const node = new AudioNode(); gains.push(node.gain); return node; }
    createBufferSource() { return new AudioNode(); }
    createBiquadFilter() { return new AudioNode(); }
    createWaveShaper() { return new AudioNode(); }
    createOscillator() { return new AudioNode(); }
    createStereoPanner() { const node = new AudioNode(); panners.push(node.pan); return node; }
  };
  const audio = sound();
  const [, surge, wash, city, air, tyre, engine] = gains;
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
  assert.deepEqual([surge.value,wash.value], [0,0]);
  audio.set(null,0,2,false,.8);
  const outside = surge.value + wash.value;
  assert.ok(outside > .25 && panners[0].value > 0);
  audio.set(null,0,2,true,-.8);
  assert.ok(surge.value + wash.value < outside * .2 && panners[0].value < 0);
  audio.step("pavement",false,0,1.5);
  assert.ok(panners[1].value < 0);
  audio.step("grass",false,1,1.5);
  assert.ok(panners[1].value > 0);
});
