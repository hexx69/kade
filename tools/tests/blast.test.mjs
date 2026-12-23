import {test} from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import {Damage, DAMAGE} from "../../src/world/damage.ts";
import {Play} from "../../src/world/play.ts";
import {Crowd, People} from "../../src/world/people.ts";
import {Player} from "../../src/world/player.ts";

await RAPIER.init();
function scene() {
  const world = new RAPIER.World({x:0,y:0,z:0});
  const physics = {world, before:[], ray:()=>.35};
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(1,1,2),body);
  const car = {body, width:2,height:1.6,length:4,pos:body.translation()};
  const crowd = new Crowd(null,physics,null,null,null);
  const player = Object.assign(Object.create(Player.prototype), {
    at:{x:5,y:0,z:0}, health:100, vel:{x:0,z:0}, act(){}
  });
  const game = Object.assign(Object.create(Play.prototype), {
    physics,crowd,player,officers:[],driverPool:[],ray:new RAPIER.Ray({x:0,y:0,z:0},{x:1,y:0,z:0})
  });
  game.clearBlast = c => !game.blastTarget || c.parent() !== game.blastTarget;
  const damage = new Damage({blast:game.vehicleBlast.bind(game)});
  car.damage = damage.add("test",car);
  for(let i=0;i<2;i++) damage.hit(car,0,0,1,0,0,-1,60000);
  const ignite = () => {world.step(); damage.step(DAMAGE.fireSeconds);};
  const walker = (x,z) => ({...crowd.base({x,y:0,z,t:0,play(){}}),fixed:true});
  return {game,world,player,crowd,car,damage,walker,ignite};
}

test("one detonation injures nearby actors and never replays on restore",()=>{
  const {game,world,player,crowd,damage,walker,ignite} = scene();
  const near = walker(-2,0), far = walker(11,0), driver = walker(0,3);
  crowd.list.push(near,far);
  game.driverPool.push(driver);
  const cop = {active:true,x:0,y:0,z:-6,walker:{},hp:100};
  game.officers.push(cop);
  damage.step(.1);
  assert.equal(player.health,100);
  ignite();
  assert.equal(near.down,Infinity);
  assert.equal(driver.down,Infinity);
  assert.equal(far.down,0);
  assert.ok(far.scared>0);
  assert.ok(cop.hp<100 && cop.stagger>0);
  assert.ok(player.health>0 && player.health<cop.hp && player.vel.x>0);
  const hp = player.health;
  damage.step(10);
  damage.restore(damage.save());
  damage.step(10);
  assert.equal(player.health,hp);
  world.free();
});

test("solid cover shields the player and sensors do not",()=>{
  for(const sensor of [true,false]) {
    const {world,player,ignite} = scene();
    world.createCollider(RAPIER.ColliderDesc.cuboid(.15,2,2).setTranslation(2,1,0).setSensor(sensor));
    player.at.x=3;
    ignite();
    assert.equal(player.health,sensor?0:100);
    if(sensor) assert.equal(player.fatalHit.cause,"Vehicle explosion");
    world.free();
  }
});

test("source cabin is lethal even with armour, leaving the blast radius is safe",()=>{
  for(const inside of [true,false]) {
    const {world,player,car,ignite} = scene();
    player.car=inside?car:null;
    player.at.x=inside?0:10;
    player.armour=100;
    ignite();
    assert.equal(player.health,inside?0:100);
    assert.equal(player.armour,inside?0:100);
    world.free();
  }
});

test("bus passengers stay aboard after driver flight and slump in the wreck",()=>{
  const p={}, car={name:"bus",length:11,pos:{x:0,z:0},damage:{driver:"flee"},matrix:{elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}};
  const people=Object.assign(Object.create(People.prototype),{riders:[{p,car,side:1,row:2}],motorist:{}});
  people.seatRiders(car.pos);
  assert.equal(p.off,false);
  car.damage.exploded=true;
  people.seatRiders(car.pos);
  assert.ok(p.tilt<0 && p.rate===0);
});
