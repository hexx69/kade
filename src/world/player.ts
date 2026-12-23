// @ts-nocheck
import { gaitRate } from "./gait.ts";
// The player. On foot he walks, runs, jumps, climbs, swims and fights; he gets into cars by the driver's door.
// Longer moves (getting in, climbing) are scripts: short lists of steps that move the body themselves while collisions rest.
import * as THREE from "three/webgpu";
import { RAPIER } from "./physics.ts";
import { footSurface, QUAY, waterAt } from "./city.ts";
import { sound } from "./sound.ts";
import { HERO_ACTIONS } from "./hero.ts";
import { DOOR_ANGLE, ROADSTER, STEERING_RADIUS, STEERING_TILT } from "./roadster-model.ts";
import { ROADSTER_DOOR_STAND, ROADSTER_DOOR_NEEDED, ROOF_SPEED_LIMIT, steeringRotation } from "./roadster-motion.ts";

const EYE = 1.66, TALL = 1.8, WIDE = .3, WALK = 1.5, RUN = 4.9, SPRINT = 6.3, FLOAT = 1.28, SHOULDER = .16;
const CAR_EXIT_SPEED = 4, CAMERA_CLEARANCE = .4;
const ease = (k) => k * k * (3 - 2 * k), turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
export const needsRighting = ({ x, z }) => 1 - 2 * (x * x + z * z) < .25;

