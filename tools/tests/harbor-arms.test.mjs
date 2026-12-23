import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Scene} from "three/webgpu";
import {AirUnit} from "../../src/world/air-unit.ts";
import {Play,playControls} from "../../src/world/play.ts";
import {Arms,ARMS} from "../../src/world/arms.ts";
import {Economy} from "../../src/world/economy.ts";
import {Police} from "../../src/world/police.ts";
import {shopLayout} from "../../src/world/shop-layout.ts";

function setup(){
  const arms=new Arms(null,{}),economy=new Economy(),player={at:{x:0,y:0,z:0},on:()=>true,face:0,health:100};
  economy.building("test",{shop:"hardware",doors:[{kind:"shop",position:[0,0,1.2]}]},0,0,0,0,1,{door:0,service:[0,0,0]});
  const play=Object.assign(Object.create(Play.prototype),{economy,player,arms,sky:{hour:3},job:{purchase(){}},wheel:Object.keys(ARMS.weapons).map(()=>({})),refreshWheel:Play.prototype.refreshWheel});
  play.grant=play.grant.bind(play);
  play.ui={shop(){}};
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
  play.player.at.z=.40;play.interact();assert.equal(visits,0);
  play.player.at.z=0;
  play.player.car={};play.interact();assert.equal(visits,0);
  play.player.car=null;play.interact();assert.equal(visits,1);
});

test("counter sells armour, weapons and correct ammo with no charge for rejected orders",()=>{
  const play=setup(), inv=play.arms.state.inventory;
  play.interact();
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

test("a sale needs an open session and is cancelled by pursuit or leaving",()=>{
  const play=setup(), controls=playControls({play,player:play.player}), ammo=play.arms.state.inventory.pistol;
  const original=ammo.reserve;
  assert.equal(controls.shop("buy","ammo").money,120);
  play.interact();
  controls.closeShop();
  assert.equal(controls.shop("buy","ammo").money,120);
  play.interact();
  play.police={state:{level:1}};
  assert.match(controls.shop("buy","ammo").notice,/pursuit/);
  play.police.state.level=0;
  assert.equal(controls.shop("buy","ammo").money,120);
  assert.equal(ammo.reserve,original);
  play.interact();
  assert.equal(controls.shop("buy","ammo").money,102);
  assert.equal(ammo.reserve,original+24);
});

test("a grocery receipt and balance change only on a successful sale during open hours",async()=>{
  const {NightPickup}=await import("../../src/world/night-pickup.ts");
  const play=setup(), economy=play.economy;
  economy.building("grocery",{shop:"deli",doors:[{kind:"shop",position:[0,0,1.2]}]},5,0,0,0,1,{door:0,service:[0,0,0]});
  play.job=new NightPickup(economy.doors,{x:20,z:20});
  play.player.at.x=5;
  play.sky.hour=22.99;
  play.interact();
  play.sky.hour=23;
  assert.match(play.shop("buy","coffee").notice,/closed/);
  assert.equal(economy.state.cash,120);
  assert.equal(play.job.stage,"coffee");
  play.sky.hour=7;
  play.interact();
  assert.match(play.shop("buy","coffee").notice,/receipt saved/);
  assert.equal(economy.state.cash,117);
  assert.equal(play.job.receipt,"deli");
});

test("shop floor plans keep the customer between the display and glazing and the clerk behind checkout",()=>{
  const houses=JSON.parse(readFileSync(new URL("../../public/city/buildings/index.json",import.meta.url)));
  const radius=.32;
  for(const shop of ["hardware","deli"]){
    const house=houses.find(h=>h.shop===shop), room=shopLayout(house);
    const [px,,pz]=room.service;
    const [cx,cz,,depth]=room.counter;
    assert.ok(cz+depth/2+radius < pz);
    assert.ok(cz-depth/2-room.clerk[2] >= .25);
    const [dx,dz,dw,dd]=room.display;
    assert.ok(dx+dw/2<room.right && dz-dd/2>=-room.depth);
    const windowLane=-1;
    assert.ok(dz+dd/2+radius < windowLane);
    for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
      const economy=new Economy();
      economy.building("shop",house,10,.15,20,yaw,1,room);
      const [door]=economy.doors;
      const {x,y,z,fx,fz}=door.counter;
      assert.equal(economy.nearestCounter(x,y,z),door);
      assert.equal(economy.nearestCounter(door.x,door.y,door.z),undefined);
      assert.equal(economy.nearestCounter(door.clerk.x,door.clerk.y,door.clerk.z),undefined);
      assert.ok(Math.abs((door.clerk.x-x)*fz-(door.clerk.z-z)*fx)<1e-6);
      assert.equal(px,cx);
    }
  }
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
