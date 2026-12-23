import { attribute, uv, smoothstep, sin } from "three/tsl";
import { InstancedBufferAttribute, PlaneGeometry, BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, MeshBasicNodeMaterial, Object3D, PointLight, Quaternion, Vector3 } from "three/webgpu";
import type { Scene } from "three/webgpu";
import type { ArmsEffect, Surface, Weapon } from "./arms.ts";
import type { BreakEffect } from "./break.ts";
import type { DamageCar } from "./damage.ts";

export const INTERACTION_FX = {
  slots: 256, lights: 3, gravity: 9.81, lightTime: .075, lightIntensity: 31,
  palettes: {
    spark: 0xffbc50, water: 0x8dc9db, wood: 0x91644a, metal: 0x555765, glass: 0x8bd4cd,
    paper: 0xd7bd9d, plastic: 0xe27540, smoke: 0x535657, fire: 0xff6826, explosion: 0xffaf3a,
    stone: 0xb3ada0, soil: 0x7d6457, person: 0x987568, car: 0xc0b6a4,
  },
} as const;
type Tint = keyof typeof INTERACTION_FX.palettes;
const particle = () => ({
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0,
  w: 0, h: 0, d: 0, spin: 0, tilt: 0, gravity: 0, rest: 0,
  tint: "stone" as Tint,
});
type Particle = ReturnType<typeof particle>;

