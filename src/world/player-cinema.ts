import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three/webgpu";
import type { RigidBody } from "@dimforge/rapier3d-compat";

type Collision = {
  cameraSweep(from: Vector3, direction: Vector3, distance: number, ignore: RigidBody, stopAtPenetration?: boolean): number;
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, distance: number, ignore: RigidBody): number;
};
type Vehicle = { body: RigidBody; pos: Vector3; yaw: number; length: number; height: number; v: number };
const ease = (t: number) => t * t * (3 - 2 * t);
const blendTime = .62;

class Pose {
  position = new Vector3();
  rotation = new Quaternion();
  fov = 62;

  read(camera: PerspectiveCamera) {
    this.position.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.fov = camera.fov;
  }

  apply(camera: PerspectiveCamera) {
    camera.position.copy(this.position);
    camera.quaternion.copy(this.rotation);
    if (camera.fov !== this.fov) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}

const shots = ["Tracking", "Roadside", "Aerial", "Orbit"] as const;
type Shot = typeof shots[number];
const durations: Record<Shot, number> = { Tracking: 5, Roadside: 3.4, Aerial: 5.2, Orbit: 5.6 };

// The director renders over the live chase camera. Physics, controls and chase smoothing
// all see the original pose again before the next simulation step.
export class DrivingCinema {
  car: Vehicle | null = null;
  shot: Shot | null = null;
  private elapsed = 0;
  private next = 0;
  private retry = 0;
  private blend = 0;
  private returning = false;
  private applied = false;
  private base = new Pose();
  private rendered = new Pose();
  private exitOffset = new Vector3();
  private anchor = new Vector3();
  private focus = new Vector3();
  private target = new Vector3();
  private position = new Vector3();
  private offset = new Vector3();
  private probe = new Vector3();
  private direction = new Vector3();
  private side = 1;
  private angle = 0;

  constructor(collision: Collision) {
    this.collision = collision;
  }

  private collision: Collision;

  toggle(car: Vehicle) {
    if (this.returning) return;
    if (this.car === car) {
      if (this.shot) {
        this.exitOffset.copy(this.rendered.position).sub(car.pos);
        this.returning = true;
        this.blend = 0;
        return;
      }
      this.car = null;
      return;
    }
    this.car = car;
    this.shot = null;
    this.next = 0;
    this.retry = 0;
    this.blend = 0;
    this.returning = false;
  }

  restore(camera: PerspectiveCamera) {
    if (this.applied) this.base.apply(camera);
    this.applied = false;
  }

  stop(camera: PerspectiveCamera) {
    this.restore(camera);
    this.car = this.shot = null;
    this.returning = false;
  }

  private clear(from: Vector3, to: Vector3, body: RigidBody, lens = false) {
    const delta = this.direction.subVectors(to,from);
    const distance = delta.length();
    if (distance < .001) return true;
    delta.multiplyScalar(1 / distance);
    const hit = lens ? this.collision.cameraSweep(from,delta,distance,body) :
      this.collision.ray(from.x,from.y,from.z,delta.x,delta.y,delta.z,distance,body);
    return hit >= distance;
  }

  private visible(position: Vector3, car: Vehicle) {
    if (!this.clear(this.focus,position,car.body,true)) return false;
    const x = Math.sin(car.yaw) * car.length * .34, z = Math.cos(car.yaw) * car.length * .34;
    this.probe.set(this.focus.x + x,this.focus.y - .18,this.focus.z + z);
    if (!this.clear(this.probe,position,car.body)) return false;
    this.probe.set(this.focus.x - x,this.focus.y - .18,this.focus.z - z);
    return this.clear(this.probe,position,car.body);
  }

  private compose(shot: Shot, car: Vehicle, t: number) {
    const speed = Math.abs(car.v), length = car.length, p = car.pos;
    const heading = car.yaw + (car.v < -1 ? Math.PI : 0);
    const x = Math.sin(heading), z = Math.cos(heading), side = this.side;
    const lead = Math.min(4, speed * .22);
    this.target.copy(this.focus).addScaledVector(this.probe.set(x,0,z),lead);
    if (shot === "Roadside") {
      if (speed < 3 || this.anchor.distanceToSquared(p) > 30 ** 2) return false;
      this.position.copy(this.anchor);
      this.target.lerp(this.focus,.7);
    } else if (shot === "Aerial") {
      this.position.set(p.x - x * 8 + z * side * 7,this.focus.y + 14 + t * 3,p.z - z * 8 - x * side * 7);
    } else if (shot === "Orbit") {
      const angle = this.angle + side * (.85 + t * 1.45), radius = Math.max(5,length * 1.25);
      if (speed > 8) return false;
      this.position.set(p.x - Math.sin(angle) * radius,this.focus.y + 1.6,p.z - Math.cos(angle) * radius);
      this.target.copy(this.focus);
    } else {
      const back = length * .9 + lead, offset = side * (2.1 + t * 1.3);
      this.position.set(p.x - x * back + z * offset,this.focus.y + .65,p.z - z * back - x * offset);
    }
    return true;
  }

