import {test} from 'node:test';
import assert from 'node:assert/strict';
import {followingSpeed} from '../../src/world/spacing.ts';
import {Traffic} from '../../src/world/traffic.ts';
import {People} from '../../src/world/people.ts';

const vehicle = (x,z,length=4,width=2) => ({pos:{x,z},fwd:{x:0,z:1},length,width,v:0});
test('brake for a long bus, a crossing vehicle and a stopped suspect, leave the adjacent lane moving',()=>{
  const me=vehicle(0,0), bus=vehicle(0,12,11,2.9);
  const speed=()=>followingSpeed(me,[me,bus],0,0,0,1,12,12,2.6);
  assert.ok(speed()<2);
  bus.pos.z=10;
  assert.equal(speed(),0);
  bus.pos.x=3.44;
  assert.equal(speed(),12);
  bus.fwd.x=1; bus.fwd.z=0;
  assert.ok(speed()<5);
  bus.off=true;
  assert.equal(speed(),12);
});
test('a bus waits until its entire length fits beyond the junction',()=>{
  const car=vehicle(0,10), bus=vehicle(0,-22,11,2.9);
  const traffic=new Traffic({cars:[bus,car]}, {before:[]});
  const path=Array.from({length:12},(_,i)=>[0,i-9]);
  assert.equal(traffic.full(path,0,bus),true);
  car.pos.x=3.44;
  assert.equal(traffic.full(path,0,bus),false);
});
test('a takeover replaces the seated driver, exiting vacates the seat',()=>{
  const car={driven:true,pos:{x:0,z:0},width:2,height:1.5,matrix:{elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}};
  const driver={}, player={}, people=new People(null,'',null);
  people.riders=[{p:driver,car},{p:player,car:null}];
  people.motorist={car:null};
  const visible=()=>{people.seatRiders(car.pos);return [!driver.off,!player.off]};
  assert.deepEqual(visible(),[true,false]);
  people.motorist.car=car;
  assert.deepEqual(visible(),[false,true]);
  car.driven=false; people.motorist.car=null;
  assert.deepEqual(visible(),[false,false]);
});
test('traffic measures walking and running velocity, ignoring teleports and hidden actors',()=>{
  const traffic=new Traffic({cars:[]},{before:[]});
  const w={p:{x:0,z:10}};
  traffic.crowd={list:[w]};
  const sample=x=>{w.p.x=x;traffic.step(.1);return w.roadVX;};
  assert.equal(sample(1),0);
  assert.equal(sample(1.5),5);
  assert.equal(sample(50),0);
  w.p.hidden=true;
  assert.equal(sample(50.5),0);
  w.p.hidden=false;
  assert.equal(sample(51),0);
  assert.equal(sample(50.5),-5);
});

test("a directional closure changes the live turn choice and never enters a closed exit", () => {
  const traffic = new Traffic({cars: []}, {before: []});
  const lane = traffic.lane([0, 1], [1, 0]);
  const roads = traffic.roads;
  const from = roads.index(1, 1);
  const straight = roads.index(2, 1), right = roads.index(1, 2);
  const left = roads.index(1, 0), back = roads.index(0, 1);
  try {
    roads.closeDirection(from, straight, true);
    assert.deepEqual(traffic.next(lane).d, [0, 1]);
    assert.equal(roads.links(straight, from), true);
    roads.closeDirection(from, right, true);
    assert.deepEqual(traffic.next(lane).d, [0, -1]);
    roads.closeDirection(from, left, true);
    roads.closeDirection(from, back, true);
    assert.equal(traffic.next(lane), null);
  } finally {
    for (const to of [straight, right, left, back]) roads.closeDirection(from, to, false);
  }
});
