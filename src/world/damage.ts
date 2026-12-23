import { DataTexture, FloatType, RGBAFormat, Vector3, Quaternion, MeshStandardNodeMaterial } from "three/webgpu";
import type { Node, NodeMaterial } from "three/webgpu";
import { attribute, cos, float, instanceIndex, int, ivec2, mix, mul,  positionGeometry, positionLocal, sin, textureLoad, vec3 } from "three/tsl";
import type { RigidBody } from "@dimforge/rapier3d-compat";

export const DAMAGE = {
  dentSlots: 3, minImpact: 650, crashScale: 76000, maxDent: .26, dentRadius: .83,
  lampAt: .13, windowAt: .28, bumperAt: .37, engineAt: .2, smokeAt: .54, fireAt: .97,
  abandonAt: .58, fireSeconds: 13, effectSeconds: .16, maxPull: .34, crashDelta: 2.6, crashGap: .12,
} as const;

export interface DamageCar {
  body: RigidBody;
  length: number;
  width: number;
  height: number;
  damageProfile?: {
    vent: readonly [number, number, number];
    glass: (at: Vector3, direction: Vector3, shot: boolean) => number;
    panel: (at: Vector3, direction: Vector3) => number;
    save: () => number[];
    restore: (pose?: number[]) => void;
  };
}
export interface CarDamageState {
  integrityLost: number;
  pull: number;
  power: number;
  lamps: number;
  windows: number;
  bumper: number;
  fire: number;
  exploded: boolean;
  driver: "drive" | "stop" | "flee";
  dirt: number;
  scratches: number;
  dents: Float32Array;
  panels: number;
  playerCaused: boolean;
}
export interface DamagePorts<C> {
  blast?: (car: C, x: number, y: number, z: number) => void;
  effect?: (kind: "smoke" | "fire" | "explosion" | "glass", car: C, x: number, y: number, z: number) => void;
  driver?: (car: C, action: "stop" | "flee", restoring?: boolean) => void;
  impact?: (car: C, x: number, y: number, z: number, severity: number) => void;
  panel?: (car: C, part: number) => void;
}
interface Entry<C> {
  id: string;
  car: C;
  state: CarDamageState;
  active: boolean;
  nextFx: number;
  cursor: number;
  previousDriver: CarDamageState["driver"];
  crashing: boolean;
  eventImpact: number;
  quietContact: number;
}

const clean = (): CarDamageState => ({
  integrityLost: 0, pull: 0, power: 1, lamps: 0, windows: 0, bumper: 0,
  fire: 0, exploded: false, driver: "drive", dirt: 0, scratches: 0, panels: 0, playerCaused: false,
  dents: new Float32Array(DAMAGE.dentSlots * 8),
});

export class Damage<C extends DamageCar> {
  readonly state = new Map<string, CarDamageState>();
  private readonly byCar = new Map<C, Entry<C>>();
  private readonly byBody = new Map<number, C>();
  private readonly byId = new Map<string, Entry<C>>();
  private readonly active: Entry<C>[] = [];
  private readonly local = new Vector3();
  private readonly inward = new Vector3();
  private readonly glass = new Vector3();
  private readonly inverse = new Quaternion();
  private time = 0;
  private readonly ports: DamagePorts<C>;
  constructor(ports: DamagePorts<C> = {}) { this.ports = ports; }

  add(id: string, car: C) {
    if (this.byId.has(id) || this.byCar.has(car)) throw new Error("Duplicate damage car " + id);
    const state = clean();
    const entry = { id, car, state, active: false, nextFx: 0, cursor: 0, previousDriver: "drive" as const, crashing: false, eventImpact: 0, quietContact: 0 };
    this.byId.set(id, entry);
    this.byCar.set(car, entry);
    this.byBody.set(car.body.handle, car);
    this.state.set(id, state);
    return state;
  }

  carForBody(handle: number) { return this.byBody.get(handle); }
  read(car: C) { return this.byCar.get(car)?.state; }

  private wake(entry: Entry<C>) {
    if (entry.active) return;
    entry.active = true;
    this.active.push(entry);
  }

