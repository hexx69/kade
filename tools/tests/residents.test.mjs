import assert from "node:assert/strict";
import test from "node:test";
import { harborLine, HarborBus } from "../../src/world/harbor-bus.ts";
import { lay, plan } from "../../src/world/city.ts";
import { Traffic } from "../../src/world/traffic.ts";
import { HARBOR_RESIDENTS, Residents, nightStreet, onShift, residentMemory } from "../../src/world/residents.ts";
import { available, civilianDrive } from "../../src/world/incidents.ts";
import { Economy } from "../../src/world/economy.ts";

function transit() {
  const traffic = new Traffic({}, { before: [], ray: (...args) => args[6] });
  const car = { driven: true, v: 0, door: 0, damage: { driver: "drive" } };
  const stops = harborLine(lay, plan.road);
  const bus = new HarborBus(traffic, stops, car);
  car.ai = { transit: bus };
  return { bus, traffic, stops, car };
}

test("the bus follows existing clockwise road links and stops at a closed link", () => {
  const { bus, traffic, stops } = transit();
  const a = stops[0];
  const start = traffic.lane([a.i, a.j], [a.dx, a.dz]);
  const north = bus.next(start), east = bus.next(north), south = bus.next(east);
  assert.deepEqual([north.d, east.d, south.d, bus.next(south).d], [[0,-1],[1,0],[0,1],[-1,0]]);
  const from = traffic.roads.index(...north.a), to = traffic.roads.index(...north.b);
  traffic.roads.closeDirection(from, to, true);
  try { assert.equal(bus.next(start), null); }
  finally { traffic.roads.closeDirection(from, to, false); }
  assert.deepEqual(bus.next(start), north);
});

test("bus headway follows the exit lane while its body is still turning", () => {
  const { traffic } = transit();
  const position = { x: 60.8, z: 65.83 };
  const car = { pos: position, fwd: { x: -.443, z: -.897 }, length: 11.4, width: 2.906, v: .04 };
  const opposite = { pos: { x: 53.22, z: 58.3 }, fwd: { x: 0, z: 1 }, length: 5.4, width: 2.1, v: 0 };
  const driver = { car, path: [[59.42, 64.35], [59.42, 61.91]] };
  traffic.garage.cars = [car, opposite];
  const speed = () => traffic.followSpeed(driver, position, 1, car.fwd.x, car.fwd.z, car.v, 7);
  assert.equal(speed(), 0);
  driver.transit = true;
  assert.equal(speed(), 7);
  opposite.pos = { x: 59.42, z: 60 };
  assert.equal(speed(), 0);
});

test("only a stopped, aligned bus with an unobstructed door offers boarding", () => {
  const { bus, stops, car, traffic } = transit();
  const stop = stops[0], p = { x: stop.x + 4.55, y: .03, z: stop.laneZ };
  car.v = 3;
  bus.limit(.5, p, -1, 0, 6);
  assert.equal(bus.platform(0), false);
  car.v = 0;
  bus.limit(.5, p, 0, 1, 6);
  assert.equal(bus.platform(0), false);
  traffic.physics.ray = () => .1;
  bus.limit(.5, p, -1, 0, 6);
  assert.equal(bus.platform(0), false);
  traffic.physics.ray = () => 3.5;
  assert.equal(bus.limit(.5, p, -1, 0, 6), 0);
  assert.equal(bus.platform(0), true);
  assert.equal(bus.platform(1), false);
  assert.equal(bus.running(2), false);
  assert.equal(bus.running(8), true);
  bus.dwell = .4;
  bus.limit(.5, p, -1, 0, 6);
  assert.equal(bus.platform(0), false);
  assert.equal(bus.destination, 1);
});

