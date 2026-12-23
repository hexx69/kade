import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial } from "three/webgpu";
import { StreetBreaks, BREAK } from "../../src/world/break.ts";
import { Damage, DamageInstances } from "../../src/world/damage.ts";
import { Arms, weaponModels } from "../../src/world/arms.ts";
import { Police, POLICE } from "../../src/world/police.ts";
import { Economy } from "../../src/world/economy.ts";
import { shopLayout } from "../../src/world/shop-layout.ts";
import { InteractionFx } from "../../src/world/interaction-fx.ts";
import { Scene } from "three/webgpu";

await RAPIER.init();
const world = (y = 0) => new RAPIER.World({ x: 0, y, z: 0 });
const eyeAway = () => false;
const player = { x: 0, y: 0, z: 0, speed: 0, inCar: false, health: 100 };
const step = 1 / 60;
function register(w, street, id, kind, z, diameter, meshes) {
  const c = w.createCollider(RAPIER.ColliderDesc.cuboid(.12, .6, .12).setTranslation(0, .6, z));
  street.register({ id, kind, x: 0, y: 0, z, yaw: 0, hx: .12, hy: .6, hz: .12, colliders: [c], diameter, meshes });
  return c;
}

test("street breakage preserves forward momentum and restores the hidden instance when out of view", () => {
  const w = world(), effects = [], street = new StreetBreaks(w, (...args) => effects.push(args));
  const im = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1), matrix = new Matrix4();
  im.setMatrixAt(0, matrix.makeTranslation(0, 0, 2.5));
  const collider = register(w, street, "lamp-1", "lamp", 2.5, undefined, [[im, 0]]);
  const car = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setLinvel(0, 0, 18));
  w.createCollider(RAPIER.ColliderDesc.cuboid(.85, .6, 2.1).setMass(1450), car);
  w.step();
  street.vehicle(car, 2.25, .85, 0, 1, step);
  assert.equal(collider.isEnabled(), false);
  const speed = car.linvel().z;
  assert.ok(speed > 15 && speed < 18, speed);
  assert.equal(effects[0][0], "spark");
  im.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[0], 0);
  street.step(step, 0, 0, eyeAway);
  im.getMatrixAt(0, matrix);
  assert.ok(matrix.elements[0] > .5);
  const saved = JSON.parse(JSON.stringify(street.save()));
  street.restore(saved);
  street.step(BREAK.restoreSeconds + .5, 100, 100, () => true);
  assert.equal(collider.isEnabled(), false);
  street.step(.6, 100, 100, eyeAway);
  assert.equal(collider.isEnabled(), true);
  im.getMatrixAt(0, matrix);
  assert.equal(matrix.elements[14], 2.5);
  w.free();
});

test("the street pool caps physical bodies and a thick trunk retains its fixed collider", () => {
  const w = world(), street = new StreetBreaks(w);
  const trunk = register(w, street, "trunk", "tree", 0, .55);
  assert.equal(street.strike(trunk.handle, 1e7, 0, 1), false);
  assert.ok(trunk.isEnabled());
  const bodies = w.bodies.len();
  for (let i = 0; i < BREAK.slots + 12; i++) {
    const c = register(w, street, "can" + i, "bin", i + 1);
    assert.ok(street.strike(c.handle, 4000, 0, 1));
  }
  assert.equal(bodies, w.bodies.len());
  assert.equal(street.save().broken.length, BREAK.slots + 12);
  w.free();
});

test("damage compacts independent dents and progresses to a single explosion", () => {
  const w = world(), reactions = [], effects = [];
  const damage = new Damage({ driver: (_, state) => reactions.push(state), effect: kind => effects.push(kind) });
  const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setLinvel(0, 0, 8));
  const car = { body, width: 2, height: 1.5, length: 4 };
  const s = damage.add("car", car), inst = new DamageInstances(2);
  damage.hit(car, .8, .95, 1.8, -1, 0, 0, 50000);
  assert.ok(s.dents[4] < 0 && s.pull < 0 && s.power < .5);
  assert.equal(s.lamps, 2);
  assert.equal(s.windows, 2);
  assert.equal(s.bumper, 1);
  inst.write(0, s, { x: 0, z: 1 });
  inst.write(1, undefined, { x: 0, z: 1 });
  assert.equal(inst.texels[2], 2);
  assert.equal(inst.texels[32], 0);
  damage.step(step);
  assert.deepEqual(reactions, ["stop"]);
  body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  damage.hit(car, .6, .5, 2, 0, 0, -1, 50000);
  damage.step(step);
  assert.deepEqual(reactions, ["stop", "flee"]);
  damage.restore(JSON.parse(JSON.stringify(damage.save())));
  for (let i = 0; i < 800; i++) damage.step(step);
  assert.equal(s.power, 0);
  assert.equal(effects.filter(kind => kind === "explosion").length, 1);
  w.free();
});