  hit(car: C, x: number, y: number, z: number, inX: number, inY: number, inZ: number, joules: number,
    shot = false, playerCaused = false) {
    const entry = this.byCar.get(car);
    if (!entry || joules < DAMAGE.minImpact || entry.state.exploded) return false;
    const { state: s } = entry, p = car.body.translation(), q = car.body.rotation();
    this.inverse.set(q.x, q.y, q.z, q.w).invert();
    const at = this.local.set(x - p.x, y - p.y, z - p.z).applyQuaternion(this.inverse);
    const direction = this.inward.set(inX, inY, inZ).normalize().applyQuaternion(this.inverse);
    const severity = Math.min(.65, (joules - DAMAGE.minImpact) / DAMAGE.crashScale);
    if (severity > 0 && playerCaused) s.playerCaused = true;
    s.integrityLost = Math.min(1, s.integrityLost + severity);
    s.scratches = Math.min(1, s.scratches + severity * 2.2);
    s.dirt = Math.min(1, s.dirt + severity * .55);
    const enginePower = 1 - Math.max(0, s.integrityLost - DAMAGE.engineAt) / (1 - DAMAGE.engineAt);
    s.power = s.fire > 0 ? Math.min(.22, enginePower) : enginePower;
    s.pull = Math.max(-DAMAGE.maxPull, Math.min(DAMAGE.maxPull, s.pull + direction.x * severity));
    const side = at.x < 0 ? 0 : 1;
    const front = at.z >= 0;
    if (severity >= DAMAGE.lampAt && Math.abs(at.z) > car.length * .29) s.lamps |= 1 << (side + (front ? 0 : 2));
    if (car.damageProfile) {
      if (severity >= DAMAGE.windowAt || shot) {
        const pane = car.damageProfile.glass(this.glass.copy(at), direction, shot);
        if (pane && !(s.windows & pane)) {
          s.windows |= pane;
          const point = this.glass.applyQuaternion(this.inverse.invert()).add(p);
          this.ports.effect?.("glass", car, point.x, point.y, point.z);
        }
      }
      if (severity >= DAMAGE.bumperAt) {
        const part = car.damageProfile.panel(at, direction);
        if (part && !(s.panels & part)) {
          s.panels |= part;
          this.ports.panel?.(car, part);
        }
        if (part) at.y = Math.min(at.y, .56);
      }
    } else if (severity >= DAMAGE.windowAt && at.y > car.height * .48 && !(s.windows & (1 << side))) {
      s.windows |= 1 << side;
      this.ports.effect?.("glass", car, x, y, z);
    }
    if (severity >= DAMAGE.bumperAt && Math.abs(at.z) > car.length * .3) s.bumper = front ? 1 : -1;
    if (s.integrityLost >= DAMAGE.abandonAt && s.driver === "drive") s.driver = "stop";

    this.mark(entry, at, direction, severity);
    this.wake(entry);
    return true;
  }

  private mark(entry: Entry<C>, at: Vector3, direction: Vector3, severity: number, scrape = false) {
    const dst = entry.cursor * 8, d = entry.state.dents;
    entry.cursor = (entry.cursor + 1) % DAMAGE.dentSlots;
    d[dst] = at.x;
    d[dst + 1] = at.y;
    d[dst + 2] = at.z;
    d[dst + 3] = DAMAGE.dentRadius * (.55 + severity);
    const depth = scrape ? 0 : Math.min(DAMAGE.maxDent, severity * .55);
    d[dst + 4] = direction.x * depth;
    d[dst + 5] = direction.y * depth;
    d[dst + 6] = direction.z * depth;
    d[dst + 7] = severity;
  }

  /** Feed the largest contact force for this car, once per fixed step, in newtons. */
  contact(car: C, x: number, y: number, z: number, nx: number, ny: number, nz: number, force: number, dt: number,
    playerCaused = false) {
    // For a crash the impulse divided by mass estimates change in speed.
    const entry = this.byCar.get(car);
    if (!entry || entry.state.exploded) return false;
    const mass = Math.max(1, car.body.mass()), delta = force * dt / mass;
    // Parking bumps and loaded tyres scraping a kerb carry force without a crash-sized change in speed.
    const joules = .5 * mass * Math.max(0, delta ** 2 - DAMAGE.crashDelta ** 2);
    if (delta < .85 || (!car.damageProfile && joules < DAMAGE.minImpact * .5)) {
      // One empty solver frame can occur during the same scrape or bounce.
      if (entry.crashing && (entry.quietContact += dt) >= DAMAGE.crashGap) {
        entry.crashing = false;
        entry.eventImpact = 0;
      }
      return false;
    }
    const first = !entry.crashing;
    const extra = first ? joules : Math.max(0, joules - entry.eventImpact);
    entry.crashing = true;
    entry.quietContact = 0;
    entry.eventImpact = Math.max(entry.eventImpact, joules);
    const damaged = this.hit(car, x, y, z, nx, ny, nz, extra, false, playerCaused);
    if (damaged) {
      this.ports.impact?.(car, x, y, z, Math.min(1, extra / DAMAGE.crashScale + .2));
    } else if (first && car.damageProfile) {
      const q = car.body.rotation(), p = car.body.translation();
      this.inverse.set(q.x, q.y, q.z, q.w).invert();
      const at = this.local.set(x - p.x, y - p.y, z - p.z).applyQuaternion(this.inverse);
      if (at.y < .12) return false;
      // The solver reports the lower corner of the belt collider first.
      at.y = Math.max(.28, at.y);
      this.mark(entry, at, this.inward.set(0, 0, 0), .09, true);
      this.ports.impact?.(car, x, y, z, .12);
    }
    return damaged;
  }