export class InteractionFx {
  private readonly mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial(), INTERACTION_FX.slots);
  private readonly density = new InstancedBufferAttribute(new Float32Array(INTERACTION_FX.slots),1).setUsage(DynamicDrawUsage);
  private readonly haze = new InstancedMesh(new PlaneGeometry(), new MeshBasicNodeMaterial({transparent:true, depthWrite:false}), INTERACTION_FX.slots);
  private readonly pool = Array.from({ length: INTERACTION_FX.slots }, particle);
  private readonly free = Int16Array.from({ length: INTERACTION_FX.slots }, (_, i) => i);
  private readonly active: Particle[] = [];
  private readonly used = new Int16Array(INTERACTION_FX.slots);
  private freeCount = INTERACTION_FX.slots as number;
  private readonly lights = Array.from({ length: INTERACTION_FX.lights }, () => ({ light: new PointLight(0xffc184, 0, 11), remains: 0 }));
  private readonly object = new Object3D();
  private readonly direction = new Vector3();
  private readonly forward = new Vector3(0, 0, 1);
  private readonly q = new Quaternion();
  private readonly palette = Object.fromEntries(Object.entries(INTERACTION_FX.palettes).map(([key, color]) => [key, new Color(color)])) as Record<Tint, Color>;
  private random = 8532;

  constructor(scene: Scene) {
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = null;
    this.mesh.setColorAt(0, this.palette.stone);
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);
    const delta = uv().sub(.5);
    this.haze.geometry.setAttribute("density", this.density);
    const billow = sin(delta.x.mul(17).add(sin(delta.y.mul(18)))).mul(sin(delta.y.mul(13))).mul(.32).add(.68);
    this.haze.material.opacityNode = smoothstep(0, .24, delta.dot(delta)).oneMinus().mul(billow).mul(attribute("density","float"));
    this.haze.count = 0;
    this.haze.frustumCulled = false;
    this.haze.instanceMatrix.setUsage(DynamicDrawUsage);
    this.haze.setColorAt(0, this.palette.smoke);
    this.haze.instanceColor!.setUsage(DynamicDrawUsage);
    scene.add(this.mesh, this.haze);
    for (const p of this.lights) scene.add(p.light);
  }
  private noise() {
    this.random = (1664525 * this.random + 1013904223) >>> 0;
    return this.random / 4294967296;
  }
  private add(tint: Tint, x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, h: number, d: number, life: number, gravity: number, rest = 0) {
    if (!this.freeCount) return;
    const index = this.free[--this.freeCount], p = this.pool[index];
    this.used[this.active.length] = index;
    this.active.push(p);
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.w = w; p.h = h; p.d = d; p.life = life; p.age = 0; p.gravity = gravity; p.rest = rest;
    p.tint = tint; p.tilt = this.noise() * Math.PI; p.spin = this.noise() * 6 - 3;
  }

  private burst(tint: Tint, x: number, y: number, z: number, dx: number, dz: number, count: number, speed: number, life: number, size: number, gravity: number, jet = false) {
    for (let i = 0; i < count; i++) {
      const a = this.noise() * Math.PI * 2, v = speed * (.2 + this.noise() * .8), piece = size * (.5 + this.noise() * .8);
      const flat = tint === "glass" || tint === "paper";
      this.add(tint, x, y, z, Math.cos(a) * v + dx, jet ? speed * (.9 + this.noise() * .4) : v * (.35 + this.noise()), Math.sin(a) * v + dz,
        piece, flat ? piece * .06 : piece, piece * .74, life * (.55 + this.noise() * .45), gravity);
    }
  }
  readonly street: BreakEffect = (kind, x, y, z, dx, dz, jet) => {
    const size = kind === "paper" ? .12 : kind === "spark" ? .04 : .08;
    this.burst(kind, x, y, z, dx * 1.3, dz * 1.3, jet ? 7 : 13, jet ? 5.4 : 3.6, jet ? 1.12 : 1.5, size, 1, jet);
  };
  readonly car = (kind: "smoke" | "fire" | "explosion" | "glass", _car: DamageCar, x: number, y: number, z: number) => {
    if (kind === "glass") this.burst(kind, x, y, z, 0, 0, 16, 2.2, .54, .033, 1);
    else if (kind === "explosion") {
      this.light(x, y, z, 2);
      this.burst("explosion", x, y, z, 0, 0, 24, 7, 1.2, .27, .38);
      this.burst("smoke", x, y, z, 0, 0, 15, 2.4, 2, .42, -.1);
    } else {
      this.burst("smoke", x, y, z, 0, 0, 2, .55, 2.2, .14, -.06);
      if (kind === "fire") this.burst("fire", x, y, z, 0, 0, 5, .65, .59, .18, -.14, true);
    }
  };

  private light(x: number, y: number, z: number, scale: number) {
    for (const p of this.lights) if (p.remains <= 0) {
      p.light.position.set(x, y, z);
      p.light.intensity = INTERACTION_FX.lightIntensity * scale;
      p.remains = INTERACTION_FX.lightTime * scale;
      break;
    }
  }

  readonly arms = (kind: ArmsEffect, _weapon: Weapon, x: number, y: number, z: number, dx: number, dy: number, dz: number, surface?: Surface, distance = 0) => {
    if (kind === "muzzle") {
      this.light(x, y, z, 1);
      this.add("fire", x + dx * .16, y + dy * .16, z + dz * .16, 0, 0, 0, .16, .11, .19, .048, 0);
    } else if (kind === "case") {
      this.add("spark", x, y, z, dx * 2, 1.8, dz * 2, .009, .009, .028, .75, 1);
    } else if (kind === "tracer" && distance > .4) {
      const width = Math.min(7, distance) / 2;
      this.add("spark", x + dx * width, y + dy * width, z + dz * width, dx, dy, dz, .012, .012, width * 2, .07, 0, -1);
    } else if (kind === "shatter" || kind === "impact") {
      const tint = kind === "shatter" ? "glass" : surface === "metal" ? "spark" : surface ?? "stone";
      this.burst(tint, x, y, z, -dx, -dz, 7, 2.4, .74, tint === "glass" ? .067 : .039, .7);
      if (surface !== "person" && surface !== "water") this.add(tint, x - dx * .004, y - dy * .004, z - dz * .004, -dx, -dy, -dz, .062, .055, .008, 12, 0, -1);
    }
  };
  step(dt: number, eyeX: number, eyeY: number, eyeZ: number) {
    let n = 0, clouds = 0;
    const o = this.object;
    for (let i = 0; i < this.active.length;) {
      const p = this.active[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.free[this.freeCount++] = this.used[i];
        const last = this.active.pop()!;
        if (i < this.active.length) { this.active[i] = last; this.used[i] = this.used[this.active.length]; }
        continue;
      }
      i++;
      if (p.rest !== -1) {
        p.vy -= INTERACTION_FX.gravity * p.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      }
      const dx = p.x - eyeX, dy = p.y - eyeY, dz = p.z - eyeZ;
      if (dx * dx + dy * dy + dz * dz > 85 * 85) continue;
      if (p.tint === "smoke" || p.tint === "fire" || p.tint === "explosion") {
        const t = p.age / p.life, smoke = p.tint === "smoke";
        const size = p.w * (smoke ? 2.4 + 7*t : 3.5);
        this.density.setX(clouds, smoke ? .65 * Math.min(1,t*8) * (1-t)**1.5 : .95*(1-t));
        o.position.set(p.x, p.y, p.z);
        o.lookAt(eyeX, eyeY, eyeZ);
        o.rotateZ(p.tilt + t * p.spin * .3);
        o.scale.set(size, size * (smoke ? .85 : 1.4), 1);
        o.updateMatrix();
        this.haze.setMatrixAt(clouds, o.matrix);
        this.haze.setColorAt(clouds++, this.palette[p.tint]);
        continue;
      }
      const fade = p.rest === -1 ? 1 : Math.min(1, (p.life - p.age) * 5);
      o.position.set(p.x, p.y, p.z);
      o.scale.set(p.w * fade, p.h * fade, p.d);
      if (p.rest === -1) {
        this.direction.set(p.vx, p.vy, p.vz).normalize();
        o.quaternion.copy(this.q.setFromUnitVectors(this.forward, this.direction));
      } else o.rotation.set(p.tilt + p.age * p.spin, 0, p.age * p.spin * .7);
      o.updateMatrix();
      this.mesh.setMatrixAt(n, o.matrix);
      this.mesh.setColorAt(n++, this.palette[p.tint]);
    }
    this.haze.count = clouds;
    if (clouds) {
      this.density.needsUpdate = true;
      this.haze.instanceMatrix.needsUpdate = true;
      this.haze.instanceColor!.needsUpdate = true;
    }
    this.mesh.count = n;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor!.needsUpdate = true;
    }
    for (const p of this.lights) if (p.remains > 0) {
      p.remains -= dt;
      p.light.intensity = Math.max(0, p.remains / INTERACTION_FX.lightTime) * INTERACTION_FX.lightIntensity;
    }
  }
}
