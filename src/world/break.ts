import RAPIER from "@dimforge/rapier3d-compat";
import type { Collider, RigidBody, World } from "@dimforge/rapier3d-compat";
import { Matrix4, Quaternion, Vector3 } from "three/webgpu";
import type { InstancedMesh } from "three/webgpu";

export const BREAK = {
  slots: 120, restoreSeconds: 90, scanSeconds: .5, restoreDistance: 35, clearSeconds: .18,
  trunkLimit: .34, highProbe: .36, lowProbe: .12, restitution: .08, friction: .65, residualClearance: .09,
  kinds: {
    lamp: [3900, 98, "spark"], signal: [4800, 122, "spark"], sign: [1000, 26, "spark"],
    hydrant: [3100, 76, "water"], meter: [980, 31, "spark"], tree: [2400, 112, "wood"],
    rail: [4100, 110, "metal"], fence: [1600, 44, "wood"], glass: [220, 28, "glass"],
    news: [1300, 54, "paper"], bin: [650, 22, "paper"], bag: [90, 4, "paper"],
    box: [140, 6, "paper"], barrel: [500, 24, "water"], cone: [60, 4, "plastic"],
  },
} as const;

export type StreetKind = keyof typeof BREAK.kinds;
export type BreakEffect = (kind: typeof BREAK.kinds[StreetKind][2], x: number, y: number, z: number, dx: number, dz: number, jet: boolean) => void;
export type InstanceRef = readonly [InstancedMesh, number];
export interface StreetPiece {
  id: string;
  kind: StreetKind;
  x: number; y: number; z: number; yaw: number;
  hx: number; hy: number; hz: number;
  colliders: readonly Collider[];
  meshes?: readonly InstanceRef[];
  looseBody?: RigidBody;
  diameter?: number;
  light?: (on: boolean) => void;
}
interface Piece extends StreetPiece {
  matrices: Matrix4[];
  slot: number;
  brokenAt: number;
  jetAt: number;
  pendingIndex: number;
}
function boundsFor(piece: StreetPiece) {
  return new RAPIER.Cuboid(piece.hx, piece.hy, piece.hz);
}

export function streetKind(name: string): StreetKind | undefined {
  if (/^(streetlight|lamp)/.test(name)) return "lamp";
  if (/^(signal|traffic_light)/.test(name)) return "signal";
  if (/^sign_/.test(name)) return "sign";
  if (/^(hydrant|meter|cone|barrel|tree)/.test(name)) {
    if (name.startsWith("tree")) return "tree";
    if (name.startsWith("hydrant")) return "hydrant";
    if (name.startsWith("meter")) return "meter";
    if (name.startsWith("cone")) return "cone";
    return "barrel";
  }
  if (/^(bin|dumpster)/.test(name)) return "bin";
  if (/^bag/.test(name)) return "bag";
  if (/^(carton|box)/.test(name)) return "box";
  if (/^(fence|barrier)/.test(name)) return "fence";
  if (/^rail/.test(name)) return "rail";
  if (/^(news|paperbox)/.test(name)) return "news";
  if (/^(shelter_glass|busstop_glass)/.test(name)) return "glass";
}