  ignite(car: C, playerCaused: boolean) {
    const entry = this.byCar.get(car), s = entry?.state;
    if (!entry || !s || s.exploded || s.fire > 0) return;
    s.fire = DAMAGE.fireSeconds - 3;
    s.power = Math.min(.22, s.power);
    if (s.driver === "drive") s.driver = "stop";
    s.playerCaused ||= playerCaused;
    this.wake(entry);
  }

  dirt(car: C, amount: number) {
    const s = this.byCar.get(car)?.state;
    if (s && Number.isFinite(amount)) s.dirt = Math.max(0, Math.min(1, s.dirt + amount));
  }

  step(dt: number) {
    this.time += dt;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i], s = e.state;
      const fire = s.fire > 0 || s.integrityLost >= DAMAGE.fireAt;
      if (s.driver === "stop") {
        const v = e.car.body.linvel();
        if (Math.hypot(v.x, v.z) < 1.1) s.driver = "flee";
      }
      if (s.driver !== e.previousDriver && s.driver !== "drive") {
        e.previousDriver = s.driver;
        this.ports.driver?.(e.car, s.driver);
      }
      if (fire && !s.exploded) s.fire += dt;
      if (!s.exploded && s.fire >= DAMAGE.fireSeconds) {
        s.exploded = true;
        s.power = 0;
        s.lamps = 15;
        s.windows = e.car.damageProfile ? 15 : 3;
        if (s.driver !== "flee") {
          s.driver = e.previousDriver = "flee";
          this.ports.driver?.(e.car, "flee");
        }
        if (e.car.damageProfile && !(s.panels & 1)) {
          s.panels |= 1;
          this.ports.panel?.(e.car, 1);
        }
        const p = e.car.body.translation();
        this.ports.blast?.(e.car, p.x, p.y + .55, p.z);
        this.ports.effect?.("explosion", e.car, p.x, p.y + .55, p.z);
      } else if (!s.exploded && (fire || s.integrityLost >= DAMAGE.smokeAt) && this.time >= e.nextFx) {
        e.nextFx = this.time + DAMAGE.effectSeconds;
        const p = e.car.body.translation();
        const q = e.car.body.rotation();
        this.inverse.set(q.x,q.y,q.z,q.w);
        const vent = (e.car.damageProfile
          ? this.local.set(...e.car.damageProfile.vent)
          : this.local.set(0, Math.min(1.05,e.car.height*.62), e.car.length*.32)).applyQuaternion(this.inverse);
        this.ports.effect?.(fire ? "fire" : "smoke", e.car, p.x+vent.x, p.y+vent.y, p.z+vent.z);
      }
      if ((s.exploded || !fire && s.integrityLost < DAMAGE.smokeAt) && s.driver !== "stop") {
        e.active = false;
        // A blast can append an ignited car while this row is being advanced.
        const last = this.active.pop()!;
        if (i < this.active.length) this.active[i] = last;
      }
    }
  }

  save() {
    return Array.from(this.byId.values(), e => ({
      id: e.id, cursor: e.cursor, ...e.state, dents: Array.from(e.state.dents),
      pose: e.state.dents.some(Boolean) || e.state.fire > 0 || e.state.exploded ? e.car.damageProfile?.save() : undefined,
    }));
  }
  restore(saved: ReturnType<Damage<C>["save"]>) {
    this.active.length = 0;
    for (const e of this.byId.values()) {
      Object.assign(e.state, clean());
      e.car.damageProfile?.restore();
      e.active = e.crashing = false;
      e.eventImpact = e.quietContact = e.cursor = e.nextFx = 0;
      e.previousDriver = "drive";
    }
    for (const { id, dents, cursor, pose, ...data } of saved ?? []) {
      const e = this.byId.get(id);
      if (!e) continue;
      Object.assign(e.state, data);
      if (e.state.exploded) e.state.driver = "flee";
      e.cursor = Number.isInteger(cursor) && cursor >= 0 && cursor < DAMAGE.dentSlots ? cursor : 0;
      e.state.dents.set(dents.slice(0, e.state.dents.length));
      if (pose) e.car.damageProfile?.restore(pose);
      if (e.state.driver === "stop" || !e.state.exploded && (e.state.fire > 0 || e.state.integrityLost >= DAMAGE.smokeAt)) this.wake(e);
      if (e.state.driver === "flee") {
        e.previousDriver = "flee";
        this.ports.driver?.(e.car, "flee", true);
      }
    }
  }
}

