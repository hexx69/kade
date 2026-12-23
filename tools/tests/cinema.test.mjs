import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three/webgpu";
import { Cinema } from "../../src/world/cinema.ts";

function rig(limit = Infinity) {
  const player = {at:new Vector3(2,1,4),yaw:0,face:Math.PI,physics:{
    ray(_x,_y,_z,_dx,_dy,_dz,far){return Math.min(far,limit);}
  }};
  const camera = new PerspectiveCamera();
  camera.position.set(2,2,7);
  return {camera,player,cinema:new Cinema()};
}

test("arrival opens overhead and returns exactly to the moving follow camera", () => {
  const {camera,player,cinema} = rig();
  cinema.start("arrival",player);
  cinema.frame(camera,player,.016);
  assert.ok(camera.position.y > 20);
  for(let i=0;i<245;i++){
    cinema.restore(camera);
    player.at.x = camera.position.x = i / 60;
    cinema.frame(camera,player,1/60);
  }
  assert.equal(cinema.shot,null);
  assert.deepEqual(camera.position.toArray(),[244/60,2,7]);
  assert.equal(camera.quaternion.w,1);
});

test("arrest and death end at distinct heights and Continue restores the camera", () => {
  for(const shot of ["down","arrested"]){
    const {camera,player,cinema}=rig();
    cinema.start(shot,player);
    cinema.frame(camera,player,5);
    assert.equal(camera.position.y>6,shot==="down");
    cinema.stop(camera);
    assert.deepEqual(camera.position.toArray(),[2,2,7]);
  }
});

test("an obstruction limits the establishing shot and the completion orbit releases control", () => {
  const {camera,player,cinema}=rig(1.5);
  cinema.start("arrival",player);
  cinema.frame(camera,player,.1);
  assert.ok(camera.position.distanceTo(player.at.clone().add(new Vector3(0,1.18,0)))<1.3);
  cinema.stop(camera);
  cinema.start("complete",player);
  cinema.frame(camera,player,1.4);
  assert.ok(camera.position.x>2);
  cinema.frame(camera,player,2);
  assert.equal(cinema.shot,null);
  assert.deepEqual(camera.position.toArray(),[2,2,7]);
});

test("the player notices visible pedestrians or traffic and gives aim priority", async () => {
  const {Player} = await import("../../src/world/player.ts");
  const pedestrian = {x:1, y:0, z:2};
  const car = {pos:{x:2,y:0,z:4}, v:5};
  const player = Object.assign(Object.create(Player.prototype), {
    clock:0, face:0, noticeAt:0, crowd:{list:[{p:pedestrian}]}, garage:{cars:[car]},
    physics:{ray:()=>0}
  });
  const frame = {x:0,y:0,z:0,look:{}};
  player.notice(frame,1.5);
  assert.equal(player.glance,null);
  player.clock = 1;
  player.physics.ray = () => 9;
  player.notice(frame,1.5);
  assert.equal(player.glance,pedestrian);
  frame.armed = true;
  player.notice(frame,1.5);
  assert.equal(player.glance,null);
  frame.armed = false;
  pedestrian.hidden = true;
  player.clock = 6;
  player.notice(frame,1.5);
  assert.equal(player.glance,car.pos);
  player.clock = 8;
  player.notice(frame,1.5);
  assert.equal(player.glance,null);
});

test("the short hurt response fades while severe injuries persist until healing", async () => {
  const {Player} = await import("../../src/world/player.ts");
  const p = Object.assign(Object.create(Player.prototype), {clock:1, hurtAt:1, health:93});
  assert.ok(p.injury()>0);
  p.clock = 6;
  assert.equal(p.injury(),0);
  p.health = 19;
  assert.equal(p.injury(),1);
});
