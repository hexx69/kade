import { Quaternion, Vector3 } from "three/webgpu";
import type { Collider, RigidBody, Shape, World } from "@dimforge/rapier3d-compat";
import { RAPIER } from "./physics.ts";
import {
  DOOR_ANGLE, DOOR_LENGTH, FRONT_ROOF_LENGTH, REAR_ROOF_LENGTH, ROADSTER, ROOF_RISE,
  roofBaseAngle, roofLeafAngle,
} from "./roadster-model.ts";

const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);
export const ROOF_SPEED_LIMIT = .55;
export const ROADSTER_DOOR_STAND = [1.25, -.44] as const;
export const ROADSTER_DOOR_NEEDED = .79;
export const roofWindow = (phase: number) => Math.min(1, phase * 5);
export const roofPanel = (phase: number) => Math.max(0, (phase - .2) * 1.25);
export const steeringRotation = (steer: number) => steer * 2.15;

/** Fixed-step chassis-local clearance probes sharing the model's panel pivots. */
export class RoadsterMotion {
  phase = 0;
  target = 0;
  blocked = false;
  door = 0;
  doorStop = 0;
  doorHold = 0;
  doorGlass = 0;
  private position = new Vector3();
  private orientation = new Quaternion();
  private chassis = new Quaternion();
  private doorShape = new RAPIER.Cuboid(.071, .23, DOOR_LENGTH / 2);
  private mirrorShape = new RAPIER.Cuboid(.098, .055, .095);
  private rearShape = new RAPIER.Cuboid(.706, .032, REAR_ROOF_LENGTH / 2);
  private leafShape = new RAPIER.Cuboid(.706, .032, FRONT_ROOF_LENGTH / 2);
  private personShape = new RAPIER.Capsule(.58, .29);
  private skip: RigidBody | undefined;
  private accepts = (collider: Collider) =>
    collider.parent()?.handle !== this.skip?.handle;

  private world: World;
  private body: RigidBody;
  constructor(world: World, body: RigidBody) {
    this.world = world;
    this.body = body;
  }

  private hits(shape: Shape, ignored?: RigidBody) {
    this.skip = ignored;
    const hit = this.world.intersectionWithShape(
      this.position.applyQuaternion(this.chassis.copy(this.body.rotation())).add(this.body.translation()),
      this.orientation.premultiply(this.chassis), shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, undefined, this.body, ignored ? this.accepts : undefined,
    );
    this.skip = undefined;
    return !!hit;
  }

  private doorClear(side: number, fraction: number, ignored?: RigidBody) {
    const [x, y, z] = side > 0 ? ROADSTER.pivots.rightDoor : ROADSTER.pivots.leftDoor;
    const angle = -side * fraction * DOOR_ANGLE;
    this.orientation.setFromAxisAngle(Y, angle);
    this.position.set(0, .13, -DOOR_LENGTH / 2).applyQuaternion(this.orientation);
    this.position.x += x; this.position.y += y; this.position.z += z;
    if (this.hits(this.doorShape, ignored)) return false;
    this.orientation.setFromAxisAngle(Y, angle);
    this.position.set(side * .11, .38, -.063).applyQuaternion(this.orientation);
    this.position.x += x; this.position.y += y; this.position.z += z;
    return !this.hits(this.mirrorShape, ignored);
  }

  doorLimit(side: number, from: number, to: number, ignored?: RigidBody) {
    const steps = Math.ceil(Math.abs(from - to) * 20);
    for (let i = 1; i <= steps; i++) {
      const sample = from + (to - from) * i / steps;
      if (!this.doorClear(side, sample, ignored)) return from + (to - from) * (i - 1) / steps;
    }
    return to;
  }

  standClear(ignored?: RigidBody, fromX = ROADSTER_DOOR_STAND[0], fromZ = ROADSTER_DOOR_STAND[1]) {
    const [x, z] = ROADSTER_DOOR_STAND;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, z - fromZ) / .14));
    for (let i = 1; i <= steps; i++) {
      this.position.set(fromX + (x - fromX) * i / steps, 1.04, fromZ + (z - fromZ) * i / steps);
      this.orientation.identity();
      if (this.hits(this.personShape, ignored)) return false;
    }
    return true;
  }

  private roofClear(fraction: number, ignored?: RigidBody) {
    const a = roofBaseAngle(fraction), b = roofLeafAngle(fraction);
    const [x, y, z] = ROADSTER.pivots.roof;
    this.orientation.setFromAxisAngle(X, a);
    this.position.set(0, ROOF_RISE, REAR_ROOF_LENGTH / 2).applyQuaternion(this.orientation);
    this.position.x += x; this.position.y += y; this.position.z += z;
    if (this.hits(this.rearShape, ignored)) return false;
    this.orientation.setFromAxisAngle(X, b);
    this.position.set(0, -.037, FRONT_ROOF_LENGTH / 2).applyQuaternion(this.orientation);
    this.position.y += ROOF_RISE + .037; this.position.z += REAR_ROOF_LENGTH;
    this.orientation.setFromAxisAngle(X, a);
    this.position.applyQuaternion(this.orientation);
    this.position.x += x; this.position.y += y; this.position.z += z;
    this.orientation.setFromAxisAngle(X, a + b);
    return !this.hits(this.leafShape, ignored);
  }

  toggle(speed: number, ignored?: RigidBody) {
    if (speed > ROOF_SPEED_LIMIT) return false;
    const target = 1 - this.target;
    const from = roofPanel(this.phase), to = roofPanel(target);
    const steps = Math.ceil(Math.abs(to - from) * 72);
    for (let i = 1; i <= steps; i++) {
      if (!this.roofClear(from + (to - from) * i / steps, ignored)) return false;
    }
    this.target = target;
    this.blocked = false;
    return true;
  }

  step(dt: number, speed: number) {
    if (this.doorHold > 0) {
      if (this.doorGlass < 1) this.doorGlass = Math.min(1, this.doorGlass + dt * 7);
      else if (this.door < this.doorStop) {
        const next = this.doorLimit(1, this.door, Math.min(this.doorStop, this.door + dt * 3.5));
        if (next === this.door) this.doorStop = next;
        this.door = next;
      } else this.doorHold = Math.max(0, this.doorHold - dt);
    } else if (this.door > 0) this.door = this.doorLimit(1, this.door, Math.max(0, this.door - dt * 3));
    else if (this.doorGlass > 0) this.doorGlass = Math.max(0, this.doorGlass - dt * 7);
    if (this.phase === this.target) return;
    const direction = Math.sign(this.target - this.phase);
    const next = this.phase + direction * Math.min(dt / 2.6, Math.abs(this.target - this.phase));
    this.blocked = speed > ROOF_SPEED_LIMIT || !this.roofClear(roofPanel(next));
    if (!this.blocked) this.phase = next;
  }
}
