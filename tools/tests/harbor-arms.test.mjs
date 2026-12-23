import {test} from "node:test";
import assert from "node:assert/strict";
import {Scene} from "three/webgpu";
import {AirUnit} from "../../src/world/air-unit.ts";
import {Play,playControls} from "../../src/world/play.ts";
import {Arms,ARMS} from "../../src/world/arms.ts";
import {Economy} from "../../src/world/economy.ts";
import {Police} from "../../src/world/police.ts";

function setup(){
  const arms=new Arms(null,{}),economy=new Economy(),player={at:{x:0,y:0,z:0},on:()=>true,face:0,health:100};
  economy.building("test",{shop:"hardware",doors:[{kind:"shop",position:[0,0,1.2]}]},0,0,0,0,1,{door:0,service:[0,0,0]});
  const play=Object.assign(Object.create(Play.prototype),{economy,player,arms,sky:{hour:3},job:{purchase(){}},wheel:Object.keys(ARMS.weapons).map(()=>({})),refreshWheel:Play.prototype.refreshWheel});
  play.grant=play.grant.bind(play);
  arms.give("pistol",12);arms.give("rifle",20);play.refreshWheel();
  return play;
}

test("weapon slot input selects owned equipment and routes missing items to Harbor Arms",()=>{
  const play=setup(),controls=playControls({mode:"story",play,player:play.player});
  controls.weapons.equip(3);assert.equal(play.arms.state.selected,"pistol");
  controls.weapons.equip(6);assert.equal(play.arms.state.selected,"rifle");
  controls.weapons.equip(5);assert.equal(play.storeTarget.shop,"hardware");
  assert.equal(play.arms.state.selected,"rifle");
});

test("the doorway and pavement are outside sale reach and only interaction opens the counter",()=>{
  const play=setup();let visits=0;
  play.ui={shop:()=>visits++};
  play.player.at.z=1.2;play.interact();assert.equal(visits,0);
  play.player.at.z=.65;assert.equal(visits,0);
  play.player.car={};play.interact();assert.equal(visits,0);
  play.player.car=null;play.interact();assert.equal(visits,1);
});

test("counter sells armour, weapons and correct ammo with no charge for rejected orders",()=>{
  const play=setup(), inv=play.arms.state.inventory;
  assert.equal(play.shop().kind,"Gun shop");
  assert.equal(play.shop("buy","shells").money,120);
  assert.equal(play.shop("buy","shotgun").money,45);
  assert.equal(play.arms.state.selected,"shotgun");
  assert.equal(play.shop("buy","shells").money,30);
  assert.equal(inv.shotgun.reserve,18);
  play.economy.state.cash=100;
  play.shop("buy","armour");assert.equal(play.player.armour,100);
  assert.equal(play.shop("buy","armour").money,55);
  play.shop("buy","rifleAmmo");assert.equal(inv.rifle.reserve,40);
  assert.equal(inv.pistol.reserve,0);
  play.player.at.x=30;
  assert.equal(play.shop("buy","ammo").money,31);
});

test("level two warns before pistol fire and cover interrupts the aim",()=>{
  let visible=true;const shots=[];
  const p=new Police({lineOfSight:()=>visible,spawn:i=>({inCar:false,active:true,x:i ? 32 : 6,y:0,z:0,fx:-1,fz:0}),move(){},exit(){},shoot:(...a)=>shots.push(a.at(-1))});
  const target={x:0,y:0,z:0,health:100,speed:0,inCar:false};
  Object.assign(p.state,{level:2,phase:"chase",heat:3});
  p.step(1,target);assert.equal(shots.length,0);
  visible=false;p.step(.3,target);visible=true;p.step(.4,target);assert.equal(shots.length,0);
  p.step(1,target);assert.deepEqual(shots,["pistol"]);
});

test("air support deploys at four, spots, loses cover and stands down",()=>{
  const air=new AirUnit(new Scene());
  air.step(1,3,0,0);assert.equal(air.active,false);
  air.step(1,4,0,0);assert.equal(air.root.visible,true);
  let sight=true;
  const p=new Police({aerialSight:()=>sight,spawn:()=>null});
  Object.assign(p.state,{level:4,phase:"search",heat:10});
  const target={health:100,x:10,y:0,z:5};
  p.step(.2,target);assert.equal(p.state.phase,"chase");assert.equal(p.state.lastX,10);
  sight=false;target.x=25;p.step(6,target);assert.equal(p.state.phase,"search");assert.equal(p.state.lastX,10);
  air.step(1,0,0,0);assert.equal(air.root.visible,false);
});
