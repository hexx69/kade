import { Quaternion, Vector3, type PerspectiveCamera } from "three/webgpu";
import type { RigidBody } from "@dimforge/rapier3d-compat";

type Shot = "arrival" | "down" | "arrested" | "complete";
type Subject = {
  at: Vector3; yaw: number; body: RigidBody; face: number;
  car: null | {pos: Vector3; body: RigidBody; yaw: number};
  physics: {ray(x:number,y:number,z:number,dx:number,dy:number,dz:number,far:number,ignore:RigidBody):number};
};
const ease = (x: number) => x*x*(3-2*x);

// Keep the gameplay transform separate. Chase camera smoothing must never inherit an orbit.
export class Cinema {
  shot: Shot | null = null;
  elapsed = 0;
  private angle = 0;
  private range = Infinity;
  private position = new Vector3();
  private rotation = new Quaternion();
  private focus = new Vector3();
  private offset = new Vector3();
  private applied = false;

  start(shot: Shot, player: Subject) {
    this.shot = shot;
    this.elapsed = 0;
    this.range = Infinity;
    this.angle = player.car ? player.car.yaw + Math.PI : player.yaw;
    if (shot === "arrested") this.angle = (player.car?.yaw ?? player.face) + .88;
  }

  restore(camera: PerspectiveCamera) {
    if (!this.applied) return;
    camera.position.copy(this.position);
    camera.quaternion.copy(this.rotation);
    camera.updateMatrixWorld();
    this.applied = false;
  }

  stop(camera: PerspectiveCamera) {
    this.restore(camera);
    this.shot = null;
  }

  frame(camera: PerspectiveCamera, player: Subject, dt: number) {
    const shot = this.shot;
    if (!shot) return;
    this.restore(camera);
    const opening = shot === "arrival", win = shot === "complete";
    const duration = opening ? 3.8 : win ? 3.2 : 5;
    this.elapsed = Math.min(duration, this.elapsed + dt);
    const t = this.elapsed / duration;
    if ((opening || win) && t >= 1) { this.shot = null; return; }
    this.position.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.applied = true;
    const u = ease(t), down = shot === "down";
    const angle = this.angle + (opening ? -1.22*(1-u) : win ? 1.45*u : down ? .84*u : -.61*u);
    const radius = (player.car ? 5.8 : 3.3) + (opening ? 3*(1-u) : win ? 2*u : down ? -1.5*u : .6*u);
    const rise = opening ? 22*(1-u)**2 + .55 : down ? 1.4 + 7*u : win ? .6 + 2.8*u : 1.2 + .55*u;
    this.focus.copy(player.car?.pos ?? player.at);
    this.focus.y += player.car ? .92 : down || shot === "arrested" ? .48 : 1.18;
    this.offset.set(Math.sin(angle)*radius, rise, Math.cos(angle)*radius);
    const distance = this.offset.length();
    const d = this.offset.multiplyScalar(1/distance), p = this.focus;
    const clear = player.physics.ray(p.x,p.y,p.z,d.x,d.y,d.z,distance+.24,player.car?.body ?? player.body);
    this.range = Math.min(Math.max(.12,clear-.24),this.range+dt*6);
    camera.position.copy(p).addScaledVector(d,this.range);
    camera.lookAt(p);
    const blend = opening ? ease(Math.min(1,(1-t)*2)) : win ? ease(Math.min(1,t*4,(1-t)*3)) : ease(Math.min(1,t*7));
    camera.position.lerp(this.position,1-blend);
    camera.quaternion.slerp(this.rotation,1-blend);
    camera.updateMatrixWorld();
  }
}