test("arms ray detects crowd sensors, excludes the shooter and restores magazines", () => {
  const w = world(), hits = [], effects = [];
  const owner = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  w.createCollider(RAPIER.ColliderDesc.ball(.3), owner);
  const person = w.createCollider(RAPIER.ColliderDesc.ball(.45).setTranslation(0, 0, 4).setSensor(true));
  w.step();
  const arms = new Arms(w, { hit: c => { hits.push(c.handle); return "person"; }, effect: name => effects.push(name) });
  arms.give("pistol", 20);
  arms.equip("pistol");
  const input = { enabled: true, aim: true, fire: true, reload: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, owner };
  arms.step(step, input);
  assert.deepEqual(hits, [person.handle]);
  assert.deepEqual(effects, ["muzzle", "case", "tracer", "impact"]);
  assert.equal(arms.state.inventory.pistol.magazine, 11);
  arms.step(.25, { ...input, fire: false, reload: true });
  arms.step(1.21, { ...input, fire: false });
  arms.restore(JSON.parse(JSON.stringify(arms.save())));
  assert.equal(arms.state.inventory.pistol.magazine, 12);
  assert.equal(arms.state.inventory.pistol.reserve, 7);
  arms.give("bottle", 2);
  arms.equip("bottle");
  arms.step(step, input);
  assert.equal(arms.state.inventory.bottle.reserve, 1);
  for (let i = 0; i < 30; i++) arms.step(step, { ...input, fire: false });
  assert.ok(effects.includes("shatter"));
  w.free();
});

test("procedural props all stay below the triangle budget", () => {
  for (const group of Object.values(weaponModels())) {
    let triangles = 0;
    group.traverse(mesh => {
      const g = mesh.geometry;
      if (g) triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    });
    assert.ok(triangles > 0 && triangles < 6000);
  }
});

test("police require witnesses, shrink the search, arrest and charge once", () => {
  const w = { x: 1, y: 0, z: 0, fx: -1, fz: 0, active: true };
  const costs = [], respawns = [];
  let sight = false, approach = false;
  const p = new Police({
    witnesses: [w], lineOfSight: () => sight,
    spawn: () => ({ ...w, x: approach ? 1 : 20, inCar: false }), release() {}, move() {}, exit() {}, shoot() {},
    charge: cost => costs.push(cost), respawn: (...at) => respawns.push(at),
  });
  assert.equal(p.crime("vandalism", 0, 1, 0), false);
  sight = true;
  assert.equal(p.crime("vandalism", 0, 1, 0), true);
  assert.equal(p.state.level, 1);
  sight = false;
  for (let i = 0; i < 330; i++) p.step(step, player);
  const firstRadius = p.state.radius;
  assert.equal(p.state.phase, "search");
  p.step(2, player);
  assert.ok(p.state.radius < firstRadius);
  p.step(40, player);
  assert.equal(p.state.level, 0);
  sight = approach = true;
  assert.ok(p.crime("vandalism", 0, 1, 0));
  for (let i = 0; i < 130; i++) p.step(step, player);
  assert.deepEqual(costs, [POLICE.fine]);
  assert.deepEqual(respawns, [["station", "busted"]]);
  p.resume();
  p.step(step, { ...player, health: 0 });
  assert.deepEqual(respawns[1], ["hospital", "wasted"]);
});

test("economy imports actual storefront metadata, handles late hours and rolls back a declined sale", () => {
  const economy = new Economy();
  const metadata = JSON.parse(readFileSync(new URL("../../public/city/buildings/index.json", import.meta.url)));
  const bar = metadata.find(row => row.shop === "bar");
  economy.building("block4", bar, 5, .2, 12, Math.PI / 2, 1, shopLayout(bar));
  const at = economy.doors[0], {x,y,z}=at.counter, point = [x,y,z];
  assert.equal(economy.purchase("drink", 1, at.x, at.y, at.z, () => true), "out of reach");
  assert.equal(economy.purchase("drink", 12, ...point, () => true), "closed");
  assert.equal(economy.purchase("drink", 1, ...point, () => false), "declined");
  assert.equal(economy.state.cash, 120);
  assert.equal(economy.purchase("drink", 1, ...point, () => true), "purchased");
  economy.drop(37, ...point);
  economy.restore(JSON.parse(JSON.stringify(economy.save())));
  economy.step(step, ...point);
  assert.equal(economy.state.cash, 150);
  economy.drop(1, ...point);
  economy.step(91, ...point);
  assert.equal(economy.state.cash, 150);
});