export class StreetBreaks {
  readonly state = { time: 0 };
  private readonly byId = new Map<string, Piece>();
  private readonly byCollider = new Map<number, Piece>();
  private readonly pending: Piece[] = [];
  private readonly pool;
  private readonly free: Int16Array;
  private available = BREAK.slots as number;
  private readonly position = new Vector3();
  private readonly center = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly rad = new Vector3(1, 1, 1);
  private readonly matrix = new Matrix4();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);
  private readonly velocity = { x: 0, y: 0, z: 0 };
  private readonly spin = { x: 0, y: 0, z: 0 };
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  private scanAt = 0;

  constructor(privateWorld: World, effect?: BreakEffect) {
    this.world = privateWorld;
    this.effect = effect;
    this.free = Int16Array.from({ length: BREAK.slots }, (_, i) => BREAK.slots - 1 - i);
    this.pool = Array.from({ length: BREAK.slots }, () => {
      const body = privateWorld.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setEnabled(false).setAngularDamping(.65));
      const collider = privateWorld.createCollider(RAPIER.ColliderDesc.cuboid(.1, .1, .1).setFriction(BREAK.friction).setRestitution(BREAK.restitution), body);
      return { body, collider, solidAt: 0, drawnSleeping: false };
    });
  }
  private readonly world: World;
  private readonly effect?: BreakEffect;

  register(source: StreetPiece) {
    if (this.byId.has(source.id)) throw new Error("Duplicate street id " + source.id);
    if (source.kind === "tree" && (source.diameter ?? 2 * Math.min(source.hx, source.hz)) >= BREAK.trunkLimit) return;
    const piece: Piece = { ...source, matrices: [], slot: -1, brokenAt: -1, pendingIndex: -1, jetAt: 0 };
    // getMatrixAt writes into its argument.
    if (source.meshes) for (let i = 0; i < source.meshes.length; i++) {
      const [mesh, index] = source.meshes[i];
      mesh.getMatrixAt(index, piece.matrices[i] = new Matrix4());
    }
    for (const c of source.colliders) this.byCollider.set(c.handle, piece);
    this.byId.set(piece.id, piece);
  }

  private draw(piece: Piece, pose: Matrix4 | null) {
    const refs = piece.meshes;
    if (!refs) return;
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i];
      ref[0].setMatrixAt(ref[1], pose === this.hidden ? this.hidden : pose ? this.matrix.multiplyMatrices(pose, piece.matrices[i]) : piece.matrices[i]);
      ref[0].instanceMatrix.needsUpdate = true;
    }
  }

  private fracture(piece: Piece, dx: number, dz: number, speed: number, visual = true, falling = visual) {
    if (piece.brokenAt >= 0) return;
    piece.brokenAt = this.state.time;
    piece.jetAt = this.state.time;
    piece.pendingIndex = this.pending.length;
    this.pending.push(piece);
    if (piece.looseBody) piece.looseBody.setEnabled(false);
    else for (let i = 0; i < piece.colliders.length; i++) piece.colliders[i].setEnabled(false);
    piece.light?.(false);
    this.draw(piece, this.hidden);
    const kind = piece.kind;
    if (visual) this.effect?.(BREAK.kinds[kind][2], piece.x, piece.y + piece.hy, piece.z, dx, dz, false);
    if (!falling || !this.available || kind === "glass" || kind === "bag" || kind === "box") return;
    const slot = this.free[--this.available];
    piece.slot = slot;
    const p = this.pool[slot];
    p.drawnSleeping = false;
    p.solidAt = this.state.time + BREAK.clearSeconds;
    p.collider.setSensor(speed > 0);
    p.collider.setShape(boundsFor(piece));
    p.collider.setMass(BREAK.kinds[kind][1]);
    this.position.set(piece.x, piece.y + piece.hy, piece.z);
    this.rotation.set(0, Math.sin(piece.yaw / 2), 0, Math.cos(piece.yaw / 2));
    p.body.setTranslation(this.position, false);
    p.body.setRotation(this.rotation, false);
    this.velocity.x = dx * speed;
    this.velocity.y = Math.min(2, speed * .18);
    this.velocity.z = dz * speed;
    this.spin.x = dz * speed / Math.max(.4, piece.hy);
    this.spin.z = -dx * speed / Math.max(.4, piece.hy);
    p.body.setEnabled(true);
    p.body.setLinvel(this.velocity, true);
    p.body.setAngvel(this.spin, true);
  }

  strike(handle: number, joules: number, dx: number, dz: number) {
    const piece = this.byCollider.get(handle);
    if (!piece || piece.brokenAt >= 0) return false;
    const [threshold, mass] = BREAK.kinds[piece.kind];
    const strength = piece.kind === "tree" ? threshold * Math.max(.25, ((piece.diameter ?? 2 * Math.min(piece.hx, piece.hz)) / .16) ** 2) : threshold;
    if (joules < strength) return false;
    this.fracture(piece, dx, dz, Math.min(12, Math.sqrt(2 * (joules - strength) / mass) + .5));
    return true;
  }

  /** Before the world step, but after the car controller. Reach is the nose plus one timestep of travel. */
  vehicle(body: RigidBody, nose: number, halfWidth: number, forwardX: number, forwardZ: number, dt: number) {
    const velocity = body.linvel();
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed < .35) return;
    const mass = body.mass(), p = body.translation(), dx = velocity.x / speed, dz = velocity.z / speed;
    const direction = dx * forwardX + dz * forwardZ >= 0 ? 1 : -1;
    const r = this.ray;
    r.dir.x = dx;
    r.dir.z = dz;
    let retained = speed;
    for (let i = -1; i <= 1; i++) {
      r.origin.x = p.x + forwardZ * halfWidth * .8 * i;
      r.origin.z = p.z - forwardX * halfWidth * .8 * i;
      const range = nose * Math.max(.3, direction * (dx * forwardX + dz * forwardZ)) + speed * dt + BREAK.residualClearance;
      r.origin.y = p.y + BREAK.highProbe;
      let hit = this.world.castRay(r, range, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, body);
      if (!hit) {
        r.origin.y = p.y + BREAK.lowProbe;
        hit = this.world.castRay(r, range, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, body);
      }
      if (!hit) continue;
      const piece = this.byCollider.get(hit.collider.handle);
      if (!piece) continue;
      const objectMass = BREAK.kinds[piece.kind][1];
      const reducedMass = mass * objectMass / (mass + objectMass);
      if (!this.strike(hit.collider.handle, .5 * reducedMass * retained ** 2, dx, dz)) continue;
      retained *= mass / (mass + objectMass);
    }
    if (retained < speed) {
      this.velocity.x = dx * retained;
      this.velocity.y = velocity.y;
      this.velocity.z = dz * retained;
      body.setLinvel(this.velocity, true);
      return true;
    }
    return false;
  }

  private clear(piece: Piece) {
    if (piece.slot < 0) return;
    const p = this.pool[piece.slot];
    p.body.setEnabled(false);
    this.free[this.available++] = piece.slot;
    piece.slot = -1;
  }

  private restorePiece(piece: Piece) {
    this.clear(piece);
    const index = piece.pendingIndex, last = this.pending.pop()!;
    if (last !== piece) {
      this.pending[index] = last;
      last.pendingIndex = index;
    }
    piece.pendingIndex = piece.brokenAt = -1;
    if (piece.looseBody) {
      this.position.set(piece.x, piece.y + piece.hy, piece.z);
      this.rotation.set(0, Math.sin(piece.yaw / 2), 0, Math.cos(piece.yaw / 2));
      piece.looseBody.setTranslation(this.position, false);
      piece.looseBody.setRotation(this.rotation, false);
      piece.looseBody.setEnabled(true);
      piece.looseBody.sleep();
    } else for (let i = 0; i < piece.colliders.length; i++) piece.colliders[i].setEnabled(true);
    piece.light?.(true);
    this.draw(piece, null);
  }

  private readonly pose = new Matrix4();
  /** Call after physics. Visible must account for both the original spot and the fallen object's bounds. */
  step(dt: number, eyeX: number, eyeZ: number, visible: (x: number, y: number, z: number) => boolean) {
    this.state.time += dt;
    for (let i = 0; i < this.pending.length; i++) {
      const piece = this.pending[i];
      if (piece.kind === "hydrant" && this.state.time >= piece.jetAt && Math.hypot(piece.x - eyeX, piece.z - eyeZ) < 55) {
        piece.jetAt = this.state.time + .18;
        this.effect?.("water", piece.x, piece.y + .3, piece.z, 0, 0, true);
      }
      if (piece.slot < 0) continue;
      const slot = this.pool[piece.slot];
      if (slot.solidAt > 0 && this.state.time >= slot.solidAt) {
        slot.solidAt = 0;
        slot.collider.setSensor(false);
      }
      const body = slot.body;
      const sleeping = body.isSleeping();
      if (sleeping && slot.drawnSleeping) continue;
      slot.drawnSleeping = sleeping;
      const p = body.translation(), q = body.rotation();
      this.rotation.set(q.x, q.y, q.z, q.w);
      // Remove the initial yaw before transforming the original instance matrix.
      this.rotation.multiply(this.inverseYaw.set(0, -Math.sin(piece.yaw / 2), 0, Math.cos(piece.yaw / 2)));
      this.center.set(piece.x, piece.y + piece.hy, piece.z).applyQuaternion(this.rotation);
      this.position.set(p.x, p.y, p.z).sub(this.center);
      this.draw(piece, this.pose.compose(this.position, this.rotation, this.rad));
    }
    if (this.state.time < this.scanAt) return;
    this.scanAt = this.state.time + BREAK.scanSeconds;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (this.state.time - p.brokenAt < BREAK.restoreSeconds || Math.hypot(p.x - eyeX, p.z - eyeZ) < BREAK.restoreDistance || visible(p.x, p.y + p.hy, p.z)) continue;
      if (p.slot >= 0) {
        const at = this.pool[p.slot].body.translation();
        if (Math.hypot(at.x - eyeX, at.z - eyeZ) < BREAK.restoreDistance || visible(at.x, at.y, at.z)) continue;
      }
      this.restorePiece(p);
    }
  }
  private readonly inverseYaw = new Quaternion();

  save() {
    return {
      time: this.state.time,
      broken: this.pending.map(p => {
        const slot = p.slot < 0 ? undefined : this.pool[p.slot];
        const body = slot?.body;
        return {
          id: p.id, at: p.brokenAt,
          pose: body && {
            p: body.translation(), q: body.rotation(), v: body.linvel(), spin: body.angvel(),
            sleeping: body.isSleeping(), solidAt: slot.solidAt,
          },
        };
      }),
    };
  }
  restore(saved: ReturnType<StreetBreaks["save"]>) {
    while (this.pending.length) this.restorePiece(this.pending[this.pending.length - 1]);
    this.state.time = saved.time;
    this.scanAt = saved.time;
    for (const item of saved.broken) {
      const p = this.byId.get(item.id);
      if (!p || p.brokenAt >= 0) continue;
      this.fracture(p, 0, 0, 0, false, !!item.pose);
      p.brokenAt = item.at;
      if (item.pose && p.slot >= 0) {
        const slot = this.pool[p.slot], { body } = slot, pose = item.pose;
        slot.solidAt = pose.solidAt;
        slot.collider.setSensor(slot.solidAt > saved.time);
        body.setTranslation(pose.p, false);
        body.setRotation(pose.q, false);
        body.setLinvel(pose.v, false);
        body.setAngvel(pose.spin, false);
        if (pose.sleeping) body.sleep();
      }
    }
  }
}