/** One row per visible car and one bank per compacted draw order. */
export class DamageInstances {
  readonly texels: Float32Array;
  readonly texture: DataTexture;
  private readonly stride = (2 + DAMAGE.dentSlots * 2) * 4;
  constructor(count: number) {
    this.texels = new Float32Array(this.stride * count);
    this.texture = new DataTexture(this.texels, this.stride / 4, count, RGBAFormat, FloatType);
    this.texture.needsUpdate = true;
  }
  /** heading: which way the car points, so that dents turn with it. */
  write(slot: number, state: CarDamageState | undefined, heading: { x: number; z: number }, door = 0) {
    const i = slot * this.stride, data = this.texels;
    data[i] = state?.dirt ?? 0;
    data[i + 1] = state?.scratches ?? 0;
    data[i + 2] = state?.lamps ?? 0;
    data[i + 3] = state?.windows ?? 0;
    if (state) data.set(state.dents, i + 4);
    else data.fill(0, i + 4, i + this.stride);
    data[i + this.stride - 4] = heading.x;
    data[i + this.stride - 3] = heading.z;
    data[i + this.stride - 2] = door;
  }
  upload() { this.texture.needsUpdate = true; }
}

export function damageMaterial(material: NodeMaterial, surface: "body" | "glass" | "shadow", bank: DamageInstances, hingeX = 0, hingeZ = 0) {
  const m = material.clone();
  const row = int(instanceIndex);
  const read = (slot: number) => textureLoad(bank.texture, ivec2(slot, row));
  const wear = read(0);
  let dent: Node<"vec3"> = vec3(0);
  let scar: Node<"float"> = float(0);
  for (let i = 0; i < DAMAGE.dentSlots; i++) {
    const at = read(1 + i * 2), push = read(2 + i * 2);
    const falloff = float(1).sub(positionGeometry.distance(at.xyz).div(at.w.max(.001))).clamp(0, 1);
    dent = dent.add(push.xyz.mul(falloff.pow(2)));
    scar = scar.max(falloff.mul(push.w));
  }
  // positionLocal already carries the place of this copy: add to it, never replace it
  const way = read(1 + DAMAGE.dentSlots * 2);
  if (hingeX) {
    const panel = attribute("doorSide", "float");
    const angle = way.z.mul(panel).max(0).mul(panel).mul(-1.08);
    const x = positionGeometry.x.sub(panel.mul(hingeX)), z = positionGeometry.z.sub(hingeZ);
    const delta = cos(angle).sub(1), swing = sin(angle);
    dent = dent.add(vec3(x.mul(delta).add(z.mul(swing)), 0, z.mul(delta).sub(x.mul(swing))));
  }
  m.positionNode = positionLocal.add(vec3(dent.x.mul(way.y).add(dent.z.mul(way.x)), dent.y, dent.z.mul(way.y).sub(dent.x.mul(way.x))));
  const side = positionGeometry.x.greaterThanEqual(0).select(float(1), float(0));
  const rear = positionGeometry.z.lessThan(0).select(float(2), float(0));
  if (surface === "glass") {
    const broken = wear.w.div(float(2).pow(side)).floor().mod(2);
    m.opacityNode = mul(m.opacityNode as ReturnType<typeof float> ?? float(1), float(1).sub(broken));
    m.alphaTest = Math.max(m.alphaTest, .01);
  }
  if (surface === "body") {
    const damagedLamp = wear.z.div(float(2).pow(side.add(rear))).floor().mod(2);
    if (m instanceof MeshStandardNodeMaterial && m.emissiveNode) m.emissiveNode = mul(m.emissiveNode as ReturnType<typeof vec3>, float(1).sub(damagedLamp));
    if (m.colorNode) {
      const scratches = sin(positionGeometry.y.mul(840).add(positionGeometry.z.mul(95))).abs().pow(44).mul(scar).mul(wear.y);
      m.colorNode = mix(mix(vec3(m.colorNode as ReturnType<typeof vec3>), vec3(.11, .08, .055), wear.x.mul(.43)), vec3(.32, .31, .28), scratches);
    }
  }
  return m;
}
