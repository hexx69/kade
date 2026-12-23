import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {cutDoors} from "../../src/world/doors.ts";
import {station,plan} from "../../src/world/city.ts";
import {Play,playControls} from "../../src/world/play.ts";
import {DamageInstances} from "../../src/world/damage.ts";
import {Physics,RAPIER} from "../../src/world/physics.ts";

test("wheel slows Story only and suppresses combat until release in both modes",()=>{
  for(const mode of ["story","online"]) {
    const game={mode,play:{}}, controls=playControls(game).weapons;
    controls.timeScale(.12);
    assert.equal(game.play.scale,mode === "story" ? .12 : 1);
    assert.equal(game.play.selecting,true);
    controls.timeScale(1);
    assert.equal(game.play.scale,1);
    assert.equal(game.play.selecting,false);
  }
});

test("reusing a car instance clears the old door angle",()=>{
  const bank=new DamageInstances(1), heading={x:0,z:1};
  bank.write(0,undefined,heading,-.5);
  assert.equal(bank.texels.at(-2),-.5);
  bank.write(0,undefined,heading);
  assert.equal(bank.texels.at(-2),0);
});

test("shipped car shells have independent front panels on both sides",async()=>{
  const dir=new URL("../../public/city/melt/garage/",import.meta.url);
  const specs=JSON.parse(readFileSync(new URL("../../public/city/garage/specs.json",import.meta.url)));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const files=readdirSync(dir).filter(f=>f.endsWith(".glb"));
  assert.ok(files.length>=16);
  for(const file of files) {
    const data=readFileSync(new URL(file,dir)), name=file.slice(0,-4);
    const gltf=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),"");
    const sides=new Set();
    gltf.scene.getObjectByName("body").traverse(mesh=>{
      if(!mesh.isMesh)return;
      const geo=cutDoors(mesh.geometry,name,specs[name].box);
      const tags=geo.attributes.doorSide.array, ids=geo.index.array;
      for(let i=0;i<ids.length;i+=3) {
        const s=tags[ids[i]];
        assert.ok(s===tags[ids[i+1]] && s===tags[ids[i+2]],file);
        sides.add(s);
      }
      assert.ok(geo.attributes.position.array.every(Number.isFinite), file);
    });
    assert.deepEqual(sides,new Set([-1,0,1]),file);
  }
});

test("driving permits weapon preselection during Story slowdown",()=>{
  let selected;
  const game={mode:"story", player:{car:{}}, play:{equip(key){selected=key;}}};
  const controls=playControls(game).weapons;
  controls.timeScale(.12);
  assert.equal(game.play.scale,.12);
  controls.equip(3);
  controls.timeScale(1);
  assert.equal(selected,"pistol");
  assert.equal(game.play.scale,1);
});

test("closing the arrest screen and continuing both release at Harbor Police",()=>{
  const play=Object.create(Play.prototype);
  play.police={state:{result:"busted"},clear(){},resume(){this.state.result=null}};
  play.player={pinned:true,restart(){this.at=[0,0,0]},view(at){this.at=at},save(){return {at:this.at}}};
  const pending=play.checkpoint();
  assert.deepEqual(pending,{at:[station.x,plan.kerb+.08,station.z+3.4],yaw:0,health:100,car:null});
  play.restart("station");
  assert.equal(play.player.pinned,false);
  assert.deepEqual(play.checkpoint().at,pending.at);
});

test("rockets travel over time and cover shields the player from blast damage",async()=>{
  const {Vector3}=await import("three/webgpu");
  await RAPIER.init();
  const physics=new Physics();
  const play=Object.create(Play.prototype);
  const hits=[];
  const ignited=[];
  const carBody=physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,.8,1.75));
  const car={body:carBody};
  Object.assign(play,{player:{at:new Vector3(0,0,3),hurt:(...hit)=>hits.push(hit)},
    fx:{car(){},arms(){}},gunner:{unit:5,walker:{}},flight:new Vector3(0,0,1),
    rocket:{visible:true,position:new Vector3(0,.8,0)},remaining:10,
    ray:new RAPIER.Ray(new Vector3(),new Vector3(0,0,1)),physics,sight:()=>false,
    damage:{carForBody:handle=>handle===carBody.handle?car:undefined,ignite:(...args)=>ignited.push(args)}});
  const wall=physics.box(0,.8,1.65,.5,.7,.1);
  physics.world.step();
  play.advanceRocket(.05);
  assert.equal(play.rocket.visible,true);
  assert.ok(play.rocket.position.z>1);
  play.advanceRocket(.05);
  assert.equal(play.rocket.visible,false);
  assert.equal(hits.length,0);
  assert.equal(ignited.length,0);
  physics.world.removeCollider(wall,true);
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(.4,.4,.1),carBody);
  physics.world.step();
  play.rocket.visible=true;play.sight=()=>true;
  play.advanceRocket(.05);
  assert.equal(hits.length,1);
  assert.equal(hits[0][3],"Officer 5 · Rocket blast");
  assert.deepEqual(ignited,[[car,false]]);
  physics.world.free();
});
