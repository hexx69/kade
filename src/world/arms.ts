import RAPIER from "@dimforge/rapier3d-compat";
import type { Collider, RigidBody, World } from "@dimforge/rapier3d-compat";
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from "three/webgpu";

export const ARMS = {
  optics: { rifle: 3 },
  aimDistance: 1.36, aimShoulder: .43, aimFov: 46, pickupRadius: 1.5, pickups: 36,
  throws: 8, throwSpeed: 15, fall: 9.81, throwSeconds: 4, maxReserve: 360, spreadAim: .43,
  // name, magazine, interval, reload, reach, spread, damage, pellets, automatic, kick
  weapons: {
    fists: ["Hands", 0, .48, 0, 1.36, .025, 14, 1, false, .012],
    knife: ["Cinder Edge", 0, .52, 0, 1.58, .018, 29, 1, false, .013],
    bat: ["Yardstick", 0, .72, 0, 2.02, .035, 39, 1, false, .025],
    pistol: ["Morrow Nine", 12, .25, 1.2, 90, .022, 32, 1, false, .055],
    smg: ["Switchhouse", 24, .086, 1.6, 75, .045, 21, 1, true, .036],
    shotgun: ["Tinbell", 6, .78, 2.1, 55, .10, 14, 7, false, .115],
    rifle: ["Long Acre", 20, .16, 1.75, 135, .017, 48, 1, true, .068],
    bottle: ["Glass Bottle", 0, .76, 0, 1, 0, 18, 1, false, .029],
  },
} as const;

export type Weapon = keyof typeof ARMS.weapons;
export const firearmGrip = { y: -.028, z: -.018 };
export function shotSpread(key: Weapon, aimed: boolean) {
  return ARMS.weapons[key][5] * (aimed ? ARMS.spreadAim / magnification(key) : 1);
}
export type Surface = "person" | "car" | "glass" | "metal" | "wood" | "stone" | "soil" | "water";
export type ArmsEffect = "muzzle" | "case" | "tracer" | "impact" | "throw" | "shatter" | "dry" | "reload" | "swing";
export interface ArmsInput {
  enabled: boolean; tap?: boolean; aim: boolean; fire: boolean; reload: boolean;
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  owner?: RigidBody;
}
export interface ArmsPorts {
  hit: (collider: Collider, weapon: Weapon, power: number, x: number, y: number, z: number, dx: number, dy: number, dz: number) => Surface;
  effect?: (effect: ArmsEffect, weapon: Weapon, x: number, y: number, z: number, dx: number, dy: number, dz: number, surface?: Surface, distance?: number) => void;
  fired?: (weapon: Weapon, x: number, y: number, z: number) => void;
}
export function magnification(key: Weapon) {
  return key === "rifle" ? ARMS.optics.rifle : 1;
}
const WEAPONS = Object.keys(ARMS.weapons) as Weapon[];
const inventory = () => Object.fromEntries(WEAPONS.map(key => [key, { owned: key === "fists", magazine: 0, reserve: 0 }])) as Record<Weapon, { owned: boolean; magazine: number; reserve: number }>;
const objects = (length: number) => Array.from({ length }, () => ({ seconds: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, owner: undefined as RigidBody | undefined }));
const pickups = () => Array.from({ length: ARMS.pickups }, () => ({ active: false, weapon: "fists" as Weapon, amount: 0, x: 0, y: 0, z: 0 }));

export class Arms {
  readonly state = {
    selected: "fists" as Weapon, inventory: inventory(), pickups: pickups(), reload: 0, cooldown: 0,
    recoil: 0, aim: false, random: 734287,
  };
  readonly thrown = objects(ARMS.throws);
  private pressed = false;
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  private readonly world: World;
  private readonly port: ArmsPorts;
  constructor(world: World, port: ArmsPorts) { this.world = world; this.port = port; }

