// @ts-nocheck
import { Dog } from "./dog.ts";
import { AirUnit } from "./air-unit.ts";
import { followingSpeed } from "./spacing.ts";
import * as THREE from "three/webgpu";
import { ARMS, Arms, ArmsSound, firearmGrip, magnification, shotSpread, weaponModels } from "./arms.ts";
import { BREAK, StreetBreaks, streetKind } from "./break.ts";
import { lay, plan, station } from "./city.ts";
import { Damage, DamageInstances, damageMaterial } from "./damage.ts";
import { ECONOMY, Economy } from "./economy.ts";
import { gaitRate } from "./gait.ts";
import { available, StreetIncidents } from "./incidents.ts";
import { InteractionFx } from "./interaction-fx.ts";
import { RAPIER } from "./physics.ts";
import { launcherKit } from "./launcher.ts";
import { NightPickup } from "./night-pickup.ts";
import { Police, POLICE } from "./police.ts";

const packs = {ammo:["pistol",24,"Pistol"], rifleAmmo:["rifle",40,"Rifle"], shells:["shotgun",12,"Shotgun"], smgAmmo:["smg",48,"SMG"]};
const weapons = Object.keys(ARMS.weapons);
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const footAngles = [0, .6, -.6, 1.2, -1.2, 1.65, -1.65];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function playControls(game) {
  return {
    inputContext: () => game.player?.car ? "drive" : "foot",
    weapons: {
      items: () => game.play?.wheel ?? [],
      active: () => weapons.indexOf(game.play?.arms.state.selected),
      routeShop: () => game.play?.routeShop(),
      equip: (slot) => game.mode==="story" && game.play?.equip(weapons[slot]),
      timeScale: (scale) => {
        if (!game.play) return;
        game.play.selecting = scale < 1;
        game.play.scale = game.mode === "online" ? 1 : scale;
      },
    },
    shop: (action, id) => game.play?.shop(action, id),
    closeShop: () => { if (game.play) game.play.shopSession = undefined; },
  };
}

export class Play {
  static async load(parts) {
    const play = new Play(parts);
    await play.preparePolice();
    play.prepareCars();
    parts.physics.before.push(play.before);
    parts.physics.after.push(play.after);
    return play;
  }

  scale = 1;
  selecting = false;
  officers = [];
  patrols = [];
  lanes = [];
  witnesses = [];
  actors = new Map();
  contacts = new Map();
  contactRows = [];
  policeBodies = new Map();
  economy = new Economy();
  point = new THREE.Vector3();
  hand = new THREE.Vector3();
  rotation = new THREE.Matrix4();
  frustum = new THREE.Frustum();
  bounds = new THREE.Sphere(new THREE.Vector3(), 3);
  input = { enabled: false, fire: false, tap: false, aim: false, reload: false };
  suspect = { x: 0, y: 0, z: 0, speed: 0, health: 100, inCar: false };
  ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  wheel = weapons.map((key) => ({ name: ARMS.weapons[key][0], available: false }));

  constructor(parts) {
    Object.assign(this, parts);
    const { physics, scene, player, crowd, voices, ui } = parts;
    this.fx = new InteractionFx(scene);
    this.street = new StreetBreaks(physics.world, this.fx.street);
    this.damage = new Damage({
      blast: (car, x, y, z) => this.vehicleBlast(car, x, y, z),
      effect: (kind, car, x, y, z) => {
        this.fx.car(kind, car, x, y, z);
        if (kind === "glass" || kind === "explosion") this.vehicleAudio(kind, x, y, z, 1);
      },
      impact: (_car, x, y, z, strength) => this.vehicleAudio(strength < .2 ? "scrape" : "impact", x, y, z, strength),
      panel: (car, part) => car.shedFascia?.(part),
      driver: (car, action, restoring) => {
        if (car === player.car) return;
        if (action === "flee" && car.ai) {
          if (restoring) this.people.clearCabin(car);
          else if (!car.damage.exploded) {
            this.eject(car);
            if (car.name === "bus" || car.name === "schoolbus") this.eject(car, true);
          }
          car.ai = null;
          car.driven = false;
        }
        car.gas = 0; car.stop = 1;
      },
    });
    this.events = physics.events = new RAPIER.EventQueue(true);
    this.arms = new Arms(physics.world, {
      hit: this.weaponHit,
      effect: (effect, weapon, x, y, z, dx, dy, dz, surface, distance) => {
        this.fx.arms(effect, weapon, x, y, z, dx, dy, dz, surface, distance);
        if (effect === "muzzle" || effect === "swing" || effect === "shatter") this.armsSound?.play(effect === "shatter" ? "bottle" : weapon);
        if (effect === "swing") player.punch(true);
      },
      fired: (weapon, x, y, z) => {
        if (ARMS.weapons[weapon][1]) this.report("discharge", x, y, z);
      },
    });
    this.input.owner = player.body;
    this.arms.give("pistol", 36);
    this.arms.give("rifle", 40);
    this.grant=this.grant.bind(this);
    this.equip("fists");
    this.air=new AirUnit(scene);
    this.police = new Police({
      aerialSight: target=>{
        const p=this.air.root.position;
        return this.air.active && Math.hypot(p.x-target.x,p.z-target.z)<42 &&
          this.sight(p.x,p.y,p.z,target.x,target.y+.85,target.z);
      },
      witnesses: this.witnesses,
      lineOfSight: this.sight,
      spawn: this.spawn,
      release: this.release,
      move: (officer, mode, x, z, speed) => {
        officer.mode = mode; officer.tx = x; officer.tz = z; officer.speed = speed;
      },
      exit: this.exit,
      aim: (o, gun) => {
        o.gun = gun;
        o.p.play(gun === "pistol" ? "sidearm" : "aim");
        o.p.yaw = Math.atan2(player.at.x-o.x,player.at.z-o.z);
      },
      shoot: (o,x,y,z,amount,gun) => this.fireOfficer(o,x,y,z,amount,gun),
      canReport: w => w.officer || !w.walker || !(w.walker.down > 0 || w.walker.p.off || w.walker.p.aboard || w.walker.p.hidden || w.walker.fight > 0),
      report: (w) => { this.caller = w.walker; },
      charge: (amount) => this.economy.charge(amount),
      restraint: (o, seconds) => {
        if (!o) {
          if (player.pinned) player.act("get_up", 1.64);
          player.pinned = false;
          return false;
        }
        if (seconds >= POLICE.grabSeconds && !player.pinned) {
          player.pinned = true;
          // Land alongside the officer so the wrists stay within reach.
          player.face = Math.atan2(o.x-player.at.x,o.z-player.at.z) + 1.88;
          player.vel.set(0,0,0);
          player.act("restrained", POLICE.arrestSeconds-POLICE.grabSeconds);
        }
        o.p.play(seconds < POLICE.grabSeconds ? "react_angry" : "sit", .65);
        o.p.yaw = Math.atan2(player.at.x-o.x,player.at.z-o.z);
        o.p.tilt = -Math.min(.55,seconds*.39);
        return player.pinned && player.action?.name === "restrained" &&
          player.action.t >= POLICE.cuffSeconds;
      },
      respawn: (place, result) => this.outcome(result === "busted" ? "arrested" : "down", () => this.restart(place)),
    });
    for (const w of crowd.list) this.addCivilian(w);
    for (const car of parts.garage.cars) if (car.name === "cop" && car.ai) {
      this.witnesses.push({ car, officer: true, x: 0, y: 0, z: 0, fx: 0, fz: 0, active: false });
    }
    if (parts.story) this.incidents = crowd.incidents = new StreetIncidents({
      civilians: crowd.list,
      random: crowd.rnd,
      clear: (a, b) => this.sight(a.x, a.y + 1.45, a.z, b.x, b.y + 1.3, b.z),
      cue: (w, kind) => voices.say(kind, w.p, w.p.x, w.p.z),
      finish: i => crowd.finishIncident(i),
      approach: (a, b, dt) => crowd.approachIncident(a, b, dt),
      strike: (a, b) => crowd.incidentStrike(a, b),
      officerSaw: (a, b) => this.officerSawIncident(a, b),
    });
    crowd.officers = this.officers;
    crowd.onOfficerHit = (o, power) => this.hitOfficer(o, power, o.x, o.y + 1, o.z);
    crowd.onAssault = (w) => this.report("assault", w.p.x, w.p.y + 1.1, w.p.z, w);
    crowd.onInjury = (w) => this.report("injury", w.p.x, w.p.y + 1.1, w.p.z, w);
    player.onTake = (car) => this.report("theft", car.pos.x, car.pos.y + 1.1, car.pos.z, undefined, car.body);
    player.onEject = (car) => this.eject(car);
    player.onHorn = () => {
      const car = player.car, p = car.pos;
      voices.horn(p.x, p.z, car.kg > 3000 ? .7 : 1);
      for (const w of crowd.list) if (Math.hypot(w.p.x - p.x, w.p.z - p.z) < 14 && w.scared <= 0) { w.p.gaze = p; w.seen = 1; }
    };
    this.dogReducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    if (parts.story) this.dog = new Dog(scene, lay.X[1] - 36, plan.kerb, lay.Z[1] - 9.4);
    player.onInteract = () => this.interact();
    player.interactHint = () => {
      const counter = this.shopCounter();
      if (counter) return this.shopBlock(counter) || "Shop at counter";
      if (this.canMediate()) return "Break up argument";
      if (this.canPetDog()) return "Pet dog";
      const resident = this.residents?.talkable(player);
      if (resident) return "Talk to " + resident.profile.name;
      return this.shed && player.at.distanceTo(this.shed.at) < 6 ? (this.shed.want ? "Close the shutter" : "Open the shutter") : "";
    };
    this.prepareStreet();
    this.job = new NightPickup(this.economy.doors,{x:lay.X[2]+28,z:lay.Z[2]+3.8});
    this.prepareItems();
  }

