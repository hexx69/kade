import assert from "node:assert/strict";
import { test } from "node:test";
import { Scene } from "three/webgpu";
import { Garage } from "../../src/world/cars.ts";
import { DAMAGE, Damage } from "../../src/world/damage.ts";
import { Physics, RAPIER, STEP } from "../../src/world/physics.ts";
import { ROADSTER_VENT } from "../../src/world/roadster-model.ts";

await RAPIER.init();

async function parked() {
  const physics = new Physics();
  physics.box(0, -.5, 0, 100, .5, 100);
  const garage = new Garage(null, "", new Scene(), physics);
  const car = await garage.add("roadster", 0, 0, 0);
  const effects = [], blasts = [];
  const damage = new Damage({
    effect: (kind, _car, x, y, z) => effects.push({ kind, x, y, z }),
    panel: (car, part) => car.shedFascia(part),
    blast: (...args) => blasts.push(args),
  });
  car.damage = damage.add("roadster/0", car);
  physics.world.step();
  return { physics, car, damage, effects, blasts };
}

test("a roadster scrape is localized and cosmetic; a frontal crash sheds the matching fascia", async () => {
  const { physics, car, damage, effects } = await parked();
  const y = car.body.translation().y;
  assert.equal(damage.contact(car, .83, y + .46, 0, -1, 0, 0, car.body.mass() * 1.4 / STEP, STEP), false);
  assert.equal(car.damage.integrityLost, 0);
  assert.equal(car.damage.power, 1);
  assert.equal(car.damage.dents[4], 0);
  assert.ok(Math.abs(car.damage.dents[0] - .83) < .001);
  assert.ok(car.damage.dents[7] > 0);
  for (let i = 0; i < 12; i++) damage.contact(car, 0, 0, 0, 0, 0, 0, 0, STEP);
  const front = car.debris[0];
  assert.equal(front.body.isEnabled(), false);
  assert.ok(damage.contact(car, 0, y + .80, 1.87, 0, 0, -1, car.body.mass() * 10 / STEP, STEP));
  assert.equal(car.damage.panels, 1);
  assert.equal(car.damage.windows, 0);
  assert.equal(front.body.isEnabled(), true);
  assert.equal(car.debris[1].body.isEnabled(), false);
  assert.ok(front.body.translation().z > 1.9);
  assert.ok(front.body.linvel().z > 0);
  assert.equal(car.body.isEnabled(), true);
  damage.step(STEP);
  const smoke = effects.find(e => e.kind === "smoke");
  assert.ok(smoke && Math.abs(smoke.y - y - ROADSTER_VENT[1]) < .001);
  assert.equal(smoke.z, ROADSTER_VENT[2]);
  physics.world.free();
});

test("a driver in an ignited traffic car brakes even while the lane follower wants throttle", async () => {
  const { physics, car, damage } = await parked();
  car.ai = {};
  car.driven = true;
  car.body.setLinvel({ x: 0, y: 0, z: 8 }, true);
  damage.ignite(car, false);
  damage.hit(car, 0, .46, 1.87, 0, 0, -1, 1300);
  assert.equal(car.damage.power, .22);
  for (let i = 0; i < 100; i++) {
    car.gas = 1;
    car.stop = 0;
    physics.step(STEP);
    damage.step(STEP);
    if (car.damage.driver === "flee") break;
  }
  const speed = car.body.linvel();
  assert.ok(Math.hypot(speed.x, speed.z) < 1.1);
  assert.equal(car.damage.driver, "flee");
  assert.equal(car.damage.exploded, false);
});

test("only a struck pane opens, and a lowered side window takes no glass damage", async () => {
  const { physics, car, damage, effects } = await parked();
  const y = car.body.translation().y;
  assert.ok(damage.hit(car, 0, y + 1.05, .47, 0, 0, -1, 2400, true));
  assert.equal(car.damage.windows, 4);
  assert.equal(effects.length, 1);
  assert.ok(Math.abs(effects[0].z - .574) < .001);
  damage.hit(car, 0, y + 1.05, .47, 0, 0, -1, 2400, true);
  assert.equal(effects.length, 1);
  damage.hit(car, -.68, y + 1.04, 0, 1, 0, 0, 2400, true);
  assert.equal(car.damage.windows, 5);
  assert.ok(Math.abs(effects[1].x + .727) < .001);
  car.roadster.phase = 1;
  damage.hit(car, .68, y + 1.04, 0, -1, 0, 0, 2400, true);
  assert.equal(car.damage.windows, 5);
  assert.equal(effects.length, 2);
  physics.world.free();
});

test("a roadster keeps the chassis transform, missing parts and spent explosion across restore", async () => {
  const live = await parked();
  const { car, damage, blasts } = live;
  car.move(9, .4, -6, 1.3);
  car.roadster.phase = .67;
  damage.ignite(car, true);
  damage.step(3.1);
  assert.equal(blasts.length, 1);
  assert.equal(car.damage.panels, 1);
  assert.equal(car.damage.power, 0);
  const saved = JSON.parse(JSON.stringify(damage.save()));
  const reload = await parked();
  reload.damage.restore(saved);
  reload.damage.step(DAMAGE.fireSeconds * 2);
  assert.equal(reload.blasts.length, 0);
  assert.equal(reload.effects.length, 0);
  assert.equal(reload.car.damage.windows, 15);
  assert.equal(reload.car.damage.panels, 1);
  assert.equal(reload.car.roadster.phase, .67);
  assert.ok(Math.abs(reload.car.body.rotation().y - car.body.rotation().y) < .001);
  assert.equal(reload.car.body.translation().x, 9);
  assert.equal(reload.car.body.translation().z, -6);
  assert.equal(reload.car.body.isEnabled(), true);
  assert.equal(reload.car.debris[0].body.isEnabled(), false);
  live.physics.world.free();
  reload.physics.world.free();
});
