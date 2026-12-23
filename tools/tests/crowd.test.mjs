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
  const officer = { officer:true, active:true, inCar:false, p:{x:0,y:0,z:1.62} };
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