  addCivilian(w) {
    this.actors.set(w.body.handle, w);
    this.witnesses.push({ walker: w, x: 0, y: 0, z: 0, fx: 0, fz: 0, active: false });
  }

  prepareStreet() {
    const size = new THREE.Vector3();
    for (const [name, list] of this.kit.placed) {
      const metadata = this.kit.houses[name];
      const kind = streetKind(name);
      for (const h of list) {
        const id = name + "/" + h.i;
        if (h.store) this.economy.building(id, metadata, h.x, h.y, h.z, h.ry, h.scale, h.store);
        if (!kind || !h.meshes || (!h.body && !h.collider)) continue;
        size.copy(h.piece.size).multiplyScalar(h.scale).multiplyScalar(.5);
        if (h.piece.body === "pole") {
          size.x = size.z = .13 * Math.max(1, h.scale);
          size.y = kind === "meter" ? .65 : kind === "tree" ? 1.5 : 2.5;
        }
        const diameter = kind === "tree" ? size.x * 2 : undefined;
        if (diameter >= BREAK.trunkLimit) continue;
        let light;
        if (kind === "lamp") {
          const index = this.city.lamps.findIndex((lamp) => lamp[0] === h.x && lamp[1] === h.z);
          if (index >= 0) light = (on) => this.lamps.setWorking(index, on);
        }
        this.street.register({
          id, kind, x: h.x, y: h.y, z: h.z, yaw: h.ry, hx: size.x, hy: size.y, hz: size.z,
          meshes: h.meshes, colliders: [h.collider ?? h.body.collider(0)], looseBody: h.body, diameter, light,
        });
      }
    }
    const door = this.economy.doors.find((d) => d.shop === "hardware");
    if (door) {
      this.arms.place("pistol", 12, door.x, door.y + .1, door.z);
      this.economy.drop(20, door.x, door.y, door.z);
    }
  }

  prepareItems() {
    const { scene } = this;
    this.models = weaponModels();
    for (const key of weapons) scene.add(this.models[key]);
    this.bottles = this.arms.thrown.map(() => {
      const mesh = this.models.bottle.clone();
      scene.add(mesh); return mesh;
    });
    this.itemMarkers = this.arms.state.pickups.map(() => {
      const mesh = this.models.pistol.clone();
      scene.add(mesh); return mesh;
    });
    const cashShape = new THREE.BoxGeometry(.23, .07, .13);
    const cashMaterial = new THREE.MeshStandardNodeMaterial({ color: 0x9fbd87 });
    this.cashMarkers = this.economy.state.drops.map(() => {
      const mesh = new THREE.Mesh(cashShape, cashMaterial);
      scene.add(mesh); return mesh;
    });

  }

