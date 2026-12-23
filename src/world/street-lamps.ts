import * as THREE from "three/webgpu";
import { attribute, mix, smoothstep, uv, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

type Position = { x: number; z: number };
type LampSite = readonly [poleX: number, poleZ: number, headX: number, headZ: number, headY?: number];

export const lampOutput = (night: number, working: boolean) =>
  working ? Math.max(0, Math.min(1, night)) : 0;

export class LampSlots {
  readonly slots: { index: number; gain: number }[];
  private readonly desired: Int32Array;
  private readonly distances: Float32Array;

  constructor(count: number) {
    this.slots = Array.from({ length: count }, () => ({ index: -1, gain: 0 }));
    this.desired = new Int32Array(count);
    this.distances = new Float32Array(count);
  }

  update(fixtures: readonly (Position & { output: number })[], eye: Position, dt: number) {
    const desired = this.desired, distances = this.distances;
    desired.fill(-1); distances.fill(66 ** 2);
    for (let i = 0; i < fixtures.length; i++) {
      const fixture = fixtures[i];
      if (fixture.output <= 0) continue;
      const d = (fixture.x - eye.x) ** 2 + (fixture.z - eye.z) ** 2;
      for (let j = 0; j < desired.length; j++) {
        if (d >= distances[j]) continue;
        for (let k = desired.length - 1; k > j; k--) {
          desired[k] = desired[k - 1]; distances[k] = distances[k - 1];
        }
        desired[j] = i; distances[j] = d;
        break;
      }
    }
    for (const slot of this.slots) {
      let target = 0;
      const rank = desired.indexOf(slot.index);
      if (slot.index >= 0 && rank >= 0) {
        target = Math.min(1, (66 - Math.sqrt(distances[rank])) / 24);
      }
      const step = Math.max(0, dt) * 2.6;
      slot.gain += Math.max(-step, Math.min(step, target - slot.gain));
      // Reposition a spot only while dark. Its cheap ground pool stays in place.
      if (slot.gain === 0 && target === 0) slot.index = -1;
    }
    for (const index of desired) {
      if (index < 0) break;
      let free = -1, assigned = false;
      for (let j = 0; j < this.slots.length; j++) {
        if (this.slots[j].index === index) assigned = true;
        if (free < 0 && this.slots[j].index < 0) free = j;
      }
      if (!assigned && free >= 0) this.slots[free].index = index;
    }
  }
}

export class Lamps {
  readonly fixtures;
  readonly lights: THREE.SpotLight[];
  private readonly slots: LampSlots;
  private readonly working: Float32Array;
  private readonly bulbState: THREE.InstancedBufferAttribute;
  private readonly poolState: THREE.InstancedBufferAttribute;
  private readonly pools: THREE.InstancedMesh;
  private readonly night: Node<"float"> & { value: number };

  constructor(scene: THREE.Scene, list: readonly LampSite[], night: Node<"float"> & { value: number }, count = 6) {
    this.night = night;
    this.working = new Float32Array(list.length).fill(1);
    this.fixtures = list.map(([, , x, z, y = 8.87], index) => {
      const working = this.working;
      return { x, y, z, get output() { return lampOutput(night.value, working[index] === 1); } };
    });
    const pool = new THREE.MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), pool, list.length);
    this.poolState = new THREE.InstancedBufferAttribute(this.working, 1);
    this.pools.geometry.setAttribute("working", this.poolState);
    const radius = uv().sub(.5).length().mul(2);
    pool.colorNode = vec3(1, .56, .22);
    pool.opacityNode = smoothstep(1, 0, radius).pow(2).mul(night).mul(attribute("working")).mul(.105);
    this.pools.renderOrder = 3;

    const lens = new THREE.MeshBasicNodeMaterial({ alphaTest: .5 });
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.24, 8, 5).scale(1.55, .38, 1), lens, list.length);
    this.bulbState = new THREE.InstancedBufferAttribute(this.working, 1);
    bulbs.geometry.setAttribute("working", this.bulbState);
    lens.opacityNode = attribute("working");
    lens.colorNode = mix(vec3(.36, .33, .29), vec3(12, 6.6, 2.7), night.mul(attribute("working")));
    const transform = new THREE.Object3D();
    for (let i = 0; i < this.fixtures.length; i++) {
      const { x, y, z } = this.fixtures[i];
      transform.position.set(x, .168, z);
      transform.updateMatrix(); this.pools.setMatrixAt(i, transform.matrix);
      transform.position.y = y;
      transform.rotation.y = Math.atan2(list[i][1] - z, x - list[i][0]);
      transform.updateMatrix(); bulbs.setMatrixAt(i, transform.matrix);
      transform.rotation.y = 0;
    }
    scene.add(bulbs, this.pools);
    this.slots = new LampSlots(count);
    this.lights = Array.from({ length: count }, () => {
      const spot = new THREE.SpotLight(0xffb878, 0, 26, .91, .7, 1.6);
      scene.add(spot, spot.target);
      return spot;
    });
    const shadow = this.lights[0]?.shadow;
    if (shadow) {
      shadow.mapSize.set(512, 512);
      shadow.normalBias = .045;
      shadow.bias = -.0002;
      shadow.camera.near = 1;
      shadow.camera.far = 20;
      shadow.autoUpdate = false;
    }
  }

  setWorking(index: number, working: boolean) {
    this.working[index] = Number(working);
    this.bulbState.needsUpdate = this.poolState.needsUpdate = true;
    if (this.lights[0]?.castShadow) this.lights[0].shadow.needsUpdate = true;
  }

  shadows(level: number) {
    if (this.lights[0]) this.lights[0].castShadow = level >= 2;
  }

  update(eye: Position, dt = 0) {
    this.pools.visible = this.night.value > 0;
    this.slots.update(this.fixtures, eye, dt);
    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i], { index, gain } = this.slots.slots[i], fixture = this.fixtures[index];
      light.intensity = fixture ? fixture.output * gain * 185 : 0;
      if (!light.intensity || !fixture) continue;
      const { x, y, z } = fixture;
      if (light.position.x !== x || light.position.z !== z) light.shadow.needsUpdate = light.castShadow;
      light.position.set(x, y - .11, z);
      light.target.position.set(x, 0, z);
    }
  }
}