test("FX can retire and reuse a saturated particle pool", () => {
  const scene = new Scene(), fx = new InteractionFx(scene);
  for (let i = 0; i < 26; i++) fx.street("glass", 0, 0, 0, 1, 0, false);
  fx.step(step, 0, 0, 0);
  assert.equal(scene.children[0].count, 256);
  fx.step(3, 0, 0, 0);
  assert.equal(scene.children[0].count, 0);
  fx.street("spark", 0, 0, 0, 1, 0, false);
  fx.step(step, 0, 0, 0);
  assert.equal(scene.children[0].count, 13);
});

test("witnessed offenses escalate to police fire and recruiting a roadblock car", () => {
  const witness = { x: 1, y: 0, z: 0, fx: -1, fz: 0, active: true };
  const moves = [], shots = [];
  const p = new Police({
    witnesses: [witness], lineOfSight: () => true,
    spawn: (slot, inCar) => ({ ...witness, x: 11 + slot, inCar: slot === 2 }),
    move: (_o, mode) => moves.push(mode), shoot: (_o, _x, _y, _z, damage) => shots.push(damage),
    exit() {}, release() {}, charge() {}, respawn() {},
  });
  assert.ok(p.crime("officerHit", 0, 1, 0));
  p.step(1, player);
  assert.equal(p.state.level, 3);
  assert.ok(moves.includes("block"));
  assert.ok(p.crime("officerHit", 0, 1, 0));
  p.step(1, player);
  assert.equal(p.state.level, 4);
  assert.ok(shots.every(damage => damage === POLICE.shotDamage) && shots.length);
});

test("a downed witness cannot begin or complete a delayed call", () => {
  const witness = {active:true, x:1,y:0,z:0,fx:-1,fz:0};
  let down=true;
  const police = new Police({witnesses:[witness],canReport:()=>!down,lineOfSight:()=>true,spawn:()=>null});
  const player = {x:0,y:0,z:0,speed:0,inCar:false,health:100};
  assert.equal(police.crime("assault",0,0,0,1),false);
  down=false;
  assert.equal(police.crime("assault",0,0,0,1),true);
  down=true;
  police.step(1.1,player);
  assert.equal(police.state.level,0);
  down=false;
  assert.equal(police.crime("assault",0,0,0,1),true);
  police.step(1.1,player);
  assert.equal(police.state.level,1);
});

test("an officer must win the grab, bring the player down and finish cuffing",()=>{
  const officer={x:1,y:0,z:0,fx:-1,fz:0,active:true,officer:true,inCar:false,stagger:0};
  const suspect={...player,resisting:true};
  const ends=[], holds=[];
  let cuffed=false;
  const p=new Police({witnesses:[officer],lineOfSight:()=>true,spawn:()=>officer,release(){},move(){},exit(){},shoot(){},
    restraint:(o,t)=>{holds.push(t);return cuffed},charge(){},respawn:place=>ends.push(place)});
  p.crime("assault",0,0,0);
  for(let i=0;i<180;i++)p.step(step,suspect);
  assert.equal(p.state.arrest,0);
  suspect.resisting=false;
  p.step(.42,suspect);
  officer.stagger=.3;
  p.step(step,suspect);
  assert.equal(holds.at(-1),0);
  officer.stagger=0;
  for(let i=0;i<155;i++)p.step(step,suspect);
  assert.ok(holds.at(-1)>POLICE.cuffSeconds);
  assert.deepEqual(ends,[]);
  cuffed=true;
  for(let i=0;i<40;i++)p.step(step,suspect);
  assert.deepEqual(ends,["station"]);
});

test("police telegraph a close shot and keep the lethal officer until Continue",()=>{
  const w={active:true,x:1,y:0,z:0,fx:-1,fz:0,officer:true};
  const actors=[],shots=[],released=[];
  const p=new Police({witnesses:[w],lineOfSight:()=>true,spawn:i=>actors[i]={...w,x:6+i},release:o=>released.push(o),
    move(){},charge(){},exit(){},respawn(){},shoot:(o,x,y,z,n,gun)=>shots.push(gun)});
  // Stay outside firing range while building heat, then enter shotgun range.
  p.crime("officerHit",0,0,0);p.step(1,{...player,x:60});p.crime("officerHit",0,0,0);
  p.step(.3,player);
  assert.equal(shots.length,0);
  p.step(.4,player);
  assert.equal(shots[0],"shotgun");
  p.step(.01,{...player,health:0,killer:actors[0]});
  assert.ok(!released.includes(actors[0]));
  p.resume();
  assert.ok(released.includes(actors[0]));
});

test("launcher is limited to the distant vehicle specialist at maximum heat",async()=>{
  const {policeWeapon}=await import("../../src/world/police.ts");
  assert.equal(policeWeapon(5,4,18,true),"launcher");
  assert.equal(policeWeapon(4,4,18,true),"pistol");
  assert.equal(policeWeapon(5,4,18,false),"pistol");
  assert.equal(policeWeapon(5,4,7,true),"shotgun");
});