export class Player {
  constructor({ renderer, camera, physics, garage, say, at, to, keys }) {
    Object.assign(this, { renderer, camera, physics, garage, say });
    this.keys = keys; this.car = null; this.script = null; this.snd = null; this.fall = 0; this.sink = 0; this.swims = false; this.glance = null; this.noticeAt = 0; this.health = 100; this.hurtAt = -99; this.clock = 0; this.running = 0; this.blow = 0;
    this.vel = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.look = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.at = new THREE.Vector3(...at); this.bob = 0; this.swing = 0; this.lift = 0; this.rest = 0; this.face = 0; this.opt = { fov: 58, far: 1, driveFar: 1, sense: 1, invert: 1, sway: 1 };
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at[0], at[1] + TALL / 2, at[2])); this.shape = physics.world.createCollider(RAPIER.ColliderDesc.capsule(TALL / 2 - WIDE, WIDE), this.body);
    const c = this.walk = physics.world.createCharacterController(.02); c.enableAutostep(.32, .15, true); c.enableSnapToGround(.3); c.setMaxSlopeClimbAngle(.9); c.setApplyImpulsesToDynamicBodies(true); c.setCharacterMass(80); this.track = physics.track(this.body);
    this.aimAt(at, to); camera.position.set(at[0], at[1] + EYE, at[2]);
    renderer.domElement.addEventListener("mousedown", () => { if (!this.frozen && !document.pointerLockElement) this.lock(); });
    addEventListener("mousemove", (e) => {
      if (document.pointerLockElement && !this.frozen) {
        this.lookBy(e.movementX * (this.car ? .0025 : .002), e.movementY * (this.car ? .0015 : .002));
      }
    });
    physics.before.push((dt) => this.step(dt)); }
  lock() { this.snd ??= sound(); const p = this.renderer.domElement.requestPointerLock?.(); p?.catch?.(() => {}); }
  on(action) { return +this.keys.bind(action); }
  lookBy(x, y) {
    if (!x && !y) return;
    if (this.onCameraLook?.(x, y)) return;
    const scale = this.opt.sense / (this.zoom || 1);
    const pitch = y * scale * this.opt.invert;
    if (this.car) {
      this.swing -= x * scale;
      this.lift = Math.max(-.35, Math.min(.8, this.lift + pitch));
      this.rest = 1.4;
    } else {
      this.yaw -= x * scale;
      this.pitch = Math.max(-1.35, Math.min(1.2, this.pitch - pitch));
    }
  }
  aimAt(at, to) { this.yaw = Math.atan2(-(to[0] - at[0]), -(to[2] - at[2])); this.pitch = Math.atan2(to[1] - at[1] - EYE, Math.hypot(to[0] - at[0], to[2] - at[2])); this.face = this.yaw + Math.PI; }
  view(at, to) { this.put(...at); this.aimAt(at, to); if (this.me) this.me.yaw = this.face; }
  put(x, y, z) { const t = { x, y: y + TALL / 2, z }; this.body.setTranslation(t, true); this.body.setNextKinematicTranslation(t); this.track.a.p = { ...t }; this.track.b.p = { ...t }; this.vel.set(0, 0, 0); this.travelX = this.travelZ = 0; this.fall = 0; this.hero?.resetTravel(); this.at.set(x, y, z); this.up = undefined; }
  lens(f, k) { if (Math.abs(this.camera.fov - f) > .05) { this.camera.fov += (f - this.camera.fov) * k; this.camera.updateProjectionMatrix(); } }
  upright() { const p = this.car.pos; this.car.move(p.x, p.y + .6, p.z, this.car.yaw); }
  restart() { this.fatalHit = this.damageFrom = null; this.guarding = this.guardInput = false; this.blow = this.queuedStrike = this.strikeIn = 0; this.strikeTarget = null; if (this.target) this.target.door = this.target.doorWindow = 0; this.script = this.action = null; this.inside = null; if (this.car) this.leave(true); this.shape.setEnabled(true); this.health = 100; this.hurtAt = -99; this.glance = null; this.sink = 0; this.swims = false; this.view(this.home, this.homeTo); }

  // ---- scripts: steps of [seconds, run(k from 0 to 1, dt)], or a function that returns true when done
  play(steps, done) { this.script = { steps, i: 0, t: 0, done }; this.shape.setEnabled(false); this.vel.set(0, 0, 0); this.travelX = this.travelZ = 0; this.fall = 0; }
  scripted(dt) {
    const s = this.script, now = s.steps[s.i]; if (!now) { this.script = null; this.shape.setEnabled(true); s.done?.(); return; }
    const x = this.at.x, z = this.at.z;
    s.t += dt; let over; if (typeof now === "function") over = now(dt, s.t); else { now[1](Math.min(1, s.t / now[0]), dt); over = s.t >= now[0]; } if (over) { s.i++; s.t = 0; }
    this.travelX = (this.at.x - x) / dt;
    this.travelZ = (this.at.z - z) / dt;
    if (this.script === s) this.body.setNextKinematicTranslation({ x: this.at.x, y: this.at.y + TALL / 2, z: this.at.z }); }
  act(name, secs, target) { this.action = { name, t: 0, secs, target }; }

  // ---- cars
  nearest() { const p = this.at; let best = null, d = 1e9; for (const c of this.garage.cars) { if (c.off || c.damage?.exploded) continue; const x = p.x - c.pos.x, z = p.z - c.pos.z, q = Math.hypot(x, z); if (q > d || q > 9) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (Math.abs(x * k - z * s) < c.width / 2 + 1.7 && Math.abs(x * s + z * k) < c.length / 2 + 1.2) { d = q; best = c; } } return best; }
  use() { if (this.script) return; if (this.car) { if (this.car.roadSpeed < CAR_EXIT_SPEED) this.leave(); return; } if (this.swims) return; const c = this.nearest(); if (c && Math.abs(c.v) < 5 && !c.wet && !c.damage?.exploded) this.enter(c); }
  /** A point beside the car in its own measures: side to the left, along to the front. */
  beside(c, side, along, out = this.look) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return out.set(c.pos.x + k * side + s * along, 0, c.pos.z - s * side + k * along); }
  enter(c) {
    if (c.roadster && !this.roadsterEntryClear(c)) return;
    c.doorSide = 1;
    const taken = !!c.ai; this.onTake?.(c); c.ai = null; c.driven = false; c.gas = c.turn = 0; this.target = c; const w = c.width / 2, door = c.roadster ? ROADSTER_DOOR_STAND : [w + .42, .12], x = this.at.x - c.pos.x, z = this.at.z - c.pos.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw), side = x * k - z * s, along = x * s + z * k, way = []; let part = 0; const once = (n, f) => { if (part < n) { part = n; f(); } };
    if (side < w) { const end = (along >= 0 ? 1 : -1) * (c.length / 2 + .55); if (side < -w * .6) way.push([-w - .55, end]); way.push([w + .55, end]); } way.push(door);
    const steps = way.map(([a, b]) => (dt, t) => { const q = this.beside(c, a, b), dx = q.x - this.at.x, dz = q.z - this.at.z, l = Math.hypot(dx, dz) || 1, v = Math.min(l, 2.1 * dt); this.at.x += dx / l * v; this.at.z += dz / l * v; if (l > .15) this.face = turnTo(this.face, Math.atan2(dx, dz), dt * 9); this.at.y += (this.under(this.at.x, this.at.z) - this.at.y) * Math.min(1, dt * 10); this.vel.set(dx / l * 2.1, 0, dz / l * 2.1); return l < .08 || t > 4; });
    if (c.roadster) steps.push([.24, (e) => { c.doorWindow = ease(e); }]);
    steps.push([.45, (e, dt) => {
      this.vel.set(0, 0, 0); this.face = turnTo(this.face, c.yaw - Math.PI / 2, dt * 10);
      once(1, () => { this.act("car_open_door", .45, c.roadster ? [0, 0, 0] : undefined); this.snd?.bump(.35); });
      c.door = c.roadster ? c.roadster.doorLimit(1, c.door || 0, ease(e), this.body) : ease(e);
      if (c.roadster && this.action?.target) {
        const angle = -c.door * DOOR_ANGLE, [hx, hy, hz] = ROADSTER.pivots.rightDoor;
        const q = this.beside(c, hx + .055 * Math.cos(angle) - .82 * Math.sin(angle),
          hz - .055 * Math.sin(angle) - .82 * Math.cos(angle));
        const hand = this.action.target;
        hand[0] = q.x; hand[1] = c.pos.y + hy + .26; hand[2] = q.z;
      }
      if (c.roadster && e === 1 && c.door < ROADSTER_DOOR_NEEDED) this.cancelRoadsterEntry(c);
    }]);
    if (taken) steps.push([.8, () => once(2, () => { this.act("pull_driver_out", .8); this.onEject?.(c); })]);
    steps.push([.75, (t, dt) => {
      once(3, () => this.act("car_get_in", .75));
      const e = ease(c.roadster ? Math.max(0, (t - .25) / .75) : t);
      const seat = c.roadster ? ROADSTER.cockpit.driver : null;
      const q = this.beside(c, door[0] * (1 - e) + (seat?.[0] ?? .36) * e, door[1] * (1 - e) + (seat?.[2] ?? -.1) * e);
      this.at.set(q.x, c.pos.y + .02 - (c.roadster ? .18 * ease(Math.min(1, t * 2.7)) : .34 * e), q.z);
      this.face = turnTo(this.face, c.yaw, dt * 9);
    }]);
    steps.push([.3, (t) => {
      once(4, () => { this.act("car_close_door", .3); this.inside = c; this.snd?.bump(.6); });
      c.door = c.roadster ? c.roadster.doorLimit(1, c.door, Math.min(c.door, 1 - ease(t)), this.body) : 1 - ease(t);
    }]);
    if (c.roadster) steps.push([.24, (e) => { c.doorWindow = 1 - ease(e); }]);
    this.play(steps, () => { this.shape.setEnabled(false); this.car = c; c.driven = true; c.stop = 0; if (c.roadster) c.roadster.door = c.door; c.door = c.doorWindow = 0; c.body.wakeUp(); this.inside = null; this.swing = this.lift = this.rest = 0; this.was = undefined; if (this.garage.night.value > .3) c.head = 1; }); }

  roadsterEntryClear(c) {
    const x = this.at.x - c.pos.x, z = this.at.z - c.pos.z;
    const side = x * Math.cos(c.yaw) - z * Math.sin(c.yaw);
    const along = x * Math.sin(c.yaw) + z * Math.cos(c.yaw);
    const r = c.roadster;
    if (side < c.width / 2 || Math.abs(along - ROADSTER_DOOR_STAND[1]) > .95) {
      this.doorMessage = "Approach the driver’s door"; this.doorMessageUntil = this.clock + 1.7;
      return false;
    }
    const limit = r.doorLimit(1, 0, 1, this.body);
    if (c.roadSpeed > ROOF_SPEED_LIMIT || r.phase !== r.target || !r.standClear(this.body, side, along) || limit < ROADSTER_DOOR_NEEDED) {
      this.blockRoadsterDoor(c, limit);
      return false;
    }
    r.door = r.doorStop = r.doorHold = r.doorGlass = 0;
    return true;
  }

  blockRoadsterDoor(c, limit) {
    if (limit < ROADSTER_DOOR_NEEDED) {
      c.roadster.door = Math.max(c.door || 0, c.roadster.door);
      c.roadster.doorStop = limit;
      c.roadster.doorHold = .55;
    }
    this.doorMessage = "Driver’s door blocked";
    this.doorMessageUntil = this.clock + 1.7;
  }

  cancelRoadsterEntry(c, reason) {
    if (reason) {
      this.doorMessage = reason;
      this.doorMessageUntil = this.clock + 1.7;
    } else this.blockRoadsterDoor(c, c.door);
    c.door = c.doorWindow = 0;
    this.script = this.action = this.inside = null;
    this.put(this.at.x, this.under(this.at.x, this.at.z) + .02, this.at.z);
    this.shape.setEnabled(true);
  }
  leave(quick = false) {
    if (this.car.roadster && !quick) return this.leaveRoadster(this.car);
    const c = this.car, reach = c.width / 2 + .5;
    const dx = Math.cos(c.yaw), dz = -Math.sin(c.yaw);
    const clear = sign => this.physics.ray(c.pos.x, c.pos.y + .9, c.pos.z, dx * sign, 0, dz * sign, reach + .4, c.body) >= reach + .38 &&
      this.physics.ray(c.pos.x, c.pos.y + 1.55, c.pos.z, dx * sign, 0, dz * sign, reach + .4, c.body) >= reach + .38;
    const side = clear(1) ? reach : -reach;
    if (side < 0 && !quick && !clear(-1)) {
      this.exitBlockedUntil = this.clock + 1.4;
      return;
    }
    this.exitBlockedUntil = 0;
    c.driven = false; c.gas = c.turn = 0; c.hand = false; c.head = 0; this.car = null; this.target = c;
    c.doorSide = Math.sign(side);
    const out = () => { c.door = c.doorWindow = 0; const q = this.beside(c, side, .1); this.at.y = c.pos.y; this.put(q.x, this.under(q.x, q.z) + .02, q.z); this.shape.setEnabled(true); }; if (quick) { out(); return; }
    this.yaw = c.yaw + Math.PI + this.swing; this.pitch = -.1;
    this.dist = Math.min(this.dist ?? 3.3 * this.opt.far, 3.3 * this.opt.far);
    const q = this.beside(c, side * .3, -.05); this.at.set(q.x, c.pos.y - .3, q.z); this.face = c.yaw; this.act("car_get_out", 1.05); this.snd?.bump(.45);
    this.play([[.3, (k) => { c.door = ease(k); }], [.75, (k, dt) => { const e = ease(k), p = this.beside(c, side * (.3 + .7 * e), .1); this.at.set(p.x, c.pos.y - .3 + .3 * e, p.z); this.face = turnTo(this.face, c.yaw + Math.sign(side) * 1.2, dt * 6); }], [.25, (k) => { c.door = 1 - ease(k); }]], () => { out(); this.snd?.bump(.5); }); }

  leaveRoadster(c) {
    const r = c.roadster;
    const limit = r.doorLimit(1, c.door || 0, 1, this.body);
    if (r.phase !== r.target || !r.standClear(this.body) || limit < ROADSTER_DOOR_NEEDED) {
      this.blockRoadsterDoor(c, limit);
      return;
    }
    const [x, z] = ROADSTER_DOOR_STAND, [seatX, , seatZ] = ROADSTER.cockpit.driver;
    c.gas = c.turn = 0;
    c.stop = 1;
    this.target = c;
    r.door = r.doorStop = r.doorHold = r.doorGlass = 0;
    this.play([
      [.24, (t) => { c.doorWindow = ease(t); }],
      [.44, (t) => {
        c.door = r.doorLimit(1, c.door || 0, ease(t), this.body);
        if (t === 1 && (c.door < ROADSTER_DOOR_NEEDED || !r.standClear(this.body))) {
          this.blockRoadsterDoor(c, c.door);
          this.script = null;
          c.door = c.doorWindow = c.stop = 0;
        }
      }],
      [.82, (t, dt) => {
        if (this.car) {
          this.car = null; c.driven = false; c.hand = false; c.head = 0;
          this.yaw = c.yaw + Math.PI + this.swing; this.pitch = -.1; this.face = c.yaw;
          this.act("car_get_out", .82);
        }
        const e = ease(Math.min(1, t / .79)), q = this.beside(c, seatX + (x - seatX) * e, seatZ + (z - seatZ) * e);
        this.at.set(q.x, c.pos.y - .16 * (1 - ease(Math.max(0, (t - .62) / .38))), q.z);
        this.face = turnTo(this.face, c.yaw + 1.2, dt * 6);
      }],
      [.32, (t) => { c.door = r.doorLimit(1, c.door, Math.min(c.door, 1 - ease(t)), this.body); }],
      [.24, (t) => { c.doorWindow = 1 - ease(t); }],
    ], () => {
      r.door = c.door; c.door = c.doorWindow = 0;
      const q = this.beside(c, x, z);
      this.put(q.x, this.under(q.x, q.z) + .02, q.z);
      this.snd?.bump(.5);
    });
  }
  /** Height of the ground here, seen from hip height. */
  under(x, z) { const from = this.at.y + 1; return from - this.physics.ray(x, from, z, 0, -1, 0, 4, this.target?.body ?? this.body); }

  // ---- jumping, climbing
  leap() { if (this.script || this.car || this.climb()) return; if (!this.air && !this.swims && this.sink < .4) { this.jump = true; this.act("jump", .7); } }
  vaultClear(x, z, dx, dz, y, hang, contact, land, crest, ground) {
    const world = this.physics.world;
    const capsule = this.vaultShape ??= new RAPIER.Capsule(TALL / 2 - WIDE, WIDE);
    const pos = this.vaultPos ??= new THREE.Vector3();
    const rotation = this.vaultRot ??= new THREE.Quaternion();
    const clear = (from, base, to, top) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(to - from, top - base) / .12));
      for (let i = 0; i <= steps; i++) {
        const k = i / steps, d = from + (to - from) * k;
        pos.set(x + dx * d, base + (top - base) * k + TALL / 2, z + dz * d);
        if (world.intersectionWithShape(pos, rotation, capsule, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined, undefined, this.body)) return false;
      }
      return true;
    };
    return clear(0, y, hang, contact) && clear(hang, contact, hang, crest) &&
      clear(hang, crest, land, crest) && clear(land, crest, land, ground);
  }
  climb() {
    const inWater = this.swims, y = this.at.y - this.sink, f = this.on("forward") ? this.yaw + Math.PI : this.face, dx = Math.sin(f), dz = Math.cos(f), P = this.physics, limit = inWater ? 3.7 : 2.75, x = this.at.x, z = this.at.z; let near = 9; for (const h of [.4, .95, 1.6, 2.2, 3]) if (h < limit) near = Math.min(near, P.ray(x, y + h, z, dx, 0, dz, 1.1, this.body)); if (near > .95) return false;
    const top = (d) => { const from = y + limit + .35; return from - P.ray(x + dx * d, from, z + dz * d, 0, -1, 0, limit + 3, this.body); }, edge = near + .05, high = top(edge), h = high - y; if (h < .32 || h > limit) return false;
    let land = edge + .25, ground = high; for (const d of [.35, .6, .9, 1.25, 1.7]) { const g = top(edge + d); if (g > high + .3) break; land = edge + d; ground = g; if (g < high - .4 && d >= .6) break; }
    const up = h > 1.35;
    const name = inWater ? "climb_out_of_water" : up ? "climb_high" : "vault_low";
    const clip = HERO_ACTIONS[name], contact = Math.max(y, high - (up ? 1.45 : .94));
    const hang = Math.max(0, near - WIDE - .04), crest = high + .12, landing = ground + .025;
    if (ground < y - 2.5 || !this.vaultClear(x, z, dx, dz, y + .025, hang, contact + .025, land, crest, landing)) return false;
    const approach = .16 + hang * .26 + (contact - y) * .2;
    const pull = (crest - contact) * (up ? .38 : .25);
    const cross = Math.max(.23, (land - hang) * .29);
    const settle = Math.max(.15, Math.sqrt(2 * (crest - landing) / 14.7));
    const above = clip.duration * .55, across = clip.duration * .8;
    this.act(name, approach + pull + cross + settle + .12, [x + dx * edge, high, z + dz * edge]);
    const action = this.action;
    const go = (d, height, elapsed) => {
      this.at.set(x + dx * d, height, z + dz * d);
      action.elapsed = elapsed;
    };
    this.sink = 0; this.swims = false; this.face = f;
    this.play([
      [approach, (k) => go(hang * ease(k), y + (contact - y) * ease(k), clip.contact * k)],
      [pull, (k) => go(hang, contact + (crest - contact) * ease(k), clip.contact + (above - clip.contact) * k)],
      [cross, (k) => go(hang + (land - hang) * ease(k), crest, above + (across - above) * k)],
      [settle, (k) => {
        action.landing = landing;
        go(land, crest + (landing - crest) * k * k, across + (clip.duration - across) * k);
      }],
    ], () => {
      this.put(x + dx * land, landing, z + dz * land);
      if (this.action === action) this.action = null;
      this.air = false;
      this.drop = undefined;
    });
    return true;
  }

  // ---- fighting
  punch(visualOnly = false, kick = false) {
    if (this.script || this.car || this.swims || this.air || this.pinned || this.health <= 0 || this.frozen ||
        this.action?.name === "hit_front" || this.action?.name === "hit_back") return;
    if (this.blow > 0) {
      if (!visualOnly && this.blow < .2) this.queuedStrike = kick ? 2 : 1;
      return;
    }
    this.queuedStrike = 0;
    this.guarding = false;
    this.face = this.yaw + Math.PI;
    const target = visualOnly ? null : this.crowd?.targetInReach?.(this, 1.78);
    this.strikeTarget = target;
    this.stepBudget = .38;
    if (target) this.face = Math.atan2(target.p.x-this.at.x, target.p.z-this.at.z);
    const distance = target ? Math.hypot(target.p.x-this.at.x, target.p.z-this.at.z) : 0;
    const follow = this.clock - (this.lastBlow ?? -9) < 1.15;
    const roll = Math.random();
    const rushing = Math.hypot(this.vel?.x ?? 0, this.vel?.z ?? 0) > 3;
    // A short jab cannot reach the outer edge. Avoid big windups when hurt.
    if (distance >= 1.29 || (distance > 1.02 && this.health > 35 && roll < (rushing ? .58 : .19))) kick = true;
    const heavy = !kick && target && this.health > 35 && this.previousStrike !== "punch_heavy"
      && roll > (target.flinch > 0 || target.stagger > 0 || follow ? .56 : .83);
    let left = Math.random() < .5;
    if (follow && this.previousStrike === "punch_left") left = false;
    if (follow && this.previousStrike === "punch_right") left = true;
    const name = kick ? "kick" : heavy ? "punch_heavy" : left ? "punch_left" : "punch_right";
    this.previousStrike = name;
    this.lastBlow = this.clock;
    const clip = HERO_ACTIONS[name];
    this.blow = clip.duration;
    this.strikeIn = visualOnly ? 0 : clip.contact;
    this.strikePower = kick ? 38 : heavy ? 45 : 24;
    this.strikeReach = kick ? 1.78 : 1.4;
    this.act(name, this.blow);
    if (target) {
      this.contactPoint ??= [0,0,0];
      this.trackStrike(target.p);
    }
  }

  trackStrike(p) {
    this.face = Math.atan2(p.x-this.at.x, p.z-this.at.z);
    const point = this.contactPoint;
    point[0] = p.x; point[1] = p.y; point[2] = p.z;
    this.action.target = point;
  }

  advanceStrike(dt) {
    if (this.blow <= 0) return;
    this.blow = Math.max(0, this.blow - dt);
    if (this.strikeIn > 0 && this.strikeTarget && this.action) {
      const p = this.strikeTarget.p;
      const yaw = Math.atan2(p.x-this.at.x, p.z-this.at.z);
      const turn = Math.abs(Math.atan2(Math.sin(yaw-this.face),Math.cos(yaw-this.face)));
      if (turn < .85 && Math.hypot(p.x-this.at.x,p.z-this.at.z) <= this.strikeReach) this.trackStrike(p);
    }
    if (this.strikeIn > 0 && (this.strikeIn -= dt) <= 0 && !this.script && !this.car && !this.swims && !this.air) {
      const reach = this.action?.name === "kick" ? 1.58 : 1.02;
      const hit = this.crowd?.strike(this, this.strikePower, reach, this.strikeTarget);
      if (!hit && this.action) this.action.target = undefined;
    }
    if (!this.blow && this.queuedStrike) this.punch(false, this.queuedStrike === 2);
  }

  hurt(n, dx = 0, dz = 0, cause = "Injury", source = null) { if (this.health <= 0) return; const absorbed = Math.min(this.armour ?? 0, n); this.armour = (this.armour ?? 0) - absorbed; this.health = Math.max(0, this.health - n + absorbed);
    const p = source?.p ?? source;
    if (p) {
      const from = this.damageFrom ??= {};
      from.x = p.x; from.z = p.z; from.until = this.clock + .8;
    }
    if (this.health === 0) {
      const distance = p ? Math.round(Math.hypot(p.x-this.at.x,p.z-this.at.z)) : 0;
      this.fatalHit = { cause, source, x:p?.x, y:p?.y, z:p?.z, distance };
    }
    this.blow = this.queuedStrike = this.strikeIn = 0; this.guarding = false; this.hurtAt = this.clock;
    this.vel.x += dx * 2; this.vel.z += dz * 2; this.snd?.bump(.5);
    const fromBehind = p && (p.x - this.at.x) * Math.sin(this.face) + (p.z - this.at.z) * Math.cos(this.face) < 0;
    this.act(fromBehind ? "hit_back" : "hit_front", .44);
  }

  step(dt) { // fixed rate
    if (this.room) return this.room.step(dt);
    if (this.frozen) return;
    if (this.pinned) {
      if (this.action) this.action.t = Math.min(this.action.secs,this.action.t+dt);
      return;
    }
    const keys = this.keys, axis = keys.axis();
    this.guarding = !!this.guardInput && !this.blow && !this.action && !this.car && !this.script &&
      !this.air && !this.swims && this.health > 0 && Math.hypot(axis.x, axis.y) < .15 &&
      Math.hypot(this.vel.x, this.vel.z) < .6;
    if (this.guarding) this.face = this.yaw + Math.PI;
    if (keys.pressed("vehicle") && !this.blow) this.use();
    if (keys.pressed("camera")) { this.eyes = !this.eyes; this.onChangeCamera?.(); }
    if (this.car) {
      this.driveCameraInput();
      if (keys.pressed("lamps")) this.car.head = this.car.head ? 0 : 1;
      if (keys.pressed("horn")) this.onHorn?.();
      if (this.car.roadster && !this.script && keys.pressed("roof") && !this.car.damage?.exploded) {
        const c = this.car;
        if (!c.roadster.toggle(c.roadSpeed, this.body)) {
          this.roofMessage = c.roadSpeed > ROOF_SPEED_LIMIT ? "Stop to move the roof" : "Roof blocked";
          this.roofMessageUntil = this.clock + 1.7;
        } else {
          this.roofMessageUntil = 0;
          this.snd?.bump(.25);
        }
      }
    } else {
      if (keys.pressed("jump") && !this.blow) this.leap();
      if (keys.pressed("interact")) this.onInteract?.();
    }
    this.lookBy(axis.lookX * dt * 2, axis.lookY * dt);
    this.clock += dt; if (this.action && (this.action.t += dt) > this.action.secs) this.action = null; if (this.health > 0 && this.health < 100 && this.clock - this.hurtAt > 7) this.health = Math.min(100, this.health + dt * 9);
    this.advanceStrike(dt);
    if (this.script) { this.scripted(dt); return; }
    const f = axis.y, s = axis.x, next = this.goal ??= { x: 0, y: 0, z: 0 }, p = this.body.translation();
    if (this.car) { const c = this.car, q = c.body.translation();
      const panelsMoving = c.roadster && (c.roadster.phase !== c.roadster.target || c.roadster.door > .04);
      c.gas = panelsMoving ? 0 : axis.y; c.turn = -axis.x; c.hand = !!this.on("handbrake");
      if (c.roadster) c.stop = panelsMoving ? 1 : 0;
      this.at.set(q.x, q.y, q.z); next.x = q.x; next.y = q.y + 1; next.z = q.z; this.body.setNextKinematicTranslation(next); if (c.wet > 1.6) { this.leave(true); this.put(q.x, Math.max(-2.6, q.y + 1), q.z + 1.2); } return; }
    const feet = p.y - TALL / 2, w = waterAt(p.x, p.z), moving = f || s, run = !this.weaponAim && this.on("run") && moving, deep = w.river ? (feet < w.level + .1 ? 9 : 0) : feet < w.level + .4 ? w.depth : 0; this.running = run ? this.running + dt : 0; this.swims = deep > 1.15;
    let speed = this.on("sneak") ? .8 : run ? RUN + (SPRINT - RUN) * Math.max(0, Math.min(1, (this.running - 1.6) / 1.5)) : WALK; if (this.blow > 0) speed *= .25; if (deep) speed = this.swims ? (run ? 1.7 : 1) : speed * Math.max(.4, 1 - deep * .5);
    if (!deep && !this.air) speed *= 1 - .36 * this.injury();
    const l = Math.max(1, Math.hypot(f, s)), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), tx = (-sy * f + cy * s) / l * speed, tz = (-cy * f - sy * s) / l * speed, k = Math.min(1, dt * (this.air ? 1.2 : this.swims ? 2.2 : moving ? (run ? 4.5 : 7) : 9)); this.vel.x += (tx - this.vel.x) * k; this.vel.z += (tz - this.vel.z) * k;
    // A short planted step closes the last gap through the normal collision
    // controller. Never drag the player after a fleeing target or against input.
    if (this.strikeTarget && this.strikeIn > 0 && !moving && !deep && !this.air && this.stepBudget > 0) {
      const q = this.strikeTarget.p;
      const gap = Math.hypot(q.x-p.x, q.z-p.z);
      if (!q.off && !q.hidden && gap <= this.strikeReach) {
        const step = Math.min(this.stepBudget, dt*1.65, Math.max(0, gap - (this.action?.name === "kick" ? 1.18 : .87)));
        this.vel.x = Math.sin(this.face)*step/dt;
        this.vel.z = Math.cos(this.face)*step/dt;
        this.stepBudget -= step;
      }
    }
    const down = this.walk.computedGrounded(); this.sink += ((w.river ? 0 : Math.min(FLOAT, deep)) - this.sink) * Math.min(1, dt * 4);
    if (w.river && deep) { this.fall += ((w.level - FLOAT - feet) * 3 - this.fall) * Math.min(1, dt * 3); this.drop = undefined; } else if (this.jump) { this.fall = 4.7; this.jump = false; } else if (down) { if (this.air) { const drop = (this.drop ?? feet) - feet; if (drop > 3.2) this.hurt((drop - 3) * 22,0,0,"Fall from height"); if (drop > 1.8) { this.act("land_hard", .5); this.vel.multiplyScalar(.2); } } this.drop = undefined; this.fall = -1; } else { this.fall -= 9.81 * 1.5 * dt; this.drop = Math.max(this.drop ?? feet, feet); }
    this.air = !down && !deep; next.x = this.vel.x * dt; next.y = this.fall * dt; next.z = this.vel.z * dt;
    // Crowd sensors report contact without becoming physical blocks in the doorway.
    this.walk.computeColliderMovement(this.shape, next, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS); const m = this.walk.computedMovement(); if (this.fall > 0 && m.y < this.fall * dt * .5 && !deep) this.fall = 0; this.travelX = m.x / dt; this.travelZ = m.z / dt; this.vel.x += (this.travelX - this.vel.x) * .3; this.vel.z += (this.travelZ - this.vel.z) * .3; if (p.y < -12) { this.put(...this.home); return; }
    next.x = p.x + m.x; next.y = p.y + m.y; next.z = p.z + m.z; this.at.set(next.x, next.y - TALL / 2, next.z); this.body.setNextKinematicTranslation(next);
    if (this.weaponAim) this.face = this.yaw + Math.PI;
    else if (Math.hypot(m.x, m.z) > .17 * dt && !(this.blow > 0)) this.face = turnTo(this.face, Math.atan2(m.x, m.z), dt * (run ? 7 : 8.5));
  }

  driveCameraInput() {
    const keys = this.keys, car = this.car;
    const overturned = needsRighting(car.track.b.q);
    // On the shared binding, the car's orientation decides which edge is consumed.
    const recover = overturned && keys.pressed("rightCar");
    const cinematic = keys.pressed("driveCinema");
    const right = recover || keys.pressed("rightCar");
    if (right && !this.script && !car.damage?.exploded) {
      this.upright();
      this.onRightCar?.();
    } else if (cinematic && !overturned) this.onDriveCinema?.();
  }

  injury() {
    const severity = Math.max(0, Math.min(1, (86 - this.health) / 60));
    const recent = Math.max(0, 1 - (this.clock - this.hurtAt) / 3);
    return Math.max(severity, recent * .54);
  }

  // Hold one visible subject for a beat, then give attention back to the route.
  notice(frame, speed) {
    if (speed < .35 || speed > 3 || frame.armed || frame.action || this.script || this.air || this.swims || !this.crowd) {
      this.glance = null;
      return;
    }
    const sx = Math.sin(this.face), sz = Math.cos(this.face);
    if (this.clock >= this.noticeAt) {
      let best = 7, subject = null, height = 0;
      const people = this.crowd.list, cars = this.garage.cars;
      for (let i = 0; i < people.length + cars.length; i++) {
        const car = i >= people.length;
        const actor = car ? cars[i-people.length] : people[i];
        const target = car ? actor.pos : actor.p;
        if (!target || target.off || target.hidden || actor.off || actor.down > 0) continue;
        const dx = target.x - frame.x, dz = target.z - frame.z, d = Math.hypot(dx,dz);
        const score = d + (car && Math.abs(actor.v) < .6 ? 1.8 : 0);
        if (score >= best || d < .9 || dx*sx + dz*sz < d*.28) continue;
        const h = car ? 1 : 1.55, dy = target.y + h - frame.y - 1.6;
        const length = Math.hypot(d,dy);
        if (this.physics.ray(frame.x,frame.y+1.6,frame.z,dx/length,dy/length,dz/length,length,this.body) < length - (car ? 2.4 : .25)) continue;
        best = score; subject = target; height = h;
      }
      this.glance = subject;
      this.glanceHeight = height;
      this.glanceEnd = this.clock + 1.05;
      this.noticeAt = this.clock + (subject ? 3.7 : .42);
    }
    const target = this.glance;
    if (!target) return;
    if (this.clock > this.glanceEnd || target.hidden || target.off ||
        (target.x-frame.x)*sx + (target.z-frame.z)*sz < -.2) {
      this.glance = null;
      return;
    }
    frame.look.x = target.x;
    frame.look.y = target.y + this.glanceHeight;
    frame.look.z = target.z;
  }

  footfall(foot, x, y, z, speed) {
    if (this.frozen || this.pinned || this.script || this.swims || this.air || this.fall > 0 || this.health <= 0) return;
    const inside = this.interiorAt?.(x, y, z);
    this.snd?.step(inside ? "pavement" : footSurface(x, y, z), !inside && this.damp, foot, speed);
  }

  /** The simple figure uses the nearest available clip when the hero rig is absent. */
  pose(dt, p, go) { const m = this.me; if (!m) return; if (this.hero) { const h = this.hero, F = this.shown ??= { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true, wantYaw: 0, look: { x: 0, y: 0, z: 0 }, action: null }, A = this.acts ??= { name: "swim_idle", elapsed: 0, target: undefined, steering: 0 }, a = this.action, cam = this.camera, e = cam.matrixWorld.elements; m.off = true; m.x = p.x; m.y = p.y; m.z = p.z; h.hidden = this.zoom > 1 || (!!this.eyes && !this.pinned) || !!this.car || !!this.inside; if (this.car || this.inside) { h.resetTravel(); return; } if (!h.hidden) h.setMid(cam.position.distanceToSquared(p) > 144);
      F.followPosition = !this.script && !this.pinned; F.footfall ??= this.footfall.bind(this);
      F.x = p.x; F.y = p.y - TALL / 2 - this.sink; F.z = p.z; F.yaw = F.wantYaw = this.face; F.vx = this.car || this.pinned || (this.script && a) ? 0 : this.travelX ?? 0; F.vz = this.car || this.pinned || (this.script && a) ? 0 : this.travelZ ?? 0; F.grounded = (!this.air && this.fall <= 0) || !!this.script; F.look.x = cam.position.x - e[8] * 30; F.look.y = cam.position.y - e[9] * 30; F.look.z = cam.position.z - e[10] * 30; F.action = null; const clip = a && HERO_ACTIONS[a.name];
      if (clip) { A.name = a.name; A.elapsed = a.elapsed ?? Math.min(1, a.t / a.secs) * clip.duration; A.landing = a.landing; A.target = a.target ? (this.hand ??= { x: 0, y: 0, z: 0 }, this.hand.x = a.target[0], this.hand.y = a.target[1], this.hand.z = a.target[2], this.hand) : undefined; F.action = A; } else if (this.swims) { const run = this.on("run"); A.name = go < .3 ? "swim_idle" : run ? "swim_fast" : "swim_forward"; this.stroke = ((this.stroke ?? 0) + dt) % 60; A.elapsed = this.stroke % HERO_ACTIONS[A.name].duration; A.target = A.landing = undefined; F.action = A; } else if (this.air && this.drop - (p.y - TALL / 2) > 1.2) { A.name = "fall"; A.elapsed = this.clock % 1.15; A.target = A.landing = undefined; F.action = A; } else if (this.guarding) { A.name = "block"; A.elapsed = this.clock; A.target = A.landing = undefined; F.action = A; }
      A.crownLimit = undefined;
      const c = this.target;
      if (F.action && c?.roadster && c.roadster.phase < .25 && (A.name === "car_get_in" || A.name === "car_get_out")) {
        const side = (p.x - c.pos.x) * Math.cos(c.yaw) - (p.z - c.pos.z) * Math.sin(c.yaw);
        const mix = ease(Math.min(1, Math.max(0, (1.08 - side) / .27)));
        if (mix > 0) A.crownLimit = c.pos.y + ROADSTER.cockpit.roof - .045 + (1 - mix) * .57;
      }
      F.weaponGrip = this.weaponGrip; F.armed = !!this.weaponAim || this.weaponRecoil > .002; F.aimPitch = this.weaponAim ? this.pitch : undefined; F.aimSupport = this.aimSupport; F.injury = this.injury(); this.notice(F, go); h.update(dt, F); return; } m.hidden = !!this.eyes || !!this.car || !!this.inside; m.x = p.x; m.y = p.y - TALL / 2 - this.sink; m.z = p.z; m.yaw = turnTo(m.yaw, this.face, dt * 16); const c = m.kind.clips; if (this.swims) m.play(go > .3 ? "walk_slow_m" : "idle_2", .7); else if (this.air && this.fall > .5) m.play("sprint", .15, true); else if (go < .2) m.play("idle_1"); else { const w = go <= WALK + .02 ? "walk_slow_m" : go < 2.4 ? "walk_hurried_m" : go < 3.9 ? "run" : "sprint"; m.play(w, gaitRate(go, c[w].speed, .35, 1.4), true); } }

  roadsterDriver(dt, c) {
    const h = this.hero;
    if (!h || c.damage?.exploded) return this.pose(dt, c.pos, 0);
    const f = this.driverFrame ??= {
      x: 0, y: 0, z: 0, yaw: 0, wantYaw: 0, vx: 0, vz: 0, grounded: true,
      action: { name: "car_drive", elapsed: 0, target: new THREE.Vector3(),
        steering: 0, wheelTilt: STEERING_TILT, wheelRadius: STEERING_RADIUS,
        seatHeight: 0, pedals: [new THREE.Vector3(), new THREE.Vector3()] },
    };
    const [x, hip, z] = ROADSTER.cockpit.driver, [wx, wy, wz] = ROADSTER.cockpit.steering;
    const yaw = c.yaw, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const base = -.15, a = f.action;
    f.x = c.pos.x + cos * x + sin * z; f.y = c.pos.y + base; f.z = c.pos.z - sin * x + cos * z;
    f.yaw = f.wantYaw = yaw;
    a.elapsed = this.clock % HERO_ACTIONS.car_drive.duration;
    a.seatHeight = c.pos.y + hip - (h.vera ? 0 : ROADSTER.cockpit.tallDriverDrop);
    a.steering = steeringRotation(c.steer);
    a.target.set(c.pos.x + cos * wx + sin * wz, c.pos.y + wy, c.pos.z - sin * wx + cos * wz);
    const [px, py, pz] = ROADSTER.cockpit.pedals;
    const left = px + .15, brake = c.brakeLight > .5;
    const right = px + (brake ? .08 : -.10);
    const pedal = pz - .145 + (brake ? .012 : c.driveLoad * .013);
    a.pedals[0].set(c.pos.x + cos * left + sin * (pz - .28), c.pos.y + py - .034, c.pos.z - sin * left + cos * (pz - .28));
    a.pedals[1].set(c.pos.x + cos * right + sin * pedal, c.pos.y + py, c.pos.z - sin * right + cos * pedal);
    h.hidden = false;
    h.setMid(false);
    h.update(dt, f);
    h.root.position.set(x, base, z).applyMatrix4(c.matrix);
    h.root.quaternion.copy(c.quat);
  }

  driveView(dt, back) {
    const c = this.car, cam = this.camera, speed = Math.abs(c.v);
    const reach = (c.length * .5 + 3.1 + speed * .035) * this.opt.driveFar;
    const up = Math.max(1.35, c.height * 1.02) + .25;
    const release = Math.max(0, dt - this.rest);
    this.rest = Math.max(0, this.rest - dt);
    const decay = Math.exp(-release * 3);
    this.swing *= decay;
    this.lift *= decay;

    const velocity = c.body.linvel(), sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    const forward = velocity.x * sin + velocity.z * cos;
    const sideways = velocity.x * cos - velocity.z * sin;
    const weight = ease(Math.max(0, Math.min(1, (forward - 3) / 2)));
    const turn = Math.atan2(sideways, forward);
    const angle = c.yaw + Math.max(-.5, Math.min(.5, turn)) * .55 * weight + this.swing + back;
    const sx = Math.sin(angle), sz = Math.cos(angle);
    const x = c.pos.x, y = c.pos.y + up * .8, z = c.pos.z;
    this.aim.set(x - sx * reach, Math.max(c.pos.y + .5, y + (.16 + this.lift) * reach), z - sz * reach);
    if (back !== this.was || cam.position.distanceToSquared(this.aim) > 196) cam.position.copy(this.aim);
    else cam.position.lerp(this.aim, 1 - Math.exp(-dt * 9));

    // A corner can occlude the smoothed position even when the target is visible.
    const dx = cam.position.x - x, dy = cam.position.y - y, dz = cam.position.z - z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance > .001) {
      const hit = this.physics.ray(x, y, z, dx / distance, dy / distance, dz / distance, distance + CAMERA_CLEARANCE, c.body);
      if (hit < distance + CAMERA_CLEARANCE) {
        const fraction = Math.max(0, hit - CAMERA_CLEARANCE) / distance;
        cam.position.set(x + dx * fraction, y + dy * fraction, z + dz * fraction);
      }
    }
    this.was = back;
    this.look.set(x + sx * 2.5, c.pos.y + up * .72 - this.lift * .8, z + sz * 2.5);
    cam.lookAt(this.look);
    this.lens(this.opt.fov - 2 + Math.min(18, speed * .4) * this.opt.sway, 1 - Math.exp(-dt * 4));
    if (c.roadster) {
      this.roadsterDriver(dt, c);
      const r = c.roadster;
      if (this.doorMessageUntil > this.clock) this.say(this.doorMessage, "vehicle");
      else if (this.roofMessageUntil > this.clock) this.say(this.roofMessage, "roof");
      else if (r.blocked) this.say("Roof blocked · reverse roof", "roof");
      else if (r.phase !== r.target) this.say(r.target ? "Opening roof" : "Closing roof", "roof");
      else if (c.roadSpeed <= ROOF_SPEED_LIMIT) this.say(r.target ? "Close roof" : "Open roof", "roof");
      else this.say(c.roadSpeed < CAR_EXIT_SPEED ? "Get out" : "", "vehicle");
    } else {
      this.pose(dt, c.pos, 0);
      this.say(this.exitBlockedUntil > this.clock ? "Exit blocked" : c.roadSpeed < CAR_EXIT_SPEED ? "Get out" : "", "vehicle");
    }
  }

  frame(dt, now) { // every drawn frame
    const cam = this.camera, back_ = this.on("lookBack") ? Math.PI : 0;
    if (this.snd) {
      const p = this.car?.pos ?? this.at;
      const sheltered = this.car ? this.car.roadster?.phase < .6 || !this.car.roadster : this.interiorAt?.(p.x, p.y, p.z);
      const pan = cam.matrixWorld.elements[2] * Math.sign(QUAY - p.z);
      this.snd.set(this.car, now / 1000, Math.abs(QUAY - p.z), sheltered, pan);
    }
    if (this.car) { this.driveView(dt, back_); return; }
    const p = this.seen ??= new THREE.Vector3(); this.physics.pose(this.track, p, this.q); const go = Math.hypot(this.travelX ?? 0, this.travelZ ?? 0), yaw = this.yaw + back_; this.bob += dt * (3.4 + go * 1.25) * (this.air ? 0 : 1);
    if (this.inside?.roadster) { this.inside.pose(); this.roadsterDriver(dt, this.inside); }
    else this.pose(dt, p, go);
    const c = this.script || this.swims ? null : this.nearest(); if (this.room || this.script) this.say("");
    else if (this.swims) this.say("Climb out", "jump");
    else if (this.doorMessageUntil > this.clock) this.say(this.doorMessage, "vehicle");
    else if (this.interactHint?.()) this.say(this.interactHint(), "interact");
    else if (c && Math.abs(c.v) < 5) this.say(c.ai ? "Take the car" : "Get in", "vehicle");
    else this.say("");
    const low = p.y - TALL / 2 - this.sink;
    if (this.zoom > 1) {
      cam.position.set(p.x,low+EYE,p.z);
      cam.rotation.set(this.pitch + (this.weaponRecoil ?? 0),yaw,0,"YXZ");
      const fov = 360 / Math.PI * Math.atan(Math.tan(46 * Math.PI / 360) / this.zoom);
      this.lens(fov, 1 - Math.exp(-dt * 23));
      this.dist = .35;
      return;
    }
    if (this.eyes && !this.pinned) { const amp = Math.min(1, go / 2) * (go > 4 ? .042 : .018) * this.opt.sway; cam.position.set(p.x + Math.cos(this.bob) * amp * .5 * Math.cos(yaw), low + EYE + Math.sin(this.bob * 2) * amp, p.z - Math.cos(this.bob) * amp * .5 * Math.sin(yaw)); cam.rotation.set(this.pitch, yaw, 0, "YXZ"); this.lens(this.opt.fov + 4, Math.min(1, dt * 6)); return; }
    // straight behind him and a little above, never inside a wall
    const pitch = this.pitch + (this.weaponRecoil ?? 0), shoulder = this.weaponAim ? .43 : SHOULDER; const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = -Math.sin(pitch), dz = Math.cos(yaw) * cp, rx = Math.cos(yaw) * shoulder, rz = -Math.sin(yaw) * shoulder, hy = low + 1.62, want = this.weaponAim ? 1.36 : (3.3 + Math.max(0, go - 4) * .15) * this.opt.far, free = this.physics.ray(p.x + rx, hy, p.z + rz, dx, dy, dz, want + .25, this.script && this.target ? this.target.body : this.body) - .25; this.dist = free < (this.dist ?? want) ? free : (this.dist ?? want) + (Math.min(want, free) - (this.dist ?? want)) * Math.min(1, dt * 4); const t = Math.max(0, this.dist), floor = this.swims || this.sink > .2 ? low + FLOAT + .25 : low + .25; this.up = (this.up ?? hy) + (hy - (this.up ?? hy)) * Math.min(1, dt * 14); cam.position.set(p.x + rx + dx * t, Math.max(floor, this.up + .12 + dy * t), p.z + rz + dz * t); cam.rotation.set(pitch, yaw, 0, "YXZ"); this.lens(this.weaponAim ? 46 : this.opt.fov + Math.max(0, go - 3.5) * 1.8 * this.opt.sway, Math.min(1, dt * 5)); }

  /** For saving. A car is saved by kind and place. */
  save() { const c = this.car; return { at: this.at.toArray().map((v) => +v.toFixed(2)), yaw: this.yaw, health: this.health, car: c ? { kind: c.name, at: [c.pos.x, c.pos.y, c.pos.z], yaw: c.yaw, ...(c.roadster && { roofOpen: c.roadster.phase === 1 }) } : null }; }
  load(s) { if (!s?.at?.every(Number.isFinite) || s.at[1] < -1.5 || s.at[1] > 40) return false; this.health = Math.max(20, s.health || 100); this.put(s.at[0], Math.max(.1, s.at[1]) + .1, s.at[2]); this.yaw = s.yaw || 0; this.pitch = -.08; this.face = this.yaw + Math.PI; if (this.me) this.me.yaw = this.face; if (s.car) { const c = this.garage.cars.find((q) => q.name === s.car.kind && !q.ai); if (c) { c.move(s.car.at[0], Math.max(0, s.car.at[1]), s.car.at[2], s.car.yaw); c.pos.set(...s.car.at); c.yaw = s.car.yaw; if (c.roadster) c.roadster.phase = c.roadster.target = s.car.roofOpen === true ? 1 : 0; const w = this.beside(c, c.width / 2 + .8, 0); this.put(w.x, .2, w.z); } } return true; }
}
