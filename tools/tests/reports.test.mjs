import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Police} from '../../src/world/police.ts';
const person = () => ({active:true,x:0,y:0,z:0,fx:1,fz:0});
const tick = (p,dt) => p.step(dt,{health:100,x:0,y:0,z:0,speed:4});
test('patrol supersedes a pending call without double counting the incident',()=>{
  const car={...person(),officer:true,active:false};
  const p=new Police({witnesses:[person(),car],lineOfSight:()=>true,spawn:()=>null});
  assert.ok(p.crime('theft',5,1,0,2));
  assert.equal(p.crime('theft',5,1,0,2),false);
  car.active=true;
  assert.ok(p.crime('theft',5,1,0,2));
  assert.equal(p.state.heat,2);
  tick(p,3);
  assert.equal(p.state.heat,2);
});
test('interrupting one caller leaves the other reporting, clearing cancels all',()=>{
  const a=person(), b=person();
  const p=new Police({witnesses:[a,b],lineOfSight:()=>true,canReport:w=>w.active,spawn:()=>null});
  assert.ok(p.crime('theft',5,1,0,1));
  assert.ok(p.crime('injury',11,1,0,1));
  a.active=false;
  tick(p,1.2);
  assert.equal(p.state.heat,4);
  tick(p,1);
  assert.ok(p.crime('theft',5,1,0,1));
  p.clear();
  tick(p,2);
  assert.equal(p.state.heat,0);
});
test('autosave preserves a search without restoring cuffs or trusting a saved level',()=>{
  const p=new Police({witnesses:[person()],lineOfSight:()=>true,spawn:()=>null});
  p.crime('injury',6,1,0);
  tick(p,18);
  const save=JSON.parse(JSON.stringify(p.save()));
  const q=new Police({spawn:()=>null});
  q.restore(undefined);
  q.restore({...save,heat:99});
  assert.equal(q.state.level,0);
  q.restore({...save,level:99,arrest:2,result:'busted'});
  assert.equal(q.state.level,2);
  assert.equal(q.state.lastX,6);
  assert.equal(q.state.phase,'search');
  assert.equal(q.state.arrest,0);
  assert.equal(q.state.result,null);
  tick(q,60);
  assert.equal(q.state.level,0);
});

test('road response, cover, reacquisition and escape repeat at levels one and two', () => {
  const witness = person();
  const target = { health: 100, x: 4, y: 0, z: 0, speed: 5, inCar: false };
  const units = [], moves = [], exits = [], released = [];
  let visible = true;
  const p = new Police({
    witnesses: [witness], lineOfSight: () => visible,
    spawn(i, inCar) { return units[i] = {active:true,inCar,x:-48,y:0,z:0,fx:1,fz:0}; },
    move(o, mode, x, z) { moves.push({o,mode,x,z}); },
    exit(o) { exits.push(o); o.inCar = false; }, release(o) { released.push(o); }, shoot() {},
  });
  for (const kind of ['vandalism', 'injury']) {
    visible = true;
    assert.equal(p.crime(kind, 4, .85, 0, .75), true);
    assert.equal(p.state.level, 0);
    p.step(.8, target);
    const level = kind === 'vandalism' ? 1 : 2;
    assert.equal(p.state.level, level);
    assert.equal(p.state.phase, 'dispatch');
    assert.equal(units[0].inCar, true);
    for (const u of units.slice(0,level)) u.x = -6;
    p.step(.2, target);
    assert.equal(p.state.phase, 'chase');
    assert.equal(p.state.arrived, true);
    assert.equal(exits.length, level === 1 ? 1 : 3);
    visible = false;
    target.x = 15;
    p.step(.02, target);
    assert.equal(p.state.lastX, 4);
    p.step(4, target);
    assert.equal(p.state.phase, 'search');
    assert.equal(p.state.lastX, 4);
    p.step(2, target);
    assert.equal(moves.at(-1).mode, 'search');
    assert.notEqual(moves.at(-1).x, target.x);
    visible = true;
    p.step(.2, target);
    assert.equal(p.state.phase, 'chase');
    assert.equal(p.state.lastX, 15);
    visible = false;
    target.x = 4;
    p.step(30, target);
    assert.equal(p.state.level, 0);
    assert.ok(p.state.escapedUntil > p.state.time);
  }
  assert.equal(released.length, 3);
});

test('a delayed incident raises heat without overwriting a newer sighting', () => {
  const witness = person();
  const unit = {...person(), x:-10, inCar:false};
  const p = new Police({ witnesses:[witness], lineOfSight:() => true, spawn:()=>unit,
    move(){}, exit(){}, release(){}, shoot(){} });
  const target = { health:100, x:4, y:0, z:0, speed:5, inCar:false };
  assert.ok(p.crime('theft',4,0,0));
  p.step(1,target);
  unit.fx=-1;
  assert.ok(p.crime('assault',8,0,0,1.7));
  unit.fx=1;
  target.x=14;
  p.step(1,target);
  unit.fx=-1;
  p.step(.8,target);
  assert.equal(p.state.level,2);
  assert.equal(p.state.lastX,14);
});
