// @ts-nocheck
// Cars. Each stands on four sprung wheels that push against the road (physics engine); nothing here moves a car by formula.
// All cars of a kind are drawn together. Files come in one standard form from tools/assets/cars.mjs.
import * as THREE from "three/webgpu";
import { float, vec3, mix, smoothstep, attribute, positionGeometry, normalView, positionViewDirection, step, texture, uv } from "three/tsl";
import { RAPIER } from "./physics.ts";
import { cutDoors } from "./doors.ts";
import { join } from "./kit.ts";
import { QUAY, RIVER } from "./city.ts";
import { createRoadsterModel, ROADSTER, ROADSTER_FASCIAS, ROADSTER_VENT, roadsterGlass } from "./roadster-model.ts";
import { RoadsterMotion, roofPanel, roofWindow, steeringRotation } from "./roadster-motion.ts";

const GEARS = [0, .14, .25, .39, .56, .76, 1.05];
const DIRECTION_CHANGE_SPEED = .3;
const KEYS = ["FL", "FR", "RL", "RR"], ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** What an engine can do. watts: power; grip: how much sideways and forward force a tyre holds, relative to its load; top: m/s. */
const nature = { polestar: { watts: 330e3, grip: 1.55, top: 64 }, vette: { watts: 340e3, grip: 1.6, top: 78 }, supra: { watts: 240e3, grip: 1.5, top: 70 }, coupe75: { watts: 190e3, grip: 1.4, top: 68 }, sport: { watts: 260e3, grip: 1.55, top: 72 }, fiat126: { watts: 24e3, grip: 1.05, top: 32 }, sedan71: { watts: 185e3, grip: 1.12, top: 52 }, roadjack: { watts: 165e3, grip: 1.12, top: 50 }, bus: { watts: 200e3, grip: .95, top: 26 }, schoolbus: { watts: 170e3, grip: .95, top: 28 }, firetruck: { watts: 300e3, grip: 1, top: 32 } };

// Launch and reverse acceleration in m/s², reverse gearing in m/s.
const sportGearing = { launch: 8.1, backing: 4.6, reverse: 13 };
const heavyGearing = { launch: 2.2, backing: 1.9, reverse: 7 };
const gearing = {
  polestar: { launch: 8.6, backing: 4.8, reverse: 12 },
  vette: sportGearing, supra: sportGearing, sport: sportGearing,
  spitfire: { launch: 5.8, backing: 3.7, reverse: 10 },
  roadster: { watts: 120e3, grip: 1.31, top: 55, launch: 6.4, backing: 3.9, reverse: 10 },
  coupe75: { launch: 6.9, backing: 4.3, reverse: 12 },
  sedan71: { launch: 5.7, backing: 4.2, reverse: 11 },
  fiat126: { launch: 3, backing: 2.5, reverse: 8 },
  bus: heavyGearing, schoolbus: heavyGearing, firetruck: heavyGearing, tow: heavyGearing,
};

function driverRoof(meshes, width, box) {
  const ray = new THREE.Raycaster(undefined, new THREE.Vector3(0, -1, 0), 0, box[4] * .3);
  let roof = Infinity;
  for (const dx of [-.09, .09]) {
    for (const z of [-.12, .18]) {
      ray.ray.origin.set(width * .21 + dx, box[4] + .02, z);
      const surface = ray.intersectObjects(meshes, false)[0];
      if (surface) roof = Math.min(roof, surface.point.y);
    }
  }
  return roof;
}

