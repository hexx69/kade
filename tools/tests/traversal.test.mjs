import test from 'node:test';
import assert from 'node:assert/strict';
import {Physics,RAPIER} from '../../src/world/physics.ts';
import {Player} from '../../src/world/player.ts';
import {shutterBlocked} from '../../src/world/shutter.ts';
import {loadSettings,saveSettings,presets} from '../../src/ui/settings.ts';
await RAPIER.init();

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