  private pick(car: Vehicle, allowSame = false) {
    const speed = Math.abs(car.v), heading = car.yaw + (car.v < -1 ? Math.PI : 0);
    const x = Math.sin(heading), z = Math.cos(heading);
    this.angle = heading;
    for (let i = 0; i < shots.length; i++) {
      const index = (this.next + i) % shots.length;
      const shot = shots[index];
      if ((!allowSame && shot === this.shot) || (shot === "Roadside" && speed < 3) || (shot === "Orbit" && speed > 8)) continue;
      const stations = shot === "Roadside" ? 4 : 2;
      for (let station = 0; station < stations; station++) {
        this.side = (index + station) % 2 ? -1 : 1;
        if (shot === "Roadside") {
          const outer = station < 2;
          const ahead = Math.min(23,(outer ? 6 : 3) + speed * 1.2), bank = this.side * (outer ? 8 : 5.8);
          this.anchor.set(car.pos.x + x * ahead + z * bank,car.pos.y + 1.6,car.pos.z + z * ahead - x * bank);
        }
        if (this.compose(shot,car,0) && this.visible(this.position,car)) {
          this.next = (index + 1) % shots.length;
          this.shot = shot;
          this.elapsed = 0;
          this.offset.copy(this.position).sub(car.pos);
          return;
        }
      }
    }
    this.shot = null;
    this.retry = .35;
    this.blend = 0;
  }

  frame(camera: PerspectiveCamera, dt: number) {
    this.restore(camera);
    const car = this.car;
    if (!car) return;
    this.focus.copy(car.pos);
    this.focus.y += car.height * .58;
    this.base.read(camera);
    if (this.returning) {
      this.blend = Math.min(1,this.blend + dt / blendTime);
      this.position.copy(car.pos).add(this.exitOffset).lerp(camera.position,ease(this.blend));
      if (this.blend === 1 || !this.clear(this.focus,this.position,car.body,true)) {
        this.stop(camera);
        return;
      }
      camera.position.copy(this.position);
      camera.quaternion.slerpQuaternions(this.rendered.rotation,this.base.rotation,ease(this.blend));
      this.setLens(camera,this.rendered.fov + (this.base.fov - this.rendered.fov) * ease(this.blend));
      this.applied = true;
      return;
    }

    if (this.shot) {
      this.elapsed += dt;
      const length = durations[this.shot];
      if (this.elapsed >= length) this.pick(car,true);
      else if (!this.compose(this.shot,car,this.elapsed / length)) this.pick(car);
      else {
        if (this.shot !== "Roadside") {
          this.offset.lerp(this.position.sub(car.pos),1 - Math.exp(-dt * 7));
          this.position.copy(car.pos).add(this.offset);
        }
        if (!this.visible(this.position,car)) this.pick(car,true);
      }
    } else if ((this.retry -= dt) <= 0) this.pick(car);
    const shot = this.shot;
    if (!shot) return;

    this.blend = Math.min(1,this.blend + dt / blendTime);
    const weight = ease(this.blend);
    const fov = shot === "Roadside" ? 38 : shot === "Aerial" ? 48 : shot === "Orbit" ? 50 : 55;
    if (weight < 1) {
      this.probe.copy(camera.position).lerp(this.position,weight);
      // If a wall separates the two cameras, cut to the verified subject view.
      if (this.clear(this.focus,this.probe,car.body,true)) this.position.copy(this.probe);
      else this.blend = 1;
    }
    camera.position.copy(this.position);
    camera.lookAt(this.target);
    if (this.blend < 1) camera.quaternion.slerp(this.base.rotation,1 - weight);
    this.setLens(camera,this.base.fov + (fov - this.base.fov) * ease(this.blend));
    this.rendered.read(camera);
    this.applied = true;
  }

  private setLens(camera: PerspectiveCamera, fov: number) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

// Free framing holds one live Story scene. Its pose and look angles never feed the player.
export class FreeFraming {
  active = false;
  private base = new Pose();
  private origin = new Vector3();
  private look = new Euler(0,0,0,"YXZ");
  private direction = new Vector3();
  private target = new Vector3();

  start(camera: PerspectiveCamera, origin: Vector3) {
    this.base.read(camera);
    this.origin.copy(origin);
    this.look.setFromQuaternion(camera.quaternion);
    this.active = true;
  }

  stop(camera: PerspectiveCamera) {
    if (!this.active) return;
    this.base.apply(camera);
    this.active = false;
  }

  aim(x: number, y: number) {
    this.look.y -= x;
    this.look.x = Math.max(-1.49,Math.min(1.49,this.look.x - y));
    this.look.z = 0;
  }

  frame(camera: PerspectiveCamera, dt: number, x: number, y: number, collision: Collision, ignore: RigidBody) {
    camera.quaternion.setFromEuler(this.look);
    this.direction.set(x,0,-y).applyQuaternion(camera.quaternion);
    this.target.copy(camera.position).addScaledVector(this.direction,dt * 8 / Math.max(1,Math.hypot(x,y)));
    this.target.sub(this.origin).clampLength(0,65).add(this.origin);
    this.direction.subVectors(this.target,camera.position);
    const distance = this.direction.length();
    if (distance > .001) {
      this.direction.multiplyScalar(1 / distance);
      const clear = collision.cameraSweep(camera.position,this.direction,distance,ignore,false);
      camera.position.addScaledVector(this.direction,clear < distance ? Math.max(0,clear - .02) : clear);
    }
    camera.updateMatrixWorld();
  }
}