  give(key: Weapon, rounds = 0) {
    const ammo = this.state.inventory[key], cap = ARMS.weapons[key][1];
    const available = Math.max(0, Math.floor(rounds));
    if (!ammo.owned && cap) ammo.magazine = Math.min(cap, available);
    ammo.reserve = Math.min(ARMS.maxReserve, ammo.reserve + (ammo.owned ? available : available - ammo.magazine));
    ammo.owned = true;
  }
  equip(key: Weapon) {
    if (!this.state.inventory[key].owned) return false;
    if (key !== this.state.selected) this.state.reload = 0;
    this.state.selected = key;
    return true;
  }
  place(weapon: Weapon, amount: number, x: number, y: number, z: number) {
    for (const p of this.state.pickups) if (!p.active) {
      p.active = true; p.weapon = weapon; p.amount = amount;
      p.x = x; p.y = y; p.z = z;
      return true;
    }
    return false;
  }
  collect(x: number, y: number, z: number) {
    for (const p of this.state.pickups) if (p.active && Math.hypot(p.x - x, p.y - y, p.z - z) < ARMS.pickupRadius) {
      this.give(p.weapon, p.amount);
      p.active = false;
    }
  }
  private random() {
    const s = this.state;
    s.random = (1664525 * s.random + 1013904223) >>> 0;
    return s.random / 4294967296 - .5;
  }
  private trace(key: Weapon, damage: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, range: number, owner: RigidBody | undefined, tracer: boolean) {
    const r = this.ray;
    r.origin.x = x; r.origin.y = y; r.origin.z = z;
    r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    // Crowd uses sensor capsules. Keep them in the ray query.
    const hit = this.world.castRay(r, range, true, undefined, undefined, undefined, owner);
    const d = hit?.timeOfImpact ?? range;
    if (tracer) this.port.effect?.("tracer", key, x, y, z, dx, dy, dz, undefined, d);
    if (!hit) return false;
    const atX = x + dx * d, atY = y + dy * d, atZ = z + dz * d;
    const surface = this.port.hit(hit.collider, key, damage, atX, atY, atZ, dx, dy, dz);
    this.port.effect?.(key === "bottle" ? "shatter" : "impact", key, atX, atY, atZ, dx, dy, dz, surface);
    return true;
  }

  step(dt: number, input: ArmsInput) {
    const s = this.state;
    for (const b of this.thrown) {
      if (b.seconds <= 0) continue;
      b.seconds -= dt;
      b.dy -= ARMS.fall * dt;
      const speed = Math.hypot(b.dx, b.dy, b.dz) || 1;
      if (this.trace("bottle", ARMS.weapons.bottle[6], b.x, b.y, b.z, b.dx / speed, b.dy / speed, b.dz / speed, dt * speed, b.owner, false)) b.seconds = 0;
      else { b.x += b.dx * dt; b.y += b.dy * dt; b.z += b.dz * dt; }
    }
    s.aim = input.enabled && input.aim;
    s.recoil *= Math.exp(-dt * 15);
    s.cooldown = Math.max(0, s.cooldown - dt);
    const tap = input.tap ?? (input.fire && !this.pressed);
    this.pressed = input.fire;
    const key = s.selected, spec = ARMS.weapons[key], ammo = s.inventory[key];
    if (s.reload > 0) {
      s.reload = Math.max(0, s.reload - dt);
      if (!s.reload) {
        const count = Math.min(spec[1] - ammo.magazine, ammo.reserve);
        ammo.magazine += count;
        ammo.reserve -= count;
      }
      return;
    }
    if (!input.enabled) return;
    if (input.reload && ammo.magazine < spec[1] && ammo.reserve > 0) {
      s.reload = spec[3];
      this.port.effect?.("reload", key, input.x, input.y, input.z, 0, 0, 0);
      return;
    }
    if (s.cooldown || !(tap || spec[8] && input.fire)) return;
    const { x, y, z, dx, dy, dz, owner } = input;
    const n = Math.hypot(dx, dy, dz);
    if (n < .001) return;
    if (spec[1] && ammo.magazine <= 0 || key === "bottle" && ammo.reserve <= 0) {
      if (tap) this.port.effect?.("dry", key, x, y, z, 0, 0, 0);
      return;
    }
    if (key === "bottle") {
      let slot = -1;
      for (let i = 0; i < this.thrown.length; i++) if (this.thrown[i].seconds <= 0) { slot = i; break; }
      if (slot < 0) return;
      const b = this.thrown[slot], speed = ARMS.throwSpeed / n;
      b.x = x; b.y = y; b.z = z; b.dx = dx * speed; b.dy = dy * speed + 1.2; b.dz = dz * speed;
      b.owner = owner;
      b.seconds = ARMS.throwSeconds;
      ammo.reserve--;
      this.port.effect?.("throw", key, x, y, z, dx, dy, dz);
    } else {
      if (spec[1]) {
        ammo.magazine--;
        this.port.effect?.("muzzle", key, x, y, z, dx / n, dy / n, dz / n);
        this.port.effect?.("case", key, x, y, z, dz / n, .6, -dx / n);
      } else this.port.effect?.("swing", key, x, y, z, dx / n, dy / n, dz / n);
      const spread = shotSpread(key, s.aim);
      const h = Math.hypot(dx, dz), rx = h > .001 ? dz / h : 1, rz = h > .001 ? -dx / h : 0;
      for (let i = 0; i < spec[7]; i++) {
        const side = this.random() * spread * 2, up = this.random() * spread * 2 + s.recoil;
        const px = dx / n + side * rx + up * dy / n * rz;
        const py = dy / n + up * h / n;
        const pz = dz / n + side * rz - up * dy / n * rx;
        const len = Math.hypot(px, py, pz);
        this.trace(key, spec[6], x, y, z, px / len, py / len, pz / len, spec[4], owner, spec[1] > 0 && i === 0);
      }
    }
    s.recoil = Math.min(.19, s.recoil + spec[9]);
    s.cooldown = spec[2];
    this.port.fired?.(key, x, y, z);
  }
  save() {
    return { ...structuredClone(this.state), thrown: this.thrown.map(({ owner: _owner, ...p }) => p) };
  }
  restore(saved: ReturnType<Arms["save"]>, owner?: RigidBody) {
    const s = this.state;
    for (const key of WEAPONS) Object.assign(s.inventory[key], saved.inventory[key]);
    for (let i = 0; i < s.pickups.length; i++) Object.assign(s.pickups[i], saved.pickups[i]);
    s.selected = saved.selected;
    s.cooldown = saved.cooldown;
    s.reload = saved.reload;
    s.recoil = saved.recoil;
    s.random = saved.random;
    s.aim = false;
    this.pressed = false;
    for (let i = 0; i < this.thrown.length; i++) {
      const b = this.thrown[i], p = saved.thrown?.[i];
      if (p) Object.assign(b, p);
      else b.seconds = 0;
      b.owner = owner;
    }
  }
}

