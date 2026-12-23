import assert from "node:assert/strict";
import { test } from "node:test";
import { Crowd } from "../../src/world/people.ts";

function scene() {
  const crowd = new Crowd(null, { before: [], ray: () => 2 }, null, null, null);
  const person = () => ({
    ...crowd.base({ x: 0, y: .15, z: 0, t: 0, kind: { clips: {} },
      play(name, rate) { this.name = name; this.rate = rate; } }),
    fixed: [0, .15, 0, 0, "idle_1"],
  });
  return { crowd, person };
}

test("only a recoverable knockdown stands up again", () => {
  const { crowd, person } = scene();
  for (const lethal of [false, true]) {
    const w = person();
    crowd.injure(w, 100, 1, 0, "flee", lethal);
    for (let i = 0; i < 1500 && w.down > 0; i++) crowd.lie(w, 1 / 60);
    assert.equal(w.down > 0, lethal);
    assert.equal(w.p.rate, lethal ? 0 : 1);
    assert.equal(w.hp === 0, lethal);
    assert.ok(w.p.x > 0 && Number.isFinite(w.p.y));
  }
});

test("conversation changes speakers and skips a downed participant", () => {
  const { crowd, person } = scene();
  const group = { all: [person(), person(), person()], turn: 0, t: 0 };
  group.all[1].down = Infinity;
  crowd.converse(group, 1);
  assert.equal(group.turn, 2);
  assert.equal(group.all[0].p.gaze, group.all[2].p);
  crowd.converse(group, 10);
  assert.equal(group.turn, 0);
  assert.equal(group.all[1].p.name, undefined);
});

test("kick reaches a nearby officer once at contact and cannot go through walls", async () => {
  const { Player } = await import("../../src/world/player.ts");
  const {crowd} = scene();
  const officer = { officer:true, active:true, inCar:false, p:{x:0,y:0,z:1.53} };
  crowd.officers = [officer];
  let hits = 0;
  crowd.onOfficerHit = (who,power) => {
    assert.equal(who,officer);
    assert.equal(power,38);
    hits++;
  };
  const p = Object.assign(Object.create(Player.prototype),{
    at:{x:0,y:0,z:0}, clock:0, yaw:Math.PI, health:100, blow:0, crowd
  });
  p.punch(false,true);
  assert.equal(p.action.name,"kick");
  p.advanceStrike(.41);
  assert.equal(hits,0);
  p.advanceStrike(.03);
  p.advanceStrike(.6);
  assert.equal(hits,1);
  crowd.physics.ray = () => .3;
  p.punch(false,true);
  p.advanceStrike(.45);
  assert.equal(hits,1);
});

test("left and right punches alternate and a buffered follow-up waits for recovery", async () => {
  const { Player } = await import("../../src/world/player.ts");
  const hits=[];
  const p = Object.assign(Object.create(Player.prototype),{
    clock:1, yaw:0, health:100, blow:0, crowd:{strike:(_p,power)=>hits.push(power)}
  });
  p.punch();
  const first=p.action.name;
  assert.match(first,/^punch_(right|left)$/);
  p.advanceStrike(p.blow-.11);
  p.punch();
  assert.equal(p.action.name,first);
  p.clock+=.62;
  p.advanceStrike(.12);
  assert.equal(p.action.name,first==="punch_left"?"punch_right":"punch_left");
  p.advanceStrike(.28);
  assert.deepEqual(hits,[24,24]);
});

test("an ordinary attack uses kick reach, but checks for a moving target again at contact", async () => {
  const { Player } = await import("../../src/world/player.ts");
  const {crowd} = scene();
  const o = {officer:true,active:true,p:{x:0,y:0,z:1.66}};
  crowd.officers=[o];
  let hits=0;
  crowd.onOfficerHit=()=>hits++;
  const p=Object.assign(Object.create(Player.prototype),{at:{x:0,y:0,z:0},clock:0,yaw:Math.PI,health:100,blow:0,crowd});
  p.punch();
  assert.equal(p.action.name,"kick");
  o.p.z=2;
  p.advanceStrike(.45);
  assert.equal(hits,0);
});

test("melee turns to the closer side target and never transfers a miss to a bystander", async () => {
  const {Player} = await import("../../src/world/player.ts");
  const {crowd,person} = scene();
  const side=person(), front=person(), behind=person();
  side.p.x=.85; side.p.z=.08;
  front.p.z=1.16; behind.p.z=-.4;
  crowd.list=[side,front,behind];
  const hits=[];
  crowd.injure = w => hits.push(w);
  const p=Object.assign(Object.create(Player.prototype),{at:{x:0,y:0,z:0},clock:1,yaw:Math.PI,health:100,blow:0,crowd});
  p.punch();
  assert.ok(p.face>1.3);
  side.p.z=.3;
  p.advanceStrike(.48);
  assert.deepEqual(hits,[side]);
  assert.deepEqual(p.action.target,[side.p.x,side.p.y,.3]);
  p.advanceStrike(1);
  p.punch(false,true);
  side.p.x=3;
  front.p.x=.6;front.p.z=.4;
  p.advanceStrike(.46);
  assert.equal(hits.length,1);
});

