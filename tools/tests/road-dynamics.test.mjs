import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Car,axleSetup} from "../../src/world/cars.ts";
import {Physics,RAPIER,STEP} from "../../src/world/physics.ts";
await RAPIER.init();

test("shipped vehicle rigs accelerate and stop on a level street",()=>{
  const specs=JSON.parse(readFileSync(new URL("../../public/city/garage/specs.json",import.meta.url)));
  const speed={};
  for(const name of ["bus","polestar","fiat126"]){
    const physics=new Physics();
    physics.box(0,-.5,0,25,.5,200);
    const car=new Car(physics,{spec:specs[name]},name,0,.12,0,0);
    const advance=n=>{for(let i=0;i<n;i++){car.step(STEP);physics.world.step();}};
    car.driven=true;
    advance(90);
    car.gas=1;
    advance(180);
    speed[name]=car.v;
    assert.ok(car.v>2,name+" speed "+car.v);
    car.gas=0;
    car.stop=1;
    advance(240);
    assert.ok(Math.abs(car.v)<1,name+" still moving at "+car.v);
    assert.ok(Math.abs(car.body.rotation().w)>.9,name+" tipped over");
    physics.world.removeVehicleController(car.car);
    // Rapier retains a WASM borrow after vehicle queries. The isolated test process owns the world.
  }
  assert.ok(speed.polestar>speed.bus);
  assert.ok(speed.polestar>speed.fiat126);
});

test("every rig carries its centre between axles with bounded drive and brake shares",()=>{
  const specs=JSON.parse(readFileSync(new URL("../../public/city/garage/specs.json",import.meta.url)));
  for(const [name,{wheels}] of Object.entries(specs)){
    const a=axleSetup(name,wheels);
    assert.ok(a.centre>wheels.RL.at[2] && a.centre<wheels.FL.at[2],name);
    assert.ok(a.wheelbase>1 && a.drive>=0 && a.drive<=1 && a.brake>0 && a.brake<1,name);
  }
});