/** Original low-poly prop set. Local forward is +Z. Build once and reuse for held and pickup props. */
export function weaponModels() {
  const iron = new MeshStandardMaterial({ color: 0x353942, metalness: .65, roughness: .55 });
  const grip = new MeshStandardMaterial({ color: 0x28231f, roughness: .85 });
  const wood = new MeshStandardMaterial({ color: 0x976747, roughness: .68 });
  const glass = new MeshStandardMaterial({ color: 0x456451, metalness: .14, roughness: .28 });
  const models = {} as Record<Weapon, Group>;
  function box(g: Group, w: number, h: number, l: number, y: number, z: number, mat = iron) {
    const m = new Mesh(new BoxGeometry(w, h, l), mat);
    m.position.set(0, y, z);
    g.add(m);
    return m;
  }
  function tube(g: Group, top: number, bottom: number, l: number, y: number, z: number, mat = iron) {
    const m = new Mesh(new CylinderGeometry(top, bottom, l, 10), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(0, y, z);
    g.add(m);
  }
  for (const key of WEAPONS) {
    const g = models[key] = new Group();
    g.name = ARMS.weapons[key][0];
    if (key === "fists") {
      g.add(new Mesh(new SphereGeometry(.06, 8, 6), grip));
    } else if (key === "knife") {
      box(g, .034, .029, .105, 0, -.008, grip);
      box(g, .075, .018, .019, 0, .051);
      const tip = new Mesh(new CylinderGeometry(0, .051, .174, 4), iron);
      tip.rotation.x = Math.PI / 2;
      tip.scale.z = .18;
      tip.position.z = .139;
      g.add(tip);
    } else if (key === "bat") {
      tube(g, .014, .021, .20, 0, .05, grip);
      tube(g, .036, .014, .43, 0, .365, wood);
      tube(g, .033, .036, .12, 0, .64, wood);
    } else if (key === "bottle") {
      tube(g, .038, .038, .155, 0, .07, glass);
      tube(g, .014, .038, .045, 0, .17, glass);
      tube(g, .016, .014, .07, 0, .225, glass);
    } else {
      const receiver = key === "pistol" ? .18 : key === "smg" ? .29 : .41;
      const barrel = key === "pistol" ? .03 : key === "smg" ? .14 : .33;
      box(g, .041, .054, receiver, .047, receiver * .22);
      box(g, .044, .019, receiver * .92, .078, receiver * .23, key === "shotgun" ? wood : grip);
      box(g, .033, .11, .061, firearmGrip.y, firearmGrip.z, grip).rotation.x = -.21;
      tube(g, .012, .013, barrel, .054, receiver * .72 + barrel * .5);
      box(g, .012, .012, .014, .081, receiver * .65);
      box(g, .019, .009, .019, .084, -receiver * .22);
      // Keep the negative space of the guard readable in the shoulder camera.
      box(g, .024, .008, .065, -.028, .042);
      box(g, .024, .041, .009, -.008, .073).rotation.x = -.24;
      box(g, .009, .021, .009, -.002, .035, grip).rotation.x = .26;
      for (let i = 0; i < 4; i++) box(g, .044, .018, .004, .056, -receiver * .17 + i * .011, grip).rotation.x = -.18;
      if (key === "pistol") {
        box(g, .038, .012, .068, -.084, -.03);
        box(g, .037, .024, receiver * .55, .013, receiver * .46, grip);
      }
      if (magnification(key) > 1) {
        box(g, .028, .026, .115, .085, .04);
        tube(g, .023, .023, .18, .115, .04);
        tube(g, .035, .024, .055, .115, .15);
        tube(g, .03, .03, .045, .115, -.064);
        tube(g, .027, .027, .004, .115, -.088, glass);
      }
      if (key !== "pistol") {
        box(g, .046, .047, .2, .028, -receiver * .28 - .11, key === "shotgun" ? wood : grip);
        box(g, .039, .05, .114, .023, receiver * .65 + .06, key === "shotgun" ? wood : grip);
        if (key !== "shotgun") box(g, .031, .133, .049, -.028, receiver * .26).rotation.x = .09;
        if (key === "shotgun") {
          const fore = receiver * .65 + .06;
          for (let i = 0; i < 5; i++) box(g, .043, .039, .007, .023, fore - .04 + i * .02, wood);
        } else {
          box(g, .056, .073, .028, .023, -receiver * .28 - .204, grip);
          box(g, .051, .026, .137, .059, receiver * .58 + .072, grip);
        }
      }
    }
  }
  return models;
}

/** Construct on the click that unlocks the existing AudioContext. Echo taps are shared. */
export class ArmsSound {
  private readonly context: AudioContext;
  private readonly output: GainNode;
  private readonly samples: AudioBuffer[];
  constructor(context: AudioContext) {
    this.context = context;
    this.output = context.createGain();
    this.output.gain.value = .45;
    this.output.connect(context.destination);
    for (const time of [.038, .091, .163]) {
      const delay = context.createDelay(.25), gain = context.createGain();
      delay.delayTime.value = time;
      gain.gain.value = .014 / time;
      this.output.connect(delay).connect(gain).connect(context.destination);
    }
    this.samples = WEAPONS.map((key, index) => {
      const loud = ARMS.weapons[key][1] > 0;
      const sample = context.createBuffer(1, Math.ceil(context.sampleRate * (loud ? .18 : .13)), context.sampleRate);
      const a = sample.getChannelData(0);
      let seed = 59, previous = 0;
      for (let i = 0; i < a.length; i++) {
        const t = i / context.sampleRate;
        seed = (1664525 * seed + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        previous += (noise - previous) * (loud ? .28 : .1);
        a[i] = (noise * Math.exp(-t * (loud ? 71 : 35)) * .53 + previous * Math.exp(-t * 31) + Math.sin(t * (415 + 55 * index)) * Math.exp(-t * 43) * .18) * (loud ? .9 : .24);
      }
      return sample;
    });
  }
  play(key: Weapon, gain = 1) {
    const source = this.context.createBufferSource();
    source.buffer = this.samples[WEAPONS.indexOf(key)];
    source.playbackRate.value = gain;
    source.connect(this.output);
    source.start();
  }
}