function brawlScene() {
  const {crowd, person} = scene(), w = person(), hits = [];
  w.p.kind.clips.brawl = {fist: {x: -.08, y: 1.37, z: .65}};
  w.p.yaw = Math.PI / 2;
  Object.assign(w, {fight: 8, guardTime: .3, strikeTime: 0});
  crowd.push = () => {};
  crowd.physics.ray = (_x, _y, _z, _dx, _dy, _dz, far) => far;
  crowd.player = {at: {x: 0, y: .15, z: .83}, face: Math.PI, health: 100,
    hurt(...hit) { hits.push(hit); }};
  const tick = n => { for (let i = 0; i < n; i++) if (w.fight > 0) crowd.brawl(w, 1 / 60); };
  return {crowd, w, hits, tick};
}

test("civilian guard faces the player and commits a single hit at full extension", () => {
  const {w, hits, tick} = brawlScene();
  tick(15);
  assert.equal(w.p.name, "brawl");
  assert.ok(Math.abs(w.p.yaw) < .07);
  assert.equal(w.p.t, 0);
  tick(20);
  assert.ok(w.p.t >= 1 && w.p.t < 2);
  assert.equal(hits.length, 0);
  tick(10);
  assert.equal(w.p.t, 2);
  assert.equal(hits.length, 1);
  assert.equal(hits[0][3], "Civilian punch");
  assert.equal(hits[0][4], w);
  tick(20);
  assert.equal(hits.length, 1);
  assert.ok(w.p.t < 2);
});

test("civilian approach stops at a wall and closes to guarded reach on clear ground", () => {
  const {crowd, w, hits, tick} = brawlScene();
  crowd.player.at.z = 2;
  w.p.walk = "walk_f";
  w.p.kind.clips.walk_f = {speed: 1.5};
  let wall = true;
  crowd.physics.ray = (_x, _y, _z, _dx, dy, _dz, far) => dy < 0 ? .35 : wall ? .12 : far;
  tick(5);
  assert.equal(w.p.z, 0);
  assert.equal(w.p.name, "brawl");
  wall = false;
  tick(45);
  assert.ok(Math.abs(w.p.z - (2 - .84)) < .01);
  assert.equal(w.p.name, "brawl");
  assert.equal(hits.length, 0);
});

test("civilian contact misses a sidestep, a frontal guard, a vehicle transition and a solid wall", async () => {
  const {Physics} = await import("../../src/world/physics.ts");
  const physics = await Physics.make();
  physics.box(0, 1, .4, 1, 1, .05);
  physics.world.step();
  for (const avoid of [
    ({crowd}) => { crowd.player.at.x = .46; },
    ({crowd}) => { crowd.player.guarding = true; },
    ({crowd}) => { crowd.player.car = {}; },
    ({crowd}) => { crowd.physics = physics; },
  ]) {
    const setup = brawlScene();
    setup.tick(33);
    assert.ok(setup.w.strikeTime > 0);
    avoid(setup);
    setup.tick(15);
    assert.equal(setup.hits.length, 0);
  }
});

test("injury cancels civilian contact, shows flinch and emits the reaction once", () => {
  const {crowd, w, hits, tick} = brawlScene();
  const lines = [];
  crowd.voices = {say: (kind, p) => lines.push([kind, p])};
  w.p.kind.clips.brawl_flinch = {};
  tick(33);
  crowd.injure(w, 24, 0, -1, "fight");
  tick(30);
  assert.equal(w.strikeTime, 0);
  assert.equal(w.p.name, "brawl_flinch");
  assert.deepEqual(lines, [["HURT", w.p]]);
  assert.equal(hits.length, 0);
});

test("lethal melee records the contact position as the damage direction and death source", async () => {
  const {Player} = await import("../../src/world/player.ts");
  const {crowd, w, tick} = brawlScene();
  const p = Object.assign(Object.create(Player.prototype), crowd.player, {
    health: 6, clock: 2, vel: {x: 0, z: 0}, hurt: Player.prototype.hurt,
  });
  crowd.player = p;
  tick(44);
  assert.equal(p.health, 0);
  assert.equal(p.fatalHit.cause, "Civilian punch");
  assert.equal(p.fatalHit.source, w);
  assert.deepEqual(p.damageFrom, {x: 0, z: 0, until: 2.8});
});