  async preparePolice() {
    const { scene, people, garage, physics, traffic } = this;
    const blue = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(.12, .5, 4) });
    const red = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(4, .15, .08) });
    const {launcher,rocket} = launcherKit();
    scene.add(rocket);
    this.rocket = rocket;
    this.flight = new THREE.Vector3();
    const beaconShape = new THREE.BoxGeometry(.31, .09, .17);
    for (let i = 0; i < 6; i++) {
      const variant = "man_" + (i + 5);
      const p = await people.add(people.kinds.has(variant) ? variant : "man_3", "officer", "officer/" + i);
      p.off = true;
      const walker = { p };
      this.crowd.body(walker); walker.body.setEnabled(false);
      const o = { p, walker, patrol: null, active: false, officer: true, inCar: false, x: 0, y: 0, z: 0, fx: 0, fz: 1, tx: 0, tz: 0, speed: 0 };
      o.unit = i+1;
      o.weapons = {pistol:this.models.pistol.clone(),shotgun:this.models.shotgun.clone()};
      if (i === 4) o.weapons.launcher = launcher;
      o.props = Object.values(o.weapons);
      for (const prop of o.props) {prop.visible=false; scene.add(prop);}
      o.recoil = 0;
      this.officers.push(o);
      this.policeBodies.set(walker.body.handle, o);
    }
    this.driverPool = [];
    for (let i = 0; i < 4; i++) {
      // Reserve the physics body. The seated driver supplies the visible actor.
      const w = this.crowd.base({ x: 0, y: 0, z: 0, t: 0, off: true });
      this.crowd.body(w); w.body.setEnabled(false);
      this.driverPool.push(w);
      const car = await garage.add("cop", 0, -30, 0);
      car.off = true; car.body.setEnabled(false);
      const lights = [new THREE.Mesh(beaconShape, blue), new THREE.Mesh(beaconShape, red)];
      for (const light of lights) { light.visible = false; scene.add(light); }
      this.patrols.push({ car, lights, owner: null, lane: null, bend: null, k: 0, stuck: 0 });
    }
    for (let j = 0; j < lay.Z.length; j++) for (let i = 0; i < lay.X.length; i++) for (const d of directions) {
      if (!traffic.roads.links(traffic.roads.index(i,j),traffic.roads.index(i+d[0],j+d[1]))) continue;
      const lane = traffic.lane([i, j], d);
      const path = [];
      traffic.put(path, lane);
      this.lanes.push({ ...lane, path, turns: [] });
    }
    for (const lane of this.lanes) for (const next of this.lanes) {
      if (lane.b[0] !== next.a[0] || lane.b[1] !== next.a[1] || (lane.d[0] === -next.d[0] && lane.d[1] === -next.d[1])) continue;
      const path = []; traffic.bend(path, lane, next);
      lane.turns.push({ next, path });
    }
    this.departures = [];
    for (const lane of this.lanes) for (let i = 2; i < lane.path.length - 1; i += 2) this.departures.push({ lane, i, x: lane.path[i][0], z: lane.path[i][1] });
  }

  prepareCars() {
    for (const [name, kind] of this.garage.kinds) {
      kind.nearDamage = new DamageInstances(this.garage.max);
      kind.farDamage = new DamageInstances(this.garage.max);
      kind.shadowDamage = new DamageInstances(this.garage.max);
      const materials = new Map();
      for (const [meshes, bank] of [[kind.near, kind.nearDamage], [kind.far, kind.farDamage], [kind.shade, kind.shadowDamage]]) {
        materials.clear();
        for (const mesh of meshes) {
          const source = mesh.material;
          let material = materials.get(source);
          if (!material) {
            const surface = meshes === kind.shade ? "shadow" : source === this.garage.carMaterials.glass ? "glass" : "body";
            const {hingeX, hingeZ} = mesh.geometry.userData;
            material = damageMaterial(source, surface, bank, hingeX, hingeZ);
            if (hingeX) material.side = THREE.DoubleSide;
            materials.set(source, material);
          }
          mesh.material = material;
        }
      }
      kind.list.forEach((car, index) => {
        const slot = car.parkedSlot ?? index + (kind.retiredParking ?? 0);
        car.damage = this.damage.add(name + "/" + slot, car);
        const contact = { car, force: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, otherCar: null };
        this.contacts.set(car, contact); this.contactRows.push(contact);
        for (let i = 0; i < car.body.numColliders(); i++) car.body.collider(i).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
      });
    }
  }

  clearSight = (collider) => {
    const handle = collider.parent()?.handle;
    return handle === undefined || (handle !== this.player.body.handle && handle !== this.player.car?.body.handle &&
      handle !== this.sightBody?.handle && handle !== this.crimeBody?.handle);
  };

  sight = (ox, oy, oz, x, y, z, officer) => {
    const r = this.ray, dx = x - ox, dy = y - oy, dz = z - oz, distance = Math.hypot(dx, dy, dz) || 1;
    r.origin.x = ox; r.origin.y = oy; r.origin.z = oz;
    r.dir.x = dx / distance; r.dir.y = dy / distance; r.dir.z = dz / distance;
    this.sightBody = officer?.inCar ? officer.patrol?.car.body : officer?.car?.body ?? officer?.walker?.body;
    return !this.physics.world.castRay(r, Math.max(0, distance - .35), true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, undefined, undefined, this.clearSight);
  };

  officerSawIncident(a, b) {
    for (const w of this.witnesses) {
      const car = w.car;
      if (!car?.ai || car.off || car === this.player.car) continue;
      const p = car.pos, dx = a.p.x - p.x, dz = a.p.z - p.z, d = Math.hypot(dx, dz);
      if (d > POLICE.officerReach || dx * car.fwd.x + dz * car.fwd.z < d * .22) continue;
      if (this.sight(p.x, p.y + 1.5, p.z, a.p.x, a.p.y + 1.15, a.p.z, w) &&
          this.sight(p.x, p.y + 1.5, p.z, b.p.x, b.p.y + 1.15, b.p.z, w)) return true;
    }
    return false;
  }

  incidentResponse() {
    const i = this.incidents?.active, state = this.police.state;
    let o = this.incidentOfficer;
    // Player pursuit owns the shared fleet whenever it has a confirmed lead.
    if (!i?.reported || !i.aggressor || state.level || state.result || this.player.health <= 0) {
      if (o) this.release(o);
      this.incidentOfficer = null;
      return;
    }
    if (this.responseIncident !== i.id) {
      this.responseIncident = i.id;
      this.responseAt = this.incidents.time;
      this.incidentResolved = false;
      this.incidentX = i.x; this.incidentZ = i.z;
    }
    if (this.incidentResolved) return;
    if (!o && this.incidents.time >= this.responseAt) {
      o = this.incidentOfficer = this.spawn(5, true, i.x, i.z);
      this.responseAt = this.incidents.time + 1;
    }
    if (!o?.active) {
      if (o) { this.release(o); this.incidentOfficer = null; this.incidentResolved = true; }
      return;
    }
    const a = i.aggressor, p = a.p;
    const dx = p.x - o.x, dz = p.z - o.z, distance = Math.hypot(dx, dz);
    const seen = available(a) && distance < 25 && (distance < 2.5 || dx * o.fx + dz * o.fz > distance * .15) &&
      this.sight(o.x, o.y + 1.5, o.z, p.x, p.y + 1.25, p.z, o);
    if (seen) { this.incidentX = p.x; this.incidentZ = p.z; }
    o.tx = this.incidentX; o.tz = this.incidentZ;
    if (o.inCar) {
      const arrive = Math.hypot(o.tx - o.x, o.tz - o.z) < 16;
      o.mode = "search"; o.speed = arrive ? 0 : 9;
      if (arrive) this.exit(o);
    } else if (seen && distance < 2.35 && !(o.stagger > 0)) {
      o.mode = "arrest"; o.speed = 0;
      o.p.yaw = Math.atan2(dx, dz);
      o.p.play("react_angry", .85);
      this.voices.say("CALM_DOWN", o.p, o.x, o.z);
      p.gaze = o.p;
      p.play("react_shrug");
      a.wait = Math.max(a.wait, 2.3);
      this.incidentResolved = true;
    } else {
      o.mode = "search"; o.speed = 2.75;
    }
  }

  report(kind, x, y, z, victim, body) {
    this.crimeBody = body;
    this.caller = null;
    let victimWitness;
    for (const w of this.witnesses) {
      if (w.car) {
        const p = w.car.pos;
        w.active = !!w.car.ai && !w.car.off && w.car !== this.player.car; w.x = p.x; w.y = p.y; w.z = p.z;
        w.fx = w.car.fwd.x; w.fz = w.car.fwd.z;
        continue;
      }
      const actor = w.walker, p = actor.p;
      const distance = Math.hypot(p.x - x, p.z - z);
      w.x = p.x; w.y = p.y; w.z = p.z; w.active = !p.off && !p.hidden && !p.aboard && actor.down <= 0;
      if (actor === victim) { if (w.active) victimWitness = w; w.active = false; }
      // A nearby sound or commotion turns heads before the witness check.
      w.fx = distance < 15 ? (x - p.x) / (distance || 1) : Math.sin(p.yaw);
      w.fz = distance < 15 ? (z - p.z) / (distance || 1) : Math.cos(p.yaw);
    }
    const delay = kind === "assault" ? 1.85 : .75;
    const reported = this.police.crime(kind, x, y, z, delay);
    if (!reported && victimWitness) {
      victimWitness.active = true;
      this.police.crime(kind, x, y, z, delay);
    }
    this.crimeBody = null;
    const caller = this.caller;
    this.crowd.react(x, z, victim, caller);
  }

  ground(x, z) {
    const height = this.physics.ray(x, 2, z, 0, -1, 0, 2.5, this.player.body);
    return height >= 2.5 ? null : 2 - height;
  }

  spawn = (slot, inCar, x, z) => {
    const o = this.officers[slot];
    if (!o) return null;
    if (inCar) {
      let patrol;
      for (const p of this.patrols) if (!p.owner) { patrol = p; break; }
      if (patrol) {
        let best, score = Infinity;
        for (const point of this.departures) {
          const dx = x - point.x, dz = z - point.z, distance = Math.hypot(dx, dz);
          const lane = point.lane, forward = dx * lane.d[0] + dz * lane.d[1];
          if (distance < 42 || distance > 135 || !this.traffic.passable(lane)) continue;
          const lateral = Math.abs(dx * lane.d[1] - dz * lane.d[0]);
          this.bounds.center.set(point.x, 1, point.z);
          const inView = this.frustum.intersectsSphere(this.bounds);
          const cost = Math.abs(distance - 58) + lateral * 1.5 + Math.max(0, 22 - forward) * 2 + (inView ? 55 : 0);
          if (cost >= score) continue;
          let clear = true;
          for (const car of this.garage.cars) if (!car.off && Math.hypot(car.pos.x - point.x, car.pos.z - point.z) < 7) { clear = false; break; }
          if (!clear) continue;
          best = point; score = cost;
        }
        if (best) {
          const car = patrol.car, lane = best.lane;
          patrol.owner = o; patrol.lane = lane; patrol.k = best.i + 1; patrol.bend = null; patrol.stuck = 0;
          o.active = o.inCar = true; o.patrol = patrol; o.x = best.x; o.y = 0; o.z = best.z; o.speed = 0;
          o.fx = lane.d[0]; o.fz = lane.d[1]; o.tx = x; o.tz = z;
          car.move(best.x, 0, best.z, Math.atan2(o.fx, o.fz));
          car.pos.set(best.x, 0, best.z); car.fwd.set(o.fx, 0, o.fz);
          car.body.setEnabled(true); car.body.wakeUp();
          car.off = false; car.driven = true; car.hand = false; car.stop = 0;
          return o;
        }
      }
      return null;
    }
    const a = this.player.yaw + slot * 2.4;
    for (let j = 0; j < 12; j++) {
      const angle = a + j * Math.PI / 6, radius = 17 + slot * 2;
      const px = x + Math.sin(angle) * radius, pz = z + Math.cos(angle) * radius, y = this.ground(px, pz);
      this.bounds.center.set(px, 1, pz);
      if (y === null || y > .35 || this.frustum.intersectsSphere(this.bounds)) continue;
      o.active = true; o.tx = x; o.tz = z; o.speed = 0;
      this.placeOfficer(o, px, y, pz, Math.atan2(x - px, z - pz));
      return o;
    }
    return null;
  };

  placeOfficer(o, x, y, z, yaw) {
    o.x = o.p.x = x; o.y = o.p.y = y; o.z = o.p.z = z;
    o.fx = Math.sin(yaw); o.fz = Math.cos(yaw); o.p.yaw = yaw; o.p.off = false;
    const body = o.walker.body, next = o.walker.next;
    next.x = x; next.y = y + .85; next.z = z;
    body.setTranslation(next, false); body.setNextKinematicTranslation(next); body.setEnabled(true);
  }

  release = (o) => {
    for (const prop of o.props) prop.visible = false;
    o.gun = null; o.mode = "patrol"; o.recoil = 0;
    o.hp = 100; o.stagger = o.p.tilt = 0;
    o.active = o.inCar = false;
    o.p.off = true; o.walker.body.setEnabled(false);
    if (!o.patrol) return;
    const p = o.patrol, car = p.car;
    car.off = true; car.driven = false; car.body.setEnabled(false); car.gas = 0; car.head = 0;
    p.owner = null; o.patrol = null;
    for (const light of p.lights) light.visible = false;
  };

  exit = (o) => {
    const car = o.patrol.car;
    if (Math.abs(car.v) > 3) { o.speed = 0; return; }
    const clear = car.width * .5 + .52;
    const near = (o.tx - o.x) * o.fz - (o.tz - o.z) * o.fx >= 0 ? 1 : -1;
    for (let side = near, i = 0; i < 2; i++, side = -side) {
      const x = o.x + o.fz * clear * side, z = o.z - o.fx * clear * side;
      if (this.physics.ray(o.x, o.y + .85, o.z, o.fz * side, 0, -o.fx * side, clear + .32, car.body) < clear + .3) continue;
      const ground = this.ground(x, z);
      if (ground === null) continue;
      o.inCar = false; car.driven = false; car.gas = 0; car.stop = 1;
      this.placeOfficer(o, x, ground, z, Math.atan2(o.fx, o.fz));
      return;
    }
  };

  poseGun(o,dt) {
    const prop = o.active && !o.inCar && !o.stagger && o.mode === "engage" && o.weapons[o.gun];
    for (const item of o.props) item.visible = item === prop;
    if (!prop) return;
    const grip=o.p.kind.clips[o.gun==="pistol"?"sidearm":"aim"].grip, yaw=o.p.yaw;
    const s=Math.sin(yaw), c=Math.cos(yaw);
    o.recoil=Math.max(0,o.recoil-dt*6);
    const forward=grip.z+.035-o.recoil*.045;
    prop.position.set(o.x+c*grip.x+s*forward,o.y+grip.y,o.z-s*grip.x+c*forward);
    const at=this.player.at;
    prop.rotation.set(Math.atan2(prop.position.y-at.y-.85,Math.hypot(at.x-o.x,at.z-o.z))-o.recoil*.12,yaw,0,"YXZ");
    return prop;
  }

  fireOfficer(o,x,y,z,amount,gun) {
    if (this.player.health<=0) return;
    const prop=this.poseGun(o,0);
    if (!prop) return;
    const p=prop.position, dx=x-p.x, dy=y-p.y, dz=z-p.z;
    const d=Math.hypot(dx,dy,dz)||1;
    if (!this.sight(p.x,p.y,p.z,x,y,z,o)) return;
    const length=Math.min(d*.5,gun==="pistol" ? .19 : .63);
    const mx=p.x+dx*length/d, my=p.y+dy*length/d+.05, mz=p.z+dz*length/d;
    o.recoil=1;
    this.threat=o;
    this.threatUntil=this.police.state.time+(gun==="launcher"?1.35:.65);
    const sound=gun==="launcher"?"shotgun":gun;
    this.fx.arms("muzzle",sound,mx,my,mz,dx/d,dy/d,dz/d);
    this.armsSound?.play(sound,Math.min(1,9/d));
    if (gun==="launcher") {
      this.rocket.visible=true;
      this.rocket.position.set(mx,my,mz);
      this.rocket.lookAt(x,y,z);
      this.flight.set(dx/d,dy/d,dz/d);
      this.remaining=d+4;
      this.gunner=o;
      return;
    }
    this.fx.arms("tracer",gun,mx,my,mz,dx/d,dy/d,dz/d,undefined,d-length);
    this.player.hurt(amount,0,0,"Officer "+o.unit+" · "+(gun==="shotgun"?"Shotgun":"Pistol"),o);
  }

  advanceRocket(dt) {
    const p=this.rocket.position, v=this.flight, step=Math.min(this.remaining,dt*21);
    const ray=this.ray;
    ray.origin.x=p.x; ray.origin.y=p.y; ray.origin.z=p.z;
    ray.dir.x=v.x; ray.dir.y=v.y; ray.dir.z=v.z;
    const contact=this.physics.world.castRay(ray,step+.001,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,undefined,this.gunner.walker.body);
    const hit=contact?.timeOfImpact??step+.001;
    p.addScaledVector(v,Math.min(hit,step));
    this.remaining-=step;
    if (hit>step && this.remaining>0) return;
    this.rocket.visible=false;
    if (hit>step) return;
    this.fx.car("explosion",null,p.x,p.y,p.z);
    this.fx.arms("muzzle","shotgun",p.x,p.y,p.z,0,1,0);
    this.armsSound?.play("shotgun");
    const car=this.damage.carForBody(contact.collider.parent()?.handle);
    if (car) this.damage.ignite(car,false);
    const a=this.player.at, distance=Math.hypot(a.x-p.x,a.y+.8-p.y,a.z-p.z);
    if (distance<5 && this.sight(p.x-v.x*.1,p.y-v.y*.1,p.z-v.z*.1,a.x,a.y+.8,a.z))
      this.player.hurt(Math.round(92*(1-distance/5)),0,0,"Officer "+this.gunner.unit+" · Rocket blast",this.gunner);
  }

  foot(o, dt) {
    if (o.stagger > 0) {
      o.stagger = Math.max(0, o.stagger - dt);
      o.p.tilt = -.19 * Math.sin(o.stagger / .38 * Math.PI);
      o.p.play("react_shrug");
      return;
    }
    if (o.mode === "arrest" || o.mode === "engage") return;
    o.p.tilt = 0;
    const dx = o.tx - o.x, dz = o.tz - o.z, distance = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    const step = Math.min(Math.max(0, distance - 1.05), o.speed * dt), p = o.p;
    let moved = false;
    if (step > .001) for (const angle of footAngles) {
      const sx = Math.sin(yaw + angle), sz = Math.cos(yaw + angle);
      if (this.physics.ray(o.x, o.y + .8, o.z, sx, 0, sz, .7, o.walker.body) < .68) continue;
      const x = o.x + sx * step, z = o.z + sz * step, y = this.ground(x, z);
      if (y === null || Math.abs(y - o.y) > .3) continue;
      p.x = o.x = x; p.y = o.y = y; p.z = o.z = z;
      this.crowd.push(o.walker);
      o.fx = sx; o.fz = sz; moved = true; break;
    }
    p.yaw = this.crowd.toward(p.yaw, moved ? Math.atan2(o.fx, o.fz) : yaw, dt * 12);
    o.fx = Math.sin(p.yaw); o.fz = Math.cos(p.yaw);
    const clip = moved ? (o.speed > 3 ? "run" : p.walk) : "idle_1";
    p.play(clip, moved ? gaitRate(step / dt, p.kind.clips[clip].speed) : 1, true);
  }

  drive(o, dt) {
    const patrol = o.patrol, c = patrol.car, position = c.body.translation(), r = c.body.rotation();
    const fx = o.fx = 2 * (r.x * r.z + r.w * r.y), fz = o.fz = 1 - 2 * (r.x * r.x + r.y * r.y), v = Math.max(0, c.v);
    o.x = position.x; o.y = position.y; o.z = position.z;
    const lane = patrol.lane, path = patrol.bend?.path ?? lane.path;
    const distance = Math.hypot(o.tx - o.x, o.tz - o.z);
    const along = (o.tx - o.x) * fx + (o.tz - o.z) * fz;
    let goal = o.speed;
    if (o.mode === "block" || !this.suspect.inCar && o.mode === "chase") {
      const stop = o.mode === "block" ? 3.5 : 7;
      if (along > -2 && distance < 24) goal = Math.min(goal, Math.sqrt(6 * Math.max(0, distance - stop)));
    }
    if (patrol.bend || patrol.k > path.length - 5) goal = Math.min(goal, 6);
    let k = patrol.k;
    while (k < path.length - 1 && (path[k][0] - o.x) * fx + (path[k][1] - o.z) * fz < 1.5 + v * .15) k++;
    if (Math.hypot(path[k][0] - o.x, path[k][1] - o.z) < 3 && k === path.length - 1) {
      if (patrol.bend) { patrol.lane = patrol.bend.next; patrol.bend = null; }
      else {
        let best = Infinity;
        const graph = this.traffic.roads, target = graph.nearest(o.tx,o.tz);
        for (const turn of lane.turns) {
          const from = graph.index(turn.next.a[0],turn.next.a[1]), end = graph.index(turn.next.b[0],turn.next.b[1]);
          if (!graph.links(from,end)) continue;
          const next = turn.next, dx = o.tx - next.from[0], dz = o.tz - next.from[1];
          const along = clamp(dx * next.d[0] + dz * next.d[1], 0, Math.hypot(next.to[0] - next.from[0], next.to[1] - next.from[1]));
          const miss = Math.hypot(dx - along * next.d[0], dz - along * next.d[1]);
          const cost = miss < plan.road ? miss : graph.distance(end,target) + miss*.25 + plan.road;
          if (cost < best) { patrol.bend = turn; best = cost; }
        }
      }
      if (path === lane.path && !patrol.bend) { c.gas = 0; c.stop = 1; return; }
      patrol.k = 0;
    } else patrol.k = k;
    let point = path[k];
    while (k < path.length - 1 && Math.hypot(point[0] - o.x, point[1] - o.z) < 4 + v * .35) point = path[++k];
    const dx = point[0] - o.x, dz = point[1] - o.z, length = Math.hypot(dx, dz) || 1;
    const angle = Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz);
    const wheel = Math.atan(2 * c.base * Math.sin(angle) / length);
    c.turn = Math.abs(angle) > 1.4 ? Math.sign(angle) : clamp(wheel / .45, -1, 1);
    if (Math.abs(angle) > 1.4) goal = Math.min(goal, 3);
    goal = followingSpeed(c, this.garage.cars, o.x, o.z, fx, fz, v, goal, 2.6);
    if (!this.suspect.inCar) {
      const sx = this.suspect.x - o.x, sz = this.suspect.z - o.z;
      if (sx * fx + sz * fz > 0 && Math.abs(sx * fz - sz * fx) < c.width / 2 + 1.6)
        goal = Math.min(goal, Math.sqrt(6 * Math.max(0, sx * fx + sz * fz - c.length / 2 - 4)));
    }
    const probe = c.length / 2 + 1 + v * .7 + v * v / 9;
    const gap = this.physics.ray(o.x, o.y + .65, o.z, fx, 0, fz, probe, c.body);
    if (gap < probe) goal = Math.min(goal, Math.sqrt(5 * Math.max(0, gap - c.length / 2 - .7)));
    patrol.stuck = goal > 1 && Math.abs(c.v) < .5 ? patrol.stuck + dt : 0;
    c.gas = goal > v + .2 ? clamp(.23 + (goal - v) * .22, 0, 1) : 0;
    c.stop = clamp((v - goal) * .4, goal < .3 ? .65 : 0, 1);
    if (patrol.stuck > 5 && this.physics.ray(o.x, o.y + .65, o.z, -fx, 0, -fz, c.length / 2 + 4, c.body) >= c.length / 2 + 4) {
      c.stop = 0; c.gas = -.35; c.turn = -Math.sign(angle || 1);
      if (patrol.stuck > 6) patrol.stuck = 0;
    }
  }

  equip(key) {
    if (!key) return;
    if (!this.arms.equip(key)) { this.routeShop(); return; }
    this.refreshWheel();
  }

  refreshWheel() {
    for (let i = 0; i < weapons.length; i++) {
      const key = weapons[i], item = this.wheel[i], ammo = this.arms.state.inventory[key];
      item.available = ammo.owned;
      item.ammunition = ARMS.weapons[key][1] ? ammo.magazine : undefined;
      item.reserve = ARMS.weapons[key][1] || key === "bottle" ? ammo.reserve : undefined;
    }
  }

  shopCounter() {
    const p = this.player;
    if (p.car || p.script || p.pinned || p.swims || p.room || p.health <= 0) return;
    return this.economy.nearestCounter(p.at.x, p.at.y, p.at.z);
  }

  shopBlock(door) {
    if (this.police?.state.level || this.police?.state.result) return "Counter service paused during pursuit";
    if (!this.economy.open(door.shop, this.sky.hour)) {
      const [open] = ECONOMY.shops[door.shop];
      return `Counter closed · Opens at ${String(open).padStart(2, "0")}:00`;
    }
    return "";
  }

  routeShop() {
    const p=this.player.at;
    let best=Infinity;
    for(const d of this.economy.doors) {
      if(d.shop!=="hardware")continue;
      const dist=Math.hypot(d.x-p.x,d.z-p.z);
      if(dist<best){best=dist;this.storeTarget=d;}
    }
  }

  canPetDog() {
    const p = this.player;
    return !!this.dog && !p.car && !p.script && !p.pinned && !p.swims && !p.room && !p.frozen &&
      !p.action && !p.blow && !p.air && !p.weaponAim && p.health > 0 &&
      !this.selecting && !this.shopSession && !this.police.state.result && this.dog.near(p);
  }

  canMediate() {
    const p = this.player;
    return this.incidents && !p.car && !p.script && !p.pinned && !p.swims && !p.room && !p.frozen &&
      !p.action && !p.blow && !p.air && !p.weaponAim && p.health > 0 &&
      !this.selecting && !this.shopSession && !this.police.state.result &&
      this.incidents.canMediate(p.at, -Math.sin(p.yaw), -Math.cos(p.yaw));
  }

  interact() {
    if (this.player.script || this.player.swims) return;
    const door = this.shopCounter();
    if (door) {
      if (!this.shopBlock(door)) {
        this.shopSession = door;
        if(door.shop==="hardware")this.storeTarget=undefined;
        this.ui.shop(this.shop());
      }
    } else if (this.canMediate()) {
      const p = this.player;
      this.incidents.mediate(p.at, -Math.sin(p.yaw), -Math.cos(p.yaw));
    } else if (this.canPetDog()) this.dog.pet();
    else {
      const resident = this.residents?.talkable(this.player);
      if (resident) this.residents.talk(resident);
      else if (this.shed && this.player.at.distanceTo(this.shed.at) < 6) this.shed.want = this.shed.want ? 0 : 1;
    }
  }

  grant(item) {
    if(item==="armour"){
      if(this.player.armour>=100)return false;
      this.player.armour=100; return true;
    }
    const pack=packs[item];
    if(pack){
      const ammo=this.arms.state.inventory[pack[0]];
      if(!ammo.owned || ammo.reserve+pack[1]>ARMS.maxReserve)return false;
      this.arms.give(pack[0],pack[1]);this.refreshWheel();return true;
    }
    if(weapons.includes(item) && item!=="bottle"){
      if(this.arms.state.inventory[item].owned)return false;
      this.arms.give(item,ARMS.weapons[item][1]*2);this.equip(item);return true;
    }
    if (item === "bottle") {
      if(this.arms.state.inventory.bottle.reserve>=ARMS.maxReserve)return false;
      this.arms.give(item, 1);
      this.refreshWheel(); return true;
    }

    if (item === "repair" || item === "wash") return false;
    this.player.health = Math.min(100, this.player.health + 20);
    return true;
  };

  shop(action, id) {
    const door = this.shopSession;
    let notice;
    if (action) {
      const block = door && this.shopCounter() === door ? this.shopBlock(door) : "Return to the counter";
      if (block) {
        this.shopSession = undefined;
        return this.shopView(door, block, false);
      }
      if (action === "buy" && this.economy.purchaseAt(door, id, this.sky.hour, this.grant)==="purchased") {
        if (this.job.purchase(id,door)) notice = door.shop==="deli"
          ? "Grocery receipt saved · Express waterfront pickup"
          : "Diner receipt saved · Waterfront pickup";
        this.saveCheckpoint?.();
      }
      if (action === "equip" && this.arms.state.inventory[id]?.owned && ECONOMY.shops[door.shop][2].includes(id)) this.equip(id);
    }
    return this.shopView(door, notice);
  }

  shopView(door, notice, available = true) {
    return {
      name: door?.shop==="hardware" ? "Harbor Arms" : door?.shop==="deli" ? "Grocery" : door ? door.shop[0].toUpperCase() + door.shop.slice(1) : "Shop",
      kind: door?.shop === "hardware" ? "Gun shop" : "Food",
      money: this.economy.state.cash,
      notice,
      items: available && door ? ECONOMY.shops[door.shop][2].filter((id) => id !== "repair" && id !== "wash").map(id=>{
        const pack=packs[id], gun=pack?.[0]??id, inv=this.arms.state.inventory[gun], spec=ARMS.weapons[gun];
        const armour=id==="armour", owned=!!inv?.owned&&!pack&&id!=="bottle";
        return {id,supply:armour||!!pack,price:ECONOMY.price[id],owned,slot:spec?weapons.indexOf(gun):undefined,
          name:armour?"Body armour":pack?pack[2]+" ammo × "+pack[1]:spec?.[0]??(id[0].toUpperCase()+id.slice(1)),
          description:id==="coffee" && door.shop==="deli" && this.job.stage==="coffee"?"Receipt gives express pickup at Waterfront Drive":armour?"Protection "+(this.player.armour??0)+" / 100 · Refill to full":pack?
            (inv.owned?"Reserve "+inv.reserve+" / "+ARMS.maxReserve:"Requires "+spec[0]):spec?"Slot "+(weapons.indexOf(gun)+1):"",
          unavailable:armour?this.player.armour>=100:pack?(!inv.owned||inv.reserve+pack[1]>ARMS.maxReserve):false,
          equipped:owned&&id===this.arms.state.selected};
      }) : [],
    };
  }

  eject(car, passengers = false) {
    const at = car.body.translation(), side = car.width / 2 + .8;
    const fx = car.fwd.x, fz = car.fwd.z;
    const walk = (sign, along) => {
      const x = at.x + fx * along, z = at.z + fz * along;
      if (this.physics.ray(x, at.y + .9, z, fz * sign, 0, -fx * sign, side + .25, car.body) < side + .23) return false;
      const runner = this.driverPool?.find(w => w.p.off);
      if (!runner) return false;
      const p = this.people.releaseDriver(car, passengers);
      if (!p) return false;
      runner.p = p;
      runner.fixed = true; runner.hp = 100; runner.down = runner.flinch = runner.reaction = runner.pain = 0;
      p.tilt = 0; p.rate = 1;
      p.off = false; runner.body.setEnabled(true);
      p.x = x + fz * side * sign; p.z = z - fx * side * sign; p.y = this.player.under(p.x, p.z);
      p.yaw = car.yaw; runner.ox = runner.oz = 0;
      this.crowd.push(runner);
      this.crowd.flee(runner, fz * sign, -fx * sign, 10);
      return true;
    };
    if (passengers) {
      for (let row = 0; row < 5; row++) {
        const along = car.length * (.31 - row * .14);
        if (!walk(-1, along)) walk(1, along);
      }
    } else if (!walk(1, 0)) walk(-1, 0);
  }

  clearBlast = collider => !this.blastTarget || collider.parent()?.handle !== this.blastTarget.handle;

  vehicleAudio(kind, x, y, z, strength) {
    const snd = this.player.snd;
    if (!snd) return;
    const p = this.player.at;
    const range = kind === "explosion" ? 65 : kind === "impact" ? 27 : 13;
    const scale = 1 - Math.hypot(p.x - x, p.y + 1 - y, p.z - z) / range;
    if (scale > 0) snd.vehicle(kind, strength * scale * scale);
  }

  // Ignore the wreck and the recipient, but keep walls and intervening vehicles.
  blastPower(car, x, y, z, p, body, cabin) {
    if (cabin === car) return 210;
    const dx = p.x - x, dy = p.y + .85 - y, dz = p.z - z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance >= 9) return 0;
    if (distance > .05) {
      const r = this.ray;
      r.origin.x = x; r.origin.y = y; r.origin.z = z;
      r.dir.x = dx / distance; r.dir.y = dy / distance; r.dir.z = dz / distance;
      this.blastTarget = cabin?.body ?? body;
      if (this.physics.world.castRay(r, distance - .05, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined, undefined, car.body, this.clearBlast)) return 0;
    }
    return Math.ceil((cabin ? 80 : 160) * (1 - distance / 9));
  }

  vehicleBlast(car, x, y, z) {
    const {player, crowd} = this, at = player.at;
    if (!player.car && player.script && player.target === car && car.roadster) player.cancelRoadsterEntry(car, "Vehicle destroyed");
    const damage = this.blastPower(car, x, y, z, at, player.body, player.car);
    if (damage) {
      const d = Math.hypot(at.x - x, at.z - z) || 1;
      player.hurt(damage, (at.x - x) / d, (at.z - z) / d, "Vehicle explosion", player.car === car ? null : car.pos);
    }
    crowd.scare(x, z, 22);
    this.blastWalkers(car, x, y, z, crowd.list);
    this.blastWalkers(car, x, y, z, this.driverPool);
    for (const o of this.officers) {
      if (!o.active) continue;
      const power = this.blastPower(car, x, y, z, o, o.walker.body, o.inCar ? o.patrol.car : null);
      if (power) this.hitOfficer(o, power, x, y, z, false);
    }
    for (const target of this.garage.cars) {
      if (target === car || target.off || target.damage?.exploded) continue;
      const p = target.body.translation();
      const power = this.blastPower(car, x, y, z, p, target.body);
      if (power >= 94 || power >= 52 && target.damage?.integrityLost >= .45)
        this.damage.ignite(target, car.damage.playerCaused);
    }
    if (car.damage.playerCaused) this.report("injury", x, y, z, undefined, car.body);
  }

  blastWalkers(car, x, y, z, walkers) {
    for (const w of walkers) {
      const p = w.p;
      if (p.off || p.hidden || p.aboard || w.down === Infinity) continue;
      const power = this.blastPower(car, x, y, z, p, w.body);
      if (!power) continue;
      const d = Math.hypot(p.x - x, p.z - z) || 1;
      this.crowd.injure(w, power, (p.x - x) / d, (p.z - z) / d, "flee", true, power >= 55);
      if (walkers === this.driverPool && !w.down) this.crowd.flee(w, p.x - x, p.z - z, 8);
    }
  }

  hitOfficer(o, power, x, y, z, report = true) {
    if (report) this.report("officerHit", x, y, z);
    o.hp = (o.hp ?? 100) - power;
    if (o.hp <= 0) this.release(o);
    else o.stagger = .38;
  }

  weaponHit = (collider, weapon, power, x, y, z, dx, dy, dz) => {
    const handle = collider.parent()?.handle;
    const car = this.damage.carForBody(handle);
    if (car) { this.damage.hit(car, x, y, z, dx, dy, dz, power * 72, ARMS.weapons[weapon][1] > 0, true); return "car"; }
    const officer = this.policeBodies.get(handle);
    if (officer) {
      this.hitOfficer(officer, power, x, y, z);
      return "person";
    }
    const w = this.actors.get(handle);
    if (w) {
      if (w.down > 0) return "person";
      this.crowd.injure(w, power, dx, dz, "flee", ARMS.weapons[weapon][1] > 0);
      if (w.down > 0) this.economy.drop(12, w.p.x, w.p.y, w.p.z);
      this.report("injury", x, y, z, w);
      return "person";
    }
    if (this.street.strike(collider.handle, power * 90, dx, dz)) { this.report("vandalism", x, y, z); return "metal"; }
    return "stone";
  };

  attack(dt) {
    const { player, ui, input } = this, keys = ui.keys, s = this.arms.state;
    const enabled = input.enabled = !player.car && !player.swims && !player.script && !player.frozen && !player.pinned && !this.selecting;
    const press = keys.pressed("attack") && enabled;
    const reload = keys.pressed("reload") && enabled, fists = s.selected === "fists";
    player.guardInput = enabled && fists && keys.bind("aim");
    if (!player.guardInput) player.guarding = false;
    const kick = keys.pressed("kick") && enabled;
    if (kick || (fists && reload)) player.punch(false, true);
    else if (fists && (press || (enabled && keys.bind("attack") && player.blow <= 0))) player.punch();
    if (player.action?.name === "kick") input.enabled = false;
    input.fire = enabled && !fists && keys.bind("attack");
    input.tap = press && !fists;
    const spec = ARMS.weapons[s.selected];
    input.aim = input.enabled && spec[1] > 0 && keys.bind("aim");
    input.reload = reload && !fists;
    const a = player.at, yaw = player.yaw, pitch = player.pitch;
    const side = input.aim ? .32 : .29;
    input.x = a.x + Math.cos(yaw) * side; input.y = a.y + (input.aim ? 1.46 : 1.22); input.z = a.z - Math.sin(yaw) * side;
    input.dx = -Math.sin(yaw) * Math.cos(pitch); input.dy = Math.sin(pitch); input.dz = -Math.cos(yaw) * Math.cos(pitch);
    if (input.aim || (spec[1] && (input.fire || input.tap))) {
      const e = this.camera.matrixWorld.elements;
      const range = this.physics.ray(e[12], e[13], e[14], -e[8], -e[9], -e[10], spec[4]+5, player.body, true);
      input.dx = e[12] - e[8] * range - input.x;
      input.dy = e[13] - e[9] * range - input.y;
      input.dz = e[14] - e[10] * range - input.z;
      player.face = yaw + Math.PI;
    }
    this.arms.step(dt, input);
    player.weaponAim = s.aim;
    player.weaponGrip = ARMS.weapons[s.selected][1] > 0;
    player.aimSupport = s.selected === "pistol" ? .035 : s.selected === "smg" ? .22 : .29;
    player.zoom = s.aim && !s.reload ? magnification(s.selected) : 1;
    player.weaponRecoil = s.recoil;
    if (enabled) this.arms.collect(a.x, a.y, a.z);
    this.refreshWheel();
  }

  contactPoint = (manifold) => {
    if (manifold.numSolverContacts()) manifold.solverContactPoint(0, this.point);
  };

  onContact = (event) => {
    const world = this.physics.world, a = world.getCollider(event.collider1()), b = world.getCollider(event.collider2());
    const carA = this.damage.carForBody(a?.parent()?.handle), carB = this.damage.carForBody(b?.parent()?.handle);
    if (!carA && !carB) return;
    const force = event.maxForceMagnitude(), normal = event.maxForceDirection();
    if (Math.abs(normal.y) > .7) return;
    const p = (carA ?? carB).body.translation();
    this.point.set(p.x, p.y + .5, p.z);
    world.contactPair(a, b, this.contactPoint);
    if (carA) this.recordContact(carA, carB, force, normal.x, normal.y, normal.z);
    if (carB) this.recordContact(carB, carA, force, -normal.x, -normal.y, -normal.z);
  };

  recordContact(car, other, force, nx, ny, nz) {
    const hit = this.contacts.get(car), p = this.point, q = car.body.translation();
    if (force <= hit.force) return;
    const sign = (q.x - p.x) * nx + (q.z - p.z) * nz < 0 ? -1 : 1;
    hit.force = force; hit.x = p.x; hit.y = p.y; hit.z = p.z;
    hit.nx = nx * sign; hit.ny = ny * sign; hit.nz = nz * sign; hit.otherCar = other;
  }

  visible = (x, y, z) => {
    this.bounds.center.set(x, y, z);
    if (this.frustum.intersectsSphere(this.bounds)) return true;
    if (Math.hypot(this.player.at.x - x, this.player.at.z - z) < 4) return true;
    for (const car of this.garage.cars) if (!car.off && Math.hypot(car.pos.x - x, car.pos.z - z) < car.length / 2 + 2) return true;
    return false;
  };

  before = (dt) => {
    const { player, suspect } = this;
    if (player.room) return;
    if (this.ui.keys.pressed("time")) this.sky.next();
    this.attack(dt);
    for (const w of this.driverPool) {
      if (w.p.off) continue;
      const p = w.p, dx = w.vx / 4.4, dz = w.vz / 4.4;
      w.scared -= dt;
      if (w.scared <= 0 && Math.hypot(player.at.x - p.x, player.at.z - p.z) > 20) {
        p.off = true; w.body.setEnabled(false); continue;
      }
      if (w.down > 0) { this.crowd.lie(w, dt); this.crowd.push(w); continue; }
      if (this.physics.ray(p.x, p.y + .8, p.z, dx, 0, dz, .65, w.body) > .6) {
        p.x += w.vx * dt; p.z += w.vz * dt; this.crowd.push(w);
      } else { w.vx = -w.vz; w.vz = dx * 4.4; }
      p.yaw = this.crowd.toward(p.yaw, Math.atan2(w.vx, w.vz), dt * 10);
    }
    for (const o of this.officers) {
      if (!o.active) continue;
      if (o.inCar) this.drive(o, dt);
      else this.foot(o, dt);
    }
    suspect.x = player.at.x; suspect.y = player.at.y; suspect.z = player.at.z;
    suspect.speed = player.car ? player.car.v : Math.hypot(player.vel.x, player.vel.z);
    const interrupted = player.pinned && player.action?.name !== "restrained";
    suspect.resisting = interrupted || player.blow > 0 || player.air || player.swims || !!player.script || this.input.fire;
    if (this.rocket?.visible) this.advanceRocket(dt);
    suspect.killer = player.fatalHit?.source?.officer ? player.fatalHit.source : null;
    suspect.health = player.health; suspect.inCar = !!player.car;
    const dispatch=this.police.state;
    this.air.step(dt,dispatch.result?0:dispatch.level,dispatch.lastX,dispatch.lastZ);
    if (dispatch.level >= 5 && this.incidentOfficer) {
      this.release(this.incidentOfficer); this.incidentOfficer = null;
    }
    this.police.step(dt, suspect);
    this.incidentResponse();
    if (this.job.step(dt,player.car,this.police.state.level,!!this.police.state.result || !!player.script)) {
      this.economy.state.cash+=75;
      this.saveCheckpoint?.();
      this.missionComplete();
    }
    for (const car of this.garage.cars) {
      if (car.off || car.body.isSleeping()) continue;
      if (this.street.vehicle(car.body, car.length / 2, car.width / 2, car.fwd.x, car.fwd.z, dt) && car === player.car) {
        this.report("vandalism", car.pos.x, car.pos.y + 1, car.pos.z);
      }
    }
    const onFoot = !player.car;
    this.economy.step(dt, onFoot ? suspect.x : Infinity, suspect.y, suspect.z);
  };

  after = (dt) => {
    this.events.drainContactForceEvents(this.onContact);
    for (const hit of this.contactRows) {
      const car = hit.car;
      const owned = car === this.player.car;
      const damaged = this.damage.contact(car, hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, hit.force, dt,
        owned || !!hit.otherCar && hit.otherCar === this.player.car);
      if (damaged && hit.otherCar && owned) this.report("vandalism", hit.x, hit.y, hit.z);
      hit.force = 0;
      hit.otherCar = null;
    }
    this.damage.step(dt);
    const e = this.camera.position;
    this.street.step(dt, e.x, e.z, this.visible);
  };

  step(dt) {
    const { camera, player, arms, economy } = this;
    const e = camera.position, time = this.police.state.time;
    this.dog?.step(dt, this.canPetDog(), this.ui.settings.motion && !this.dogReducedMotion.matches);
    this.frustum.setFromProjectionMatrix(this.rotation.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    if (!this.armsSound && player.snd) this.armsSound = new ArmsSound(player.snd.context);
    this.fx.step(dt, e.x, e.y, e.z);
    for (const o of this.officers) this.poseGun(o,dt);
    for (const key of weapons) {
      const model = this.models[key];
      model.visible = !player.car && !player.script && !(player.zoom > 1) && key !== "fists" && key === arms.state.selected;
      if (!model.visible) continue;
      const held = player.hero && !player.hero.hidden, firearm = ARMS.weapons[key][1] > 0;
      if (held) player.hero.rightHand(this.hand, firearm);
      else this.hand.set(this.input.x, this.input.y, this.input.z);
      model.position.copy(this.hand);
      model.rotation.set(-player.pitch, player.yaw + Math.PI, 0, "YXZ");
      if (held && firearm) {
        model.translateY(-firearmGrip.y);
        model.translateZ(-firearmGrip.z);
      }
    }
    for (let i = 0; i < this.bottles.length; i++) {
      const mesh = this.bottles[i], bottle = arms.thrown[i];
      mesh.visible = bottle.seconds > 0;
      if (mesh.visible) { mesh.position.set(bottle.x, bottle.y, bottle.z); mesh.rotation.x = bottle.seconds * 12; }
    }
    for (let i = 0; i < this.itemMarkers.length; i++) {
      const mesh = this.itemMarkers[i], item = arms.state.pickups[i];
      if (mesh.visible = item.active) { mesh.position.set(item.x, item.y + .18, item.z); mesh.rotation.y = time * 2; }
    }
    for (let i = 0; i < this.cashMarkers.length; i++) {
      const mesh = this.cashMarkers[i], cash = economy.state.drops[i];
      if (mesh.visible = cash.amount > 0) { mesh.position.set(cash.x, cash.y + .12, cash.z); mesh.rotation.y = time * 2; }
    }
    let siren = 0;
    for (const patrol of this.patrols) {
      const { car, owner, lights } = patrol, active = !!owner?.inCar;
      if (active) siren = Math.max(siren, 1 - car.pos.distanceTo(e) / 85);
      for (let i = 0; i < lights.length; i++) {
        const light = lights[i], side = i ? .24 : -.24;
        light.visible = active && (Math.floor(time * 8) + i) % 2 === 0;
        light.rotation.y = car.yaw;
        light.position.set(car.pos.x + car.fwd.z * side, car.pos.y + car.height + .03, car.pos.z - car.fwd.x * side);
      }
    }
    player.snd?.siren(siren, time);
  }

  hud(frame) {
    const p = this.player, s = this.arms.state, ammo = s.inventory[s.selected];
    frame.threat = undefined;
    const threat = p.damageFrom?.until > p.clock ? p.damageFrom
      : this.threatUntil > this.police.state.time ? this.threat : null;
    if (threat) {
      const dx=threat.x-p.at.x, dz=threat.z-p.at.z, m=this.camera.matrixWorld.elements;
      frame.threat=Math.round(Math.atan2(dx*m[0]+dz*m[2],-dx*m[8]-dz*m[10])*180/Math.PI);
    }
    frame.health = p.health;
    frame.armour = (p.armour || this.police.state.level) ? (p.armour??0) : undefined;
    frame.aircraft=this.air?.active?this.air.root.position:undefined;
    const dispatch = this.police.state;
    frame.wanted = dispatch.level || undefined;
    frame.escaped = dispatch.escapedUntil > dispatch.time;
    frame.pursuitMode = dispatch.phase === "dispatch" ? (dispatch.arrived ? "Police on scene" : "Police en route")
      : dispatch.phase === "search" ? "Searching" : dispatch.unseen > 0 ? "Breaking sight"
        : this.air?.active ? "Air pursuit" : "Spotted";
    frame.searchSeconds = dispatch.phase === "search"
      ? Math.max(0, Math.ceil(POLICE.searchSeconds + dispatch.level * POLICE.extraSearch + POLICE.lostAfter - dispatch.unseen))
      : undefined;
    frame.searchArea = dispatch.phase === "search" ? dispatch : undefined;
    frame.objective=p.room?.message ?? (this.storeTarget?"Harbor Arms · Follow the diamond":!p.car && ARMS.weapons[s.selected][1] && !ammo.magazine && !ammo.reserve?"Out of ammo · Hold Tab + G for Harbor Arms":this.job?.objective);
    frame.destination=p.room ? undefined : this.storeTarget??this.job?.target;
    frame.money = this.economy.state.cash;
    frame.weapon = s.selected;
    frame.sight = !this.selecting && !p.car && !p.swims && !p.script && !p.blow && p.health > 0 && ARMS.weapons[s.selected][1]
      ? p.zoom > 1 ? "scope" : s.aim ? "aim" : "dot" : "";
    frame.sightGap = undefined;
    if (frame.sight && frame.sight !== "scope") {
      const projected = (shotSpread(s.selected, s.aim) + s.recoil * .4) * 50 / Math.tan(this.camera.fov * Math.PI / 360);
      frame.sightGap = Math.round((.5 + 5 * projected / (projected + 4.5)) * 10) / 10;
    }
    frame.reloading = s.reload > 0;
    frame.ammunition = !p.car && ARMS.weapons[s.selected][1] ? ammo.magazine : undefined;
    frame.reserve = !p.car && (ARMS.weapons[s.selected][1] || s.selected === "bottle") ? ammo.reserve : undefined;
  }

  save() {
    return { version: 1, incidents: this.incidents?.save(), residents: this.residents?.save(), armour:this.player.armour??0, pickup:this.job.stage, pickupReceipt:this.job.receipt, police: this.police.save(), arms: this.arms.save(), economy: this.economy.save(), street: this.street.save(), damage: this.damage.save() };
  }

  restore(value) {
    if (value?.version !== 1) return;
    try {
      this.player.armour=Number.isFinite(value.armour)?clamp(value.armour,0,100):0;
      this.arms.restore(value.arms, this.player.body);
      if (!this.arms.state.inventory.rifle.owned) this.arms.give("rifle", 40);
      this.economy.restore(value.economy);
      this.street.restore(value.street);
      this.damage.restore(value.damage);
      this.police.restore(value.police);
      this.incidents?.restore(value.incidents);
      this.residents?.restore(value.residents);
      this.job.restore(value.pickup, value.pickupReceipt);
      this.refreshWheel();
    } catch { /* Ignore incompatible gameplay data. */ }
  }

  checkpoint() {
    if (this.police.state.result !== "busted") return this.player.save();
    return { at: this.stationExit(), yaw: 0, health: 100, car: null };
  }

  stationExit() {
    return [station.x, plan.kerb + .08, station.z + 3.4];
  }

  restart(place) {
    this.threat=null;
    if (this.rocket) this.rocket.visible=false;
    this.player.pinned = false;
    this.police.clear(); this.police.resume();
    this.incidents?.close();
    if (this.incidentOfficer) { this.release(this.incidentOfficer); this.incidentOfficer = null; }
    this.storeTarget=undefined;
    this.player.armour = 0; this.player.blow = 0; this.player.action = null;
    this.player.restart();
    if (place === "station") {
      const at = this.stationExit();
      this.player.view(at,[at[0],1.55,at[2]-5]);
    }
  }
}