function residentFixture(hour = 8) {
  const { bus } = transit();
  const [profile] = HARBOR_RESIDENTS;
  const voice = { caption() {} };
  const play = { economy: new Economy(), incidents: { memory: new Map() }, voices: voice, player: {} };
  const p = { play() {}, x: 90, y: .15, z: 70, yaw: 0 };
  const w = { p, drive: civilianDrive(profile.id), down: 0, pain: 0, body: { setEnabled() {} } };
  const r = {
    profile, w, job: { shop: "deli" }, ride: true, phase: "waiting", workbound: true,
    home: [{ x: 100, z: 69 }, { x: 90, z: 70 }], work: [{ x: 118, z: 11 }, { x: 125, z: 7 }],
    round: [{ x: 118, z: 11 }], door: {}, bypass: [{ x: 119, z: 8 }], bypassBack: [{ x: 100, z: 69 }],
    step: 0, pause: 0, wait: 0, elapsed: 0, exit: {},
  };
  const life = new Residents({}, play, bus, () => hour);
  life.list.push(r);
  return { life, r, p, bus, play };
}

test("a missed bus starts a foot detour and shop closure sends the waiter home", () => {
  const { life, r } = residentFixture();
  r.wait = 85.99;
  life.onFoot(r, .02, true);
  assert.equal(r.phase, "detour");
  const closed = residentFixture(23);
  closed.life.onFoot(closed.r, .02, true);
  assert.equal(closed.r.phase, "return");
  assert.equal(closed.r.step, 1);
});

test("boarding and arrival need physical contact with the right dock", () => {
  const { life, r, p, bus } = residentFixture();
  bus.platform = index => index === 0;
  bus.entrance = out => Object.assign(out, { x: 90, z: 72, y: .53 });
  life.onFoot(r, .02, true);
  assert.equal(r.phase, "boarding");
  const walk = life.walk.bind(life);
  life.walk = () => false;
  life.onFoot(r, .02, true);
  assert.equal(r.phase, "boarding");
  bus.platform = () => false;
  life.onFoot(r, .02, true);
  assert.equal(r.phase, "waiting");
  bus.platform = index => index === 0;
  life.onFoot(r, .02, true);
  life.walk = walk;
  p.z = 72;
  life.onFoot(r, .02, true);
  assert.equal(r.phase, "riding");
  assert.equal(available(r.w), false);
  life.passengers();
  assert.equal(r.phase, "riding");
  bus.platform = index => index === 1;
  life.passengers();
  assert.equal(r.phase, "alighting");
  assert.equal(p.aboard, false);
  assert.equal(r.exit.x, p.x);
  assert.equal(r.exit.z, bus.stops[1].z - .22);
  p.z = r.exit.z;
  life.onFoot(r, .02, true);
  assert.equal(r.phase, "arrival");
  assert.equal(r.step, r.work.length - 2);
});

test("a reload retries from the boarding stop and shares one saved witness memory", () => {
  const { life, r, p, play } = residentFixture();
  r.phase = "riding";
  p.x = 95;
  p.aboard = true;
  const saved = life.save();
  life.restore(saved);
  assert.equal(r.phase, "waiting");
  assert.equal(p.aboard, false);
  assert.equal(p.x, r.home[1].x);
  assert.equal(life.list.length, 1);
  const m = { incident: 12, outcome: "struck" };
  play.incidents.memory.set(r.profile.family, m);
  assert.equal(residentMemory(r.profile, play.incidents.memory), m);
  life.start(r, true);
  assert.equal(r.pause, 2);
  assert.equal(play.incidents.memory.has(r.profile.id), false);
});

test("the nighttime shift wraps midnight while most incidental pedestrians stay inside", () => {
  const [nora, eli] = HARBOR_RESIDENTS;
  assert.equal(onShift(nora, 8), true);
  assert.equal(onShift(nora, 2), false);
  assert.equal(onShift(eli, 2), true);
  assert.equal(onShift(eli, 6), false);
  const ids = Array.from({ length: 58 }, (_, k) => civilianDrive("walker/" + k).urgency);
  assert.equal(ids.filter(id => id <= nightStreet(8)).length, 58);
  assert.ok(ids.filter(id => id <= nightStreet(2)).length < 29);
});
