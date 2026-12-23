import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three/webgpu';
import {Physics,RAPIER} from '../../src/world/physics.ts';
import {Player} from '../../src/world/player.ts';
import {shutterBlocked} from '../../src/world/shutter.ts';
import {loadSettings,saveSettings,presets} from '../../src/ui/settings.ts';
await RAPIER.init();

test('walking clears a sensor in the entrance and stops at the solid fixture beyond it',()=>{
  const physics=new Physics(), world=physics.world;
  physics.box(0,-.5,0,3,.5,5);
  physics.box(0,.7,-1.5,1,.7,.1);
  world.createCollider(RAPIER.ColliderDesc.capsule(.55,.28).setTranslation(0,.85,.25).setSensor(true));
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,1.08,1.2));
  const shape=world.createCollider(RAPIER.ColliderDesc.capsule(.6,.3),body);
  const walk=world.createCharacterController(.02);
  walk.enableSnapToGround(.3);
  const player=Object.assign(Object.create(Player.prototype),{
    physics,body,shape,walk,at:new Vector3(0,.18,1.2),vel:new Vector3(),yaw:0,face:0,
    clock:0,fall:0,sink:0,health:100,hurtAt:-99,blow:0,opt:{sense:1,invert:1},
    keys:{axis:()=>({x:0,y:1,lookX:0,lookY:0}),pressed:()=>false},on:()=>false,
  });
  physics.before.push(dt=>player.step(dt));
  for(let i=0;i<150;i++)physics.step(1/60);
  assert.ok(player.at.z > -1.13 && player.at.z < -1.02, "expected the player to reach the fixture, got " + player.at.toArray());
  walk.free();
  world.free();
});

test('jump input vaults a low wall but respects overhead cover and unsafe drops',()=>{
  for(const variant of ['clear','roof','drop','tall']){
    const physics=new Physics(), world=physics.world;
    const box=(y,z,h,d)=>world.createCollider(RAPIER.ColliderDesc.cuboid(3,h,d).setTranslation(0,y,z));
    if(variant!=='drop') box(-.5,0,.5,5);
    box(.45,.75,variant==='tall'?4:.45,.1);
    if(variant==='roof') box(2.5,1.3,.12,.25);
    world.step();
    const p=Object.assign(Object.create(Player.prototype),{physics,face:0,sink:0,at:{x:0,y:0,z:0,clone(){return {...this}}},on:()=>false,act(name){this.clip=name},play(){}});
    p.leap();
    assert.equal(p.clip,variant==='clear'?'vault_low':'jump',variant);
    world.free();
  }
});
test('garage shutter checks the doorway against a person and a long vehicle',()=>{
  const door={x:0,y:0,z:0}, far={x:7,y:0,z:7};
  const bus={pos:{x:0,y:0,z:4},length:10,width:2,yaw:0};
  assert.equal(shutterBlocked(door,door,[]),true);
  assert.equal(shutterBlocked(door,far,[bus]),true);
  bus.yaw=Math.PI/2;
  assert.equal(shutterBlocked(door,far,[bus]),false);
});
test('explicit picture choices survive a reload with scaling disabled',()=>{
  const storage=new Map();
  globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  try {
    for(const quality of ['High','Ultra','Medium']){
      saveSettings({...loadSettings(),...presets[quality],quality});
      const saved=loadSettings();
      assert.equal(saved.quality,quality);
      assert.equal(saved.autoSharpness,false);
      assert.equal(saved.renderScale,presets[quality].renderScale);
    }
  } finally { delete globalThis.localStorage; }
});