export class Garage {
  constructor(gl, base, scene, physics, max = 24) { this.gl = gl; this.base = base; this.scene = scene; this.physics = physics; this.max = max; this.kinds = new Map(); this.cars = []; this.frustum = new THREE.Frustum(); this.night = { value: 0 };
    // light on the road in front of every car that drives at night
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), u = uv(), x = u.x.sub(.5).abs().mul(2), y = u.y; m.colorNode = vec3(1, .88, .68).mul(smoothstep(1, 0, x.div(y.mul(.75).add(.3)))).mul(smoothstep(0, .12, y)).mul(smoothstep(1, .25, y)).mul(.055); this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(7, 17).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, .03, 8.5), m, 40); this.glow.frustumCulled = false; this.glow.renderOrder = 3; this.glow.count = 0; scene.add(this.glow); }
  async specs() { return this.table ??= await (await fetch(this.base + "garage/specs.json")).json(); }

  async kind(name) {
    if (this.kinds.has(name)) return this.kinds.get(name);
    if (name === "roadster") {
      const k = { name, spec: ROADSTER, list: [], near: [], far: [], shade: [] };
      this.kinds.set(name, k);
      return k;
    }
    const job = (async () => {
      const spec = (await this.specs())[name], g = await this.gl.loadAsync(this.base + "melt/garage/" + spec.file), k = { name, spec, near: [], far: [], shade: [], wheel: {}, list: [], hasFar: false };
      const lamp = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 2), 2).setUsage(THREE.DynamicDrawUsage), lampFar = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 2), 2).setUsage(THREE.DynamicDrawUsage); k.lamp = lamp; k.lampFar = lampFar;
      const M = await (this.mats ??= (async () => ({ body: await this.melt.car(true), wheel: await this.melt.car(false), glass: this.melt.glass(), dark: new THREE.MeshBasicNodeMaterial() }))()), skin = (m, wheel) => /glass/.test(m.name) ? M.glass : wheel ? M.wheel : M.body;
      const make = (geo, mat, n, attr) => { const gg = attr ? geo.clone() : geo; if (attr) gg.setAttribute("lamp", attr); const im = new THREE.InstancedMesh(gg, mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.receiveShadow = true; im.name = "car:" + name; this.scene.add(im); return im; };
      this.carMaterials = M;
      const meshes = (node) => { const o = []; g.scene.getObjectByName(node)?.traverse((q) => { if (q.isMesh) o.push([q.geometry, q.material]); }); return o; };
      const seen = (node, wheel) => join(meshes(node).map(([q, m]) => [q, skin(m, wheel)])), whole = (node) => join(meshes(node).filter(([, m]) => !/glass/.test(m.name)).map(([q]) => [new THREE.BufferGeometry().setAttribute("position", q.attributes.position).setIndex(q.index), M.dark]));
      const body = seen("body");
      k.roof = driverRoof(body.filter(([, m]) => m !== M.glass).map(([q, m]) => new THREE.Mesh(q, m)), spec.box[3] - spec.box[0], spec.box);
      for (const [q, m] of body) k.near.push(make(cutDoors(q, name, spec.box), m, this.max, lamp)); const light = seen("far"); k.hasFar = light.length > 0; for (const [q, m] of light) k.far.push(make(q, m, this.max, lampFar));
      const shade = (list, n) => list.map(([q, m]) => { const im = make(q, m, n); im.castShadow = true; im.receiveShadow = false; im.layers.set(2); return im; }); k.shade = shade(whole(k.hasFar ? "far" : "body"), this.max);
      // wheels: one shape for the left side, one for the right
      for (const [side, node] of [["L", "wheel_FL"], ["R", "wheel_FR"]]) { k.wheel[side] = seen(node, true).map(([q, m]) => make(q, m, this.max * 2)); k.wheel[side + "s"] = shade(whole(node), this.max * 2); }
      return k; })(); this.kinds.set(name, job); const k = await job; this.kinds.set(name, k); return k;
  }

  async add(name, x, z, yaw, y = 0) {
    const kind = await this.kind(name);
    if (kind.list.length >= (name === "roadster" ? 1 : this.max)) return null;
    const c = new Car(this.physics, kind, name, x, y, z, yaw);
    if (c.roadster) {
      c.model = createRoadsterModel();
      this.scene.add(c.model.root);
      for (const key of KEYS) this.scene.add(c.model.wheels[key]);
      c.debris = ROADSTER_FASCIAS.map((part, i) => {
        const mesh = c.model.fascias[i].clone();
        const body = this.physics.loose(0, 0, 0, 0, part.halfWidth, .056, .054, 4);
        const track = this.physics.track(body);
        body.setEnabled(false);
        mesh.visible = false;
        this.scene.add(mesh);
        return { mesh, body, part, track };
      });
    }
    kind.list.push(c); this.cars.push(c); return c;
  }

  drawRoadster(c, eye, player) {
    if (!c) return;
    if (c !== player && !c.off) c.pose();
    const { root, wheels, pose } = c.model;
    const d = c.pos.distanceToSquared(eye);
    for (const { mesh, body, part, track } of c.debris) {
      mesh.visible = body.isEnabled() && Boolean(c.damage?.panels & part.bit);
      if (!mesh.visible) continue;
      this.physics.pose(track, mesh.position, mesh.quaternion);
    }
    this.ball.center.copy(c.pos); this.ball.radius = 2.55;
    const visible = !c.off && d < 110 ** 2 && this.frustum.intersectsSphere(this.ball);
    root.visible = visible;
    for (const key of KEYS) wheels[key].visible = visible;
    if (!visible) return;
    root.matrix.copy(c.matrix); root.matrixWorldNeedsUpdate = true;
    for (const key of KEYS) {
      wheels[key].matrix.copy(c.wheel[key]);
      wheels[key].matrixWorldNeedsUpdate = true;
    }
    const r = c.roadster, p = c.panelPose;
    p.rightDoor = Math.max(c.door || 0, r.door);
    p.rightWindow = Math.max(roofWindow(r.phase), c.doorWindow || 0, r.doorGlass, Math.min(1, r.door * 5));
    p.leftWindow = roofWindow(r.phase);
    p.roof = roofPanel(r.phase);
    p.steering = steeringRotation(c.steer);
    p.accel = c.driveLoad; p.brake = c.brakeLight;
    p.windows = c.damage?.windows ?? 0; p.exploded = c.damage?.exploded ?? false;
    p.damage = c.damage;
    p.head = Math.max(c.head, this.night.value * (c.driven ? 1 : 0)); p.brakeLight = c.brakeLight;
    pose(p);
  }

  /** Write this frame's positions. Detailed bodies only for cars that are near and in view. */
  draw(camera, player) {
    this.pm ??= new THREE.Matrix4(); this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const ball = this.ball ??= new THREE.Sphere(), e = camera.position, gm = this.gm ??= new THREE.Matrix4(); let g = 0; for (const c of this.cars) { if (c.ai) c.head = this.night.value > .3 ? 1 : 0; if (c.head > .5 && (c.damage?.lamps & 3) !== 3 && c !== player && g < 40 && Math.hypot(c.pos.x - e.x, c.pos.z - e.z) < 150) { gm.copy(c.matrix); gm.elements[12] += c.fwd.x * c.length / 2; gm.elements[14] += c.fwd.z * c.length / 2; this.glow.setMatrixAt(g++, gm); } } this.glow.count = g; this.glow.visible = g > 0; if (g) this.glow.instanceMatrix.needsUpdate = true;
    for (const k of this.kinds.values()) { if (!k.list) continue; if (k.name === "roadster") { this.drawRoadster(k.list[0], e, player); continue; } let n = 0, f = 0, s = 0, t = 0; for (const c of k.list) { if (c.off) continue; if (c !== player) c.pose(); const p = c.pos, d = Math.hypot(p.x - e.x, p.z - e.z); if (d > 260) continue; ball.center.copy(p); ball.radius = c.length * .62; const seen = this.frustum.intersectsSphere(ball), on = Math.max(c.head, this.night.value * (c.driven ? 1 : 0));
        if (seen) { const fine = !k.hasFar || d < 34 || c === player; const list = fine ? k.near : k.far, i = fine ? n++ : f++, a = fine ? k.lamp : k.lampFar; for (const im of list) im.setMatrixAt(i, c.matrix); a.setXY(i, on, c.brakeLight); (fine ? k.nearDamage : k.farDamage)?.write(i, c.damage, c.fwd, (c.door || 0) * (c.doorSide || 1)); }
        if (d < 110) { k.shadowDamage?.write(s, c.damage, c.fwd); for (const im of k.shade) im.setMatrixAt(s, c.matrix); }
        if (d < 95) { for (const q of ["L", "R"]) for (const l of [k.wheel[q], k.wheel[q + "s"]]) for (const im of l) { im.setMatrixAt(t * 2, c.wheel["F" + q]); im.setMatrixAt(t * 2 + 1, c.wheel["R" + q]); } t++; } if (d < 110) s++; }
      const done = (l, c) => { for (const im of l) { im.count = c; im.visible = c > 0; if (c) im.instanceMatrix.needsUpdate = true; } }; done(k.near, n); done(k.far, f); done(k.shade, s); for (const q in k.wheel) done(k.wheel[q], t * 2); if (n) { k.lamp.needsUpdate = true; k.nearDamage?.upload(); } if (f) { k.lampFar.needsUpdate = true; k.farDamage?.upload(); } if (s) k.shadowDamage?.upload(); } }
}

