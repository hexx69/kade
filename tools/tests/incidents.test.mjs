import assert from "node:assert/strict";
import { test } from "node:test";
import { civilianDrive, StreetIncidents } from "../../src/world/incidents.ts";
import { Crowd } from "../../src/world/people.ts";
import { Play } from "../../src/world/play.ts";

function street() {
  function person(id, x, z, yaw, traits) {
    return { id, p: { x, y: .15, z, yaw }, drive: { ...civilianDrive(id), ...traits },
      wait: 0, down: 0, scared: 0 };
  }
  const a = person("group/0/0", 0, 0, Math.PI / 2, { assertiveness: 1, caution: 0, urgency: 0 });
  const b = person("group/0/1", 1, 0, -Math.PI / 2, { assertiveness: .86, caution: 0, urgency: 0 });
  a.group = b.group = { all: [a, b], t: 0 };
  const first = person("walker/0", .5, -3, 0, { caution: .95 });
  const second = person("walker/1", .5, 3, Math.PI, { caution: .8 });
  const turned = person("walker/2", .4, 6, 0, { caution: 1 });
  const blocked = person("walker/3", .5, -8, 0, { caution: 1 });
  const near = { x: .5, y: .15, z: -2 };
  const contacts = [];
  const ports = { civilians: [a, b, first, second, turned, blocked], random: () => .98,
    clear: (from) => from !== blocked.p, cue() {}, finish() {}, officerSaw: () => false,
    approach: () => "ready",
    strike: (attacker, victim) => { contacts.push([attacker.id, victim.id]); return true; } };
  const incidents = new StreetIncidents(ports);
  const tick = (seconds) => { for (let t = 0; t < seconds; t += .02) incidents.step(.02, near); };
  return { a, b, first, second, turned, blocked, near, incidents, ports, contacts, tick };
}

test("street pairs start locally without input, and can disengage based on motives", () => {
  const { a, b, incidents, ports, tick, contacts } = street();
  ports.clear = () => false;
  tick(4);
  assert.equal(incidents.active, null);
  ports.clear = () => true;
  b.drive.caution = b.drive.urgency = 1;
  tick(2);
  assert.equal(incidents.active.a, a);
  tick(3.65);
  assert.equal(incidents.memory.get(a.id).outcome, "walked away");
  assert.deepEqual(contacts, []);
  tick(35);
  assert.equal(incidents.active, null);
});

test("real Play interaction checks facing, reach, line of sight and eligibility before mediating", () => {
  const { a, near, incidents, ports, tick, contacts } = street();
  const p = { at: near, yaw: 0, health: 100 };
  const play = Object.assign(Object.create(Play.prototype), {
    player: p, incidents, police: { state: {} }, shopCounter: () => null, canPetDog: () => false,
  });
  tick(3.2);
  play.interact();
  assert.equal(incidents.active.mediated, false);
  p.yaw = Math.PI;
  near.z = -4;
  play.interact();
  assert.equal(incidents.active.mediated, false);
  near.z = -2;
  p.weaponAim = true;
  play.interact();
  assert.equal(incidents.active.mediated, false);
  p.weaponAim = false;
  ports.clear = () => false;
  play.interact();
  assert.equal(incidents.active.mediated, false);
  ports.clear = () => true;
  play.interact();
  assert.ok(incidents.active.mediated);
  assert.equal(play.canMediate(), false);
  tick(.8);
  assert.equal(incidents.memory.get(a.id).outcome, "mediated");
  assert.deepEqual(contacts, []);
});

test("a witness who saw contact replaces an interrupted caller and memories survive a new scene", () => {
  const { incidents, a, first, second, turned, blocked, ports, tick, contacts } = street();
  for (let t = 0; t < 20 && !incidents.active?.caller; t += .1) tick(.1);
  const i = incidents.active;
  assert.equal(i.outcome, "struck");
  assert.equal(i.caller, first);
  assert.deepEqual(contacts, [[i.aggressor.id, i.victim.id]]);
  first.scared = 2;
  tick(.3);
  assert.equal(i.caller, second);
  assert.equal(i.reported, false);
  tick(2);
  assert.equal(i.reported, true);
  assert.equal(i.caller, undefined);
  assert.equal(incidents.memory.get(second.id).aggressor, i.aggressor.id);
  assert.equal(incidents.memory.has(turned.id), false);
  assert.equal(incidents.memory.has(blocked.id), false);
  const reload = new StreetIncidents(ports);
  reload.restore(JSON.parse(JSON.stringify(incidents.save())));
  assert.equal(reload.active, null);
  assert.equal(reload.memory.get(a.id).outcome, "struck");
  assert.deepEqual(civilianDrive(a.id), civilianDrive(a.id));
  reload.step(4, a.p);
  assert.equal(reload.active, null);
});

test("the crowd strike applies only at visible contact and aims victim reaction away from the attacker", () => {
  const { a, b } = street();
  a.p.x = -.72; a.p.yaw = Math.PI / 2; b.p.x = 0;
  a.p.kind = { clips: { brawl: { fist: { x: 0, y: 1.3, z: .72 } } } };
  const physics = { before: [], ray: () => .3 };
  const crowd = new Crowd(null, physics, null, null, null);
  let hit;
  crowd.injure = (w) => { hit = w; };
  assert.equal(crowd.incidentStrike(a, b), false);
  a.p.x = -1.2; a.ox = a.oz = 0;
  physics.ray = (_x, _y, _z, _dx, dy, _dz, reach) => dy < 0 ? .3 : reach;
  let stance;
  for (let i = 0; i < 60 && stance !== "ready"; i++) stance = crowd.approachIncident(a, b, 1/60);
  assert.equal(stance, "ready");
  assert.ok(a.p.x > -1 && a.ox > .2);
  physics.ray = (_x, _y, _z, _dx, _dy, _dz, reach) => reach;
  assert.equal(crowd.incidentStrike(a, b), true);
  assert.equal(hit, b);
  assert.equal(b.reactionFrom, a.p);
  b.down = 3;
  assert.equal(crowd.incidentStrike(a, b), false);
});

test("NPC response sends an officer to the identified aggressor with zero player heat", () => {
  const { incidents, ports, tick } = street();
  ports.officerSaw = () => true;
  tick(15);
  const i = incidents.active;
  assert.ok(i.reported);
  assert.equal(i.caller, undefined);
  const p = i.aggressor.p;
  p.play = () => {};
  const police = { state: { level: 0, heat: 0 } };
  const o = { active: true, inCar: false, p: { play() {} }, x: p.x, y: p.y, z: p.z - 2, fx: 0, fz: 1 };
  const play = Object.assign(Object.create(Play.prototype), {
    incidents, police, player: { at: { x: 15, y: 0, z: 4 }, health: 100 },
    spawn: () => o, sight: () => false, voices: { say() {} },
  });
  play.incidentResponse();
  assert.equal(o.mode, "search");
  assert.equal(play.incidentResolved, false);
  play.sight = () => true;
  play.incidentResponse();
  assert.equal(o.mode, "arrest");
  assert.equal(o.tx, p.x);
  assert.equal(o.tz, p.z);
  assert.equal(police.state.heat, 0);
});
