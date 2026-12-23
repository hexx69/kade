import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three/webgpu";
import { createKeys } from "../../src/ui/keys.ts";
import { Physics, RAPIER, STEP } from "../../src/world/physics.ts";
import { Player } from "../../src/world/player.ts";
import { DrivingCinema, FreeFraming } from "../../src/world/player-cinema.ts";

await RAPIER.init();

function rig() {
  const physics = new Physics();
  physics.box(0,-.5,0,100,.5,200);
  const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(.9,.6,2),body);
  const car = {body, pos:new Vector3(), yaw:0, length:4.2, height:1.5, v:5};
  const camera = new PerspectiveCamera(62);
  const cinema = new DrivingCinema(physics);
  const chase = () => {
    camera.position.set(0,2,car.pos.z-6);
    camera.lookAt(0,1,car.pos.z+2);
  };
  chase();
  physics.step(STEP);
  return {physics, car, camera, cinema, chase};
}

test("moving car gets four cuts, a fixed roadside position and a clean chase return", () => {
  const {physics,car,camera,cinema,chase} = rig();
  const seen = new Set(), roadside = new Vector3(), chaseRotation = camera.quaternion.clone();
  cinema.toggle(car);
  for (let frame=0; frame<60*16; frame++) {
    cinema.restore(camera);
    assert.equal(camera.fov,62);
    car.pos.z += car.v / 60;
    car.body.setNextKinematicTranslation(car.pos);
    physics.step(STEP);
    chase();
    cinema.frame(camera,1/60);
    if (cinema.shot === "Roadside") {
      if (seen.has(cinema.shot)) assert.deepEqual(camera.position.toArray(),roadside.toArray());
      else roadside.copy(camera.position);
    }
    seen.add(cinema.shot);
  }
  assert.deepEqual([...seen],["Tracking","Roadside","Aerial","Orbit"]);
  cinema.toggle(car);
  cinema.frame(camera,.16);
  assert.ok(cinema.car);
  assert.notEqual(camera.fov,62);
  for (let i=0; i<10; i++) cinema.frame(camera,.1);
  assert.equal(cinema.car,null);
  assert.equal(camera.fov,62);
  assert.deepEqual(camera.position.toArray(),[0,2,car.pos.z-6]);
  assert.ok(camera.quaternion.angleTo(chaseRotation)<1e-6);
});

test("solid occlusion cancels the low angle, rejects a sealed view and retries after clearance", () => {
  const {physics,car,camera,cinema} = rig();
  physics.box(0,.6,-2,4,.6,.2);
  physics.step(STEP);
  cinema.toggle(car);
  cinema.frame(camera,.1);
  assert.equal(cinema.shot,"Roadside");
  const sealed = physics.box(0,2,0,2,2,2);
  physics.step(STEP);
  cinema.frame(camera,.1);
  assert.equal(cinema.shot,null);
  assert.equal(camera.fov,62);
  physics.world.removeCollider(sealed,false);
  physics.step(STEP);
  cinema.frame(camera,.36);
  assert.ok(cinema.shot);
});

test("free framing sweeps the lens against a wall and restores the exact view", () => {
  const {physics,car,camera} = rig();
  camera.position.set(2,2,0);
  camera.quaternion.identity();
  const framing = new FreeFraming();
  physics.box(2,2,-2,1,2,.2);
  physics.step(STEP);
  framing.start(camera,camera.position);
  for (let i=0; i<60; i++) framing.frame(camera,1/60,0,1,physics,car.body);
  assert.ok(camera.position.z > -1.5 && camera.position.z < -1.3);
  framing.aim(.3,.25);
  framing.frame(camera,1/60,0,0,physics,car.body);
  assert.notEqual(camera.quaternion.w,1);
  framing.stop(camera);
  assert.deepEqual(camera.position.toArray(),[2,2,0]);
  assert.equal(camera.quaternion.w,1);
  assert.equal(camera.fov,62);
  camera.position.z = -1.58;
  framing.start(camera,camera.position);
  framing.frame(camera,.1,0,-1,physics,car.body);
  assert.ok(camera.position.z > -1);
});

test("the real drive input routes the shared R edge and respects separate saved bindings", () => {
  const window = globalThis.window = new EventTarget();
  let stored = { accelerate: {key:"KeyI"} };
  globalThis.localStorage = {getItem:()=>JSON.stringify(stored),setItem:(_key,value)=>{stored=JSON.parse(value);}};
  const signal = new AbortController();
  try {
    let mode = "drive", recovered = 0, shots = 0;
    const orientation = {x:0,z:0};
    const keys = createKeys(signal.signal,()=>true,()=>mode);
    const player = Object.assign(Object.create(Player.prototype), {
      keys, car:{track:{b:{q:orientation}}}, upright:()=>recovered++, onDriveCinema:()=>shots++,
    });
    const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type),{code}));
    function input(code) {
      key("keydown",code);
      player.driveCameraInput();
      key("keyup",code);
    }
    assert.deepEqual(keys.conflicts("driveCinema","key","KeyR"),[]);
    input("KeyR");
    assert.deepEqual([shots,recovered],[1,0]);
    orientation.x = 1;
    input("KeyR");
    assert.deepEqual([shots,recovered],[1,1]);
    assert.deepEqual(keys.conflicts("driveCinema","key","KeyI"),["accelerate"]);
    keys.assign("rightCar","key","KeyY");
    keys.assign("driveCinema","key","KeyB");
    input("KeyB");
    input("KeyY");
    assert.deepEqual([shots,recovered],[1,2]);
    orientation.x = 0;
    input("KeyB");
    assert.deepEqual([shots,recovered],[2,2]);
    mode = "foot";
    key("keydown","KeyR");
    assert.equal(keys.pressed("driveCinema"),false);
    assert.equal(keys.pressed("reload"),true);
    key("keydown","KeyE");
    assert.equal(keys.pressed("horn"),false);
    assert.equal(keys.pressed("interact"),true);
    const old = new AbortController();
    stored = {lamps:{key:"KeyR"}, time:{key:"F7"}};
    const migrated = createKeys(old.signal,()=>true,()=>mode);
    assert.equal(migrated.label("driveCinema"),"Unbound");
    assert.equal(migrated.label("framing"),"Unbound");
    assert.equal(migrated.label("lamps"),"R");
    old.abort();
  } finally {
    signal.abort();
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});