// Tuned estimates for the fictional fleet. Rapier handles dynamic weight
// transfer through the suspension, so only set static balance here.
export function axleSetup(name, wheels) {
  const front = (wheels.FL.at[2] + wheels.FR.at[2]) / 2;
  const rear = (wheels.RL.at[2] + wheels.RR.at[2]) / 2;
  let load = .53, drive = 0;
  switch(name) {
    case "bus": load=.38; break;
    case "schoolbus": case "firetruck": case "tow": load=.44; break;
    case "fiat126": load=.41; break;
    case "polestar": load=.5; drive=.5; break;
    case "sport": case "vette": load=.48; break;
    case "roadster": load=.51; break;
    case "offroad": case "suv": case "cop": load=.54; drive=.4; break;
    case "hatch": case "compact": case "minivan": case "sedan": case "taxi":
      load=.59; drive=1; break;
  }
  return {wheelbase:front-rear, centre:rear+(front-rear)*load, drive, brake:load+.1};
}

export class Car {
  constructor(physics, kind, name, x, y, z, yaw) {
    const S = kind.spec, B = S.box, w = physics.world; this.physics = physics; this.kind = kind; this.name = name; this.spec = S; this.kg = S.kg; this.length = B[5] - B[2]; this.width = B[3] - B[0]; this.height = B[4];
    this.n = { watts: S.kg * 65, grip: 1.2, top: 45, launch: 4.8, backing: 3.8, reverse: 10.5, ...nature[name], ...gearing[name] }; this.gas = 0; this.turn = 0; this.hand = false; this.stop = 0; this.head = 0; this.brakeLight = 0; this.driven = false; this.v = 0; this.rpm = 0; this.idle = 0;
    this.roadSpeed = 0; this.driveLoad = 0; this.gear = 1;
    this.body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + .02, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setAngularDamping(.35).setCcdEnabled(true));
    // the shape that hits things, and the weight, kept low as in a real car
    const bottom = Math.min(...KEYS.map((k) => S.wheels[k].r)) * .62, mid = B[1] < bottom ? bottom : B[1], belt = B[4] * .62, hz = this.length / 2 - .04, hx = this.width / 2 - .08; const part = (hy, cy, sz, cz, sx) => w.createCollider(RAPIER.ColliderDesc.roundCuboid(Math.max(.05, sx - .06), Math.max(.03, hy - .06), sz - .06, .06).setTranslation(0, cy, cz).setDensity(0).setFriction(.25).setRestitution(.12), this.body);
    const tall = B[4] > 2; part((belt - mid) / 2, (belt + mid) / 2, hz, 0, hx);
    if (name === "roadster") {
      this.roadster = new RoadsterMotion(w, this.body);
      this.damageProfile = {
        vent: ROADSTER_VENT,
        glass: (at, ray, shot) => roadsterGlass(at, ray, shot, this.roadster.phase,
          Math.max(this.doorWindow || 0, this.roadster.doorGlass)),
        // The unchanged belt collider can take the blow at its top edge.
        panel: (at, ray) => Math.abs(at.z) > 1.63 && at.y < .89 && Math.abs(ray.z) > .55 ? (at.z > 0 ? 1 : 2) : 0,
        save: () => {
          const p = this.body.translation(), q = this.body.rotation();
          return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, this.roadster.phase];
        },
        restore: pose => this.restoreRoadster(pose),
      };
      this.panelPose = { leftDoor: 0, rightDoor: 0, leftWindow: 0, rightWindow: 0, roof: 0,
        steering: 0, accel: 0, brake: 0, windows: 0, exploded: false, head: 0, brakeLight: 0 };
      this.roofCollider = part((B[4] - belt) / 2, (B[4] + belt) / 2, .62, -.14, .68);
    } else part((B[4] - belt) / 2, (B[4] + belt) / 2, tall ? hz - .1 : hz * .52, tall ? 0 : -hz * .12, hx * .84);
    const L = this.length, W = this.width, H = B[4], cy = tall ? H * .32 : Math.min(.5, H * .36);
    this.axles = axleSetup(name,S.wheels);
    this.wheelFilter = c => c.parent()?.handle !== this.body.handle && !c.isSensor();
    this.body.setAdditionalMassProperties(S.kg, { x: 0, y: cy, z: this.axles.centre }, { x: S.kg * (L * L + H * H) / 12 * 1.05, y: S.kg * (L * L + W * W) / 12 * 1.05, z: S.kg * (W * W + H * H) / 12 * 1.35 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    const v = this.car = w.createVehicleController(this.body); v.indexUpAxis = 1; v.setIndexForwardAxis = 2; const k = tall ? 34 : 30, sag = 9.81 / (4 * k), rest = .30; this.rest = rest;
    KEYS.forEach((key, i) => { const q = S.wheels[key]; v.addWheel({ x: q.at[0], y: q.r + rest - sag, z: q.at[2] }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, q.r); v.setWheelSuspensionStiffness(i, k); v.setWheelSuspensionCompression(i, .55 * 2 * Math.sqrt(k) * .5); v.setWheelSuspensionRelaxation(i, .75 * 2 * Math.sqrt(k) * .5); v.setWheelMaxSuspensionTravel(i, .2); v.setWheelMaxSuspensionForce(i, S.kg * 60); v.setWheelFrictionSlip(i, this.n.grip * (i < 2 ? 1 : 1.04)); v.setWheelSideFrictionStiffness(i, 1); });
    this.base = this.axles.wheelbase; this.hang = KEYS.map(() => rest - sag); this.steer = 0; this.track = physics.track(this.body); this.pos = new THREE.Vector3(x, y, z); this.quat = new THREE.Quaternion(); this.matrix = new THREE.Matrix4(); this.wheel = Object.fromEntries(KEYS.map((q) => [q, new THREE.Matrix4()])); this.one = new THREE.Vector3(1, 1, 1);
    this.spin = [0, 0, 0, 0]; this.fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); this.tick = (dt) => this.step(dt); physics.before.push(this.tick); this.warm = 90; }

  get asleep() { return this.body.isSleeping(); }

  shedFascia(bit) {
    const piece = this.debris?.find(d => d.part.bit === bit);
    if (!piece || piece.body.isEnabled()) return;
    const { body, part, track } = piece, source = this.body, side = Math.sign(part.z);
    const q = this.debrisRotation ??= new THREE.Quaternion();
    const p = this.debrisPoint ??= new THREE.Vector3();
    const launch = this.debrisVelocity ??= new THREE.Vector3();
    q.copy(source.rotation());
    p.set(0, part.y, part.z + side * .16).applyQuaternion(q).add(source.translation());
    // Collision has already removed the closing speed. The broken mounts
    // throw the light fascia ahead of the retained chassis.
    const velocity = source.linvel();
    launch.set(.65, 1.25, side * 2.4).applyQuaternion(q);
    launch.x += velocity.x * .68; launch.y += velocity.y * .68; launch.z += velocity.z * .68;
    body.setEnabled(true);
    body.setTranslation(p, true);
    body.setRotation(q, true);
    body.setLinvel(launch, true);
    body.setAngvel({ x: side * 6, y: 1.1, z: 1.4 }, true);
    for (const sample of [track.a, track.b]) {
      Object.assign(sample.p, p); Object.assign(sample.q, { x: q.x, y: q.y, z: q.z, w: q.w });
    }
    track.still = false;
  }

  restoreRoadster(pose) {
    for (const piece of this.debris ?? []) {
      piece.body.sleep();
      piece.body.setEnabled(false);
    }
    if (!Array.isArray(pose) || pose.length !== 8 || !pose.every(Number.isFinite)) return;
    const [x, y, z, qx, qy, qz, qw, phase] = pose;
    if (Math.hypot(qx, qy, qz, qw) < .99 || Math.hypot(qx, qy, qz, qw) > 1.01) return;
    const p = { x, y, z }, q = { x: qx, y: qy, z: qz, w: qw }, b = this.body;
    b.setTranslation(p, true);
    b.setRotation(q, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const sample of [this.track.a, this.track.b]) {
      Object.assign(sample.p, p); Object.assign(sample.q, q);
    }
    this.track.still = false;
    this.roadster.phase = Math.max(0, Math.min(1, phase));
    this.roadster.target = phase < .5 ? 0 : 1;
    this.pose();
  }
  step(dt) {
    if (this.roadster && !this.off) {
      if (!this.damage?.exploded) this.roadster.step(dt, this.roadSpeed);
      const closed = this.roadster.phase <= .2;
      if (this.roofCollider.isEnabled() !== closed) this.roofCollider.setEnabled(closed);
    }
    if (this.off || (!this.driven && this.body.isSleeping())) return; { const t = this.body.translation(); if (t.z > QUAY && t.y < RIVER + .5) { if (!this.wet) { this.wet = 0; this.body.setLinearDamping(2.6); this.body.setAngularDamping(2.4); } this.wet += dt; if (t.y < -7.5) { this.body.sleep(); return; } } } if (this.wet) this.gas = 0; const v = this.car, b = this.body, r = b.rotation(), u = b.linvel(), fx = 2 * (r.x * r.z + r.w * r.y), fz = 1 - 2 * (r.x * r.x + r.y * r.y), fy = 2 * (r.y * r.z - r.w * r.x), s = u.x * fx + u.y * fy + u.z * fz, a = Math.abs(s); this.v = s; if (a > .02) { const l = Math.hypot(fx, fz) || 1; this.fwd.set(fx / l, 0, fz / l); }
    // engine: strong from standing, then limited by its power; holding the opposite way brakes first
    const evacuating = this.ai && this.damage?.driver === "stop";
    let push = 0, brake = evacuating ? 1 : this.stop, g = this.driven && !evacuating ? this.gas : 0;
    // The suspension can write velocity while Rapier still has a parked body asleep.
    if (g && b.isSleeping()) b.wakeUp();
    if (s * Math.sign(g) < -DIRECTION_CHANGE_SPEED) { brake = Math.max(brake, Math.abs(g)); g = 0; }
    if (g > 0) push = Math.min(this.kg * this.n.launch, this.n.watts / Math.max(a, 4)) * g * Math.max(0, 1 - (a / this.n.top) ** 4);
    else if (g < 0) push = this.kg * this.n.backing * g * Math.max(0, 1 - (a / this.n.reverse) ** 2);
    const drag = (.42 * s * a + this.kg * (g ? .12 : .75) * Math.sign(s)) * (a > .3 ? 1 : 0); const pull = push * (this.damage?.power ?? 1) - drag, park = !this.driven || (!g && a < .6 && !brake);
    // steering: wide when slow, narrow when fast; the front wheels never ask for more than the tyres can hold
    const wide = Math.min(.62, Math.atan(this.base * this.n.grip * 9.81 * .95 / Math.max(9, s * s)) + .035); this.steer += (Math.max(-1, Math.min(1, this.turn + (this.damage?.pull ?? 0))) * wide - this.steer) * Math.min(1, dt * (Math.abs(this.turn) > .05 ? 6 : 9));
    v.setWheelSteering(0, this.steer); v.setWheelSteering(1, this.steer); const stopping = brake * this.kg * 9.4 * dt, hold = park ? this.kg * 4 * dt : 0;
    // Rapier picks engine force before the brake impulse. Even coasting drag
    // on a driven wheel would suppress its brake, especially on AWD cars.
    for (let i = 0; i < 4; i++) { const front = i < 2; v.setWheelEngineForce(i, brake || park || (this.hand && !front) ? 0 : pull * (front ? this.axles.drive : 1 - this.axles.drive) / 2); v.setWheelBrake(i, Math.max(hold / 4, stopping * (front ? this.axles.brake : 1 - this.axles.brake) / 2, this.hand && !front ? this.kg * 5 * dt / 2 : 0)); v.setWheelFrictionSlip(i, this.n.grip * (front ? 1 : this.hand ? .55 : 1.04)); }
    v.updateVehicle(dt, undefined, undefined, this.wheelFilter);
    this.brakeLight = this.driven && (brake > .05 || this.hand) ? 1 : 0; const still = a < .06 && Math.abs(b.angvel().y) < .02 && !this.driven; this.idle = still ? this.idle + dt : 0; if (this.idle > 1.2) { b.sleep(); this.idle = 0; }
    // Instruments and sound use the same drivetrain state after brake arbitration.
    this.roadSpeed = Math.hypot(u.x, u.z);
    this.driveLoad = brake ? 0 : Math.abs(g) * (this.damage?.power ?? 1);
    const reverse = s < -DIRECTION_CHANGE_SPEED || (!brake && g < 0);
    const top = this.n.top;
    let q = 1;
    while (q < 6 && a > GEARS[q] * top) q++;
    this.gear = reverse ? "R" : q;
    const lo = GEARS[q - 1] * top * .7;
    const t = reverse ? Math.max(0, -s) / this.n.reverse : (a - lo) / (GEARS[q] * top - lo);
    this.rpm += ((.15 + .85 * Math.max(0, Math.min(1, t))) * (this.driveLoad ? 1 : .8) - this.rpm) * Math.min(1, dt * 8);
    let load = 0; for (let i = 0; i < 4; i++) { this.hang[i] = v.wheelSuspensionLength(i) ?? this.rest; this.spin[i] = v.wheelRotation(i) ?? 0; load += v.wheelIsInContact(i) ? 1 : 0; } this.onGround = load; const sx = fz, sz = -fx, side = u.x * sx + u.z * sz; this.slide = load > 1 ? Math.abs(side) : 0; }

  pose() { this.physics.pose(this.track, this.pos, this.quat); this.matrix.compose(this.pos, this.quat, this.one); const m = Car.m ??= new THREE.Matrix4(), e = Car.e ??= new THREE.Euler(), q = Car.q ??= new THREE.Quaternion(), p = Car.p ??= new THREE.Vector3(); KEYS.forEach((k, i) => { const w = this.spec.wheels[k], c = this.car.wheelChassisConnectionPointCs(i); p.set(w.at[0], c.y - this.hang[i], w.at[2]); e.set(this.spin[i], i < 2 ? this.steer : 0, 0, "YXZ"); m.compose(p, q.setFromEuler(e), this.one); this.wheel[k].multiplyMatrices(this.matrix, m); }); this.yaw = Math.atan2(2 * (this.quat.x * this.quat.z + this.quat.w * this.quat.y), 1 - 2 * (this.quat.x ** 2 + this.quat.y ** 2)); this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  /** Put the car somewhere else, at rest. */
  move(x, y, z, yaw) { const b = this.body; if (this.wet) { this.wet = 0; b.setLinearDamping(0); b.setAngularDamping(.35); } b.setTranslation({ x, y: y + .05, z }, true); b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); for (const s of [this.track.a, this.track.b]) { s.p = { x, y, z }; s.q = { ...b.rotation() }; } this.track.still = false; }
}
