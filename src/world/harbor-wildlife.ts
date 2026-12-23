// @ts-nocheck
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type WildlifeSite = { x: number; y: number; z: number };
export type WildlifeLamp = WildlifeSite & { output: number };
export type WildlifeCar = { x: number; z: number; speed: number };

/** Low coastal asters along the back of the promenade benches. */
export function promenadeFlowers(scene, benches, shore) {
  const sites = [], parts = [];
  const petals = new THREE.Color(0xd5b0cd), leaf = new THREE.Color(0x53683b), pollen = new THREE.Color(0xe8b657);
  const add = (part, color) => {
    const n = part.attributes.position.count, rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(rgb, i * 3);
    part.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(part);
  };
  for (let i = 0; i < benches.length; i++) {
    const [x, y, z] = benches[i];
    if (z < shore - 5 || i % 2) continue;
    const row = z + .78;
    sites.push({ x, y: y + .24, z: row });
    for (let j = 0; j < 9; j++) {
      const angle = j * 2.399963, height = .17 + .16 * Math.abs(Math.sin(i + j * 2.1));
      const stemX = x + Math.sin(angle) * .46, stemZ = row + Math.cos(angle) * .29;
      add(new THREE.ConeGeometry(.04, height, 3).translate(stemX, y + height / 2, stemZ), leaf);
      for (let k = 0; k < 5; k++) {
        const a = k * (Math.PI * .4) + j;
        add(new THREE.CircleGeometry(.036, 5).rotateX(-Math.PI / 2)
          .translate(stemX + .024 * Math.sin(a), y + height, stemZ + .024 * Math.cos(a)), petals);
      }
      add(new THREE.CircleGeometry(.019, 5).rotateX(-Math.PI / 2).translate(stemX, y + height + .002, stemZ), pollen);
    }
  }
  if (parts.length) {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardNodeMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .92 }));
    mesh.name = 'Promenade asters';
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return sites;
}

// Lamps are stable objects {x, y, z, output}; output is
// the authoritative, continuously updated fixture brightness in [0, 1].
// Cars are {x, z, speed} in metres/second; stationary cars do not startle.
export function wildlifeActivity(kind, hour, rain, night, lampOutput = 0) {
  const h = ((hour % 24) + 24) % 24;
  const daylight = Math.max(0, Math.min(1, (h - 6) / 1.5, (20 - h) / 1.5));
  const dry = 1 - Math.max(0, Math.min(1, rain));
  if (kind === 'butterfly') return daylight * dry;
  if (kind === 'insect') return Math.max(0, Math.min(1, lampOutput)) * dry;
  return (0.35 + daylight * 0.65) * (0.35 + dry * 0.65);
}
export function pigeonThreat(x, z, player, cars) {
  let dx = player.x - x, dz = player.z - z;
  if (dx * dx + dz * dz < 16) return true;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i]; dx = c.x - x; dz = c.z - z;
    if (Math.abs(c.speed) > 0.5 && dx * dx + dz * dz < 49) return true;
  }
  return false;
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function animalGeometry(kind, size) {
  if (kind === 'insect') return new THREE.OctahedronGeometry(size);
  const butterfly = kind === 'butterfly';
  const vertices = [], colors = [], feathers = [];
  function triangle(a, b, c, value, wing = 0) {
    for (const v of [a, b, c]) {
      vertices.push(v[0] * size, v[1] * size, v[2] * size);
      colors.push(value, value, value);
      feathers.push(wing);
    }
  }
  const tail = [0, 0, -.85], breast = [0, .18, .05], nose = [0, .33, .80];
  const span = kind === 'pigeon' ? 1.58 : butterfly ? 1.18 : 2.65;
  for (const side of [-1, 1]) {
    const shoulder = [side * .35, -.22, -.12];
    const leading = [side * span * .64, .05, .21];
    const tip = [side * span, 0, butterfly ? .88 : -.68];
    const trailing = [side * span * .57, -.02, -.86];
    triangle(nose, shoulder, breast, .83);
    triangle(tail, breast, shoulder, .69);
    triangle(shoulder, leading, trailing, .86, 1);
    triangle(leading, tip, trailing, .54, 1);
    if (!butterfly) {
      const back = [side * .32, .26, -.26], throat = [side * .21, .50, .53];
      const crown = [0, .73, .54], bill = [0, .46, .93], neck = [0, .41, .29];
      triangle(back, breast, shoulder, .65);
      triangle(tail, shoulder, back, .52);
      triangle(tail, back, neck, .82);
      triangle(throat, neck, back, .77);
      triangle(throat, crown, neck, .93);
      triangle(crown, bill, throat, .62);
      triangle(throat, bill, nose, .49);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('feather', new THREE.Float32BufferAttribute(feathers, 1));
  return g;
}

export class HarborWildlife {
  constructor(scene, lamps, butterflySites, pigeonSites, harborSites) {
    this.scene = scene; this.time = 0; this.swarmSearch = 0; this.items = []; this.meshes = [];
    const kinds = [
      ['pigeon', pigeonSites, 3, 0x798696, .20],
      ['harbor', harborSites, 2, 0xf1ead9, .29],
      ['butterfly', butterflySites, 2, 0xe2b85b, .075],
      ['insect', lamps, 4, 0xf1c877, .025],
    ];
    this.dummy = new THREE.Object3D();
    for (const [kind, sites, perSite, color, size] of kinds) {
      const count = Math.min(sites.length * perSite, kind === 'insect' ? 96 : 48);
      if (!count) continue;
      const geometry = animalGeometry(kind, size);
      const material = new THREE.MeshBasicNodeMaterial({
        color, vertexColors: kind !== 'insect', side: THREE.DoubleSide, forceSinglePass: true,
      });
      const flap = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
      flap.setUsage(THREE.DynamicDrawUsage);
      if (kind !== 'insect') {
        geometry.setAttribute('wingPose', flap);
        const wing = attribute('wingPose', 'vec2'), feather = attribute('feather');
        const width = positionLocal.x.abs().sub(size * .35).max(0).mul(feather);
        const fold = width.mul(wing.y.oneMinus());
        material.positionNode = positionLocal.add(vec3(fold.mul(positionLocal.x.sign()).mul(-.83),
          width.mul(wing.x).add(fold.mul(.32)), fold.mul(-.45)));
      }
      const swarms = kind === 'insect' ? Array.from({ length: count / perSite }, () => ({ site: null })) : [];
      if (swarms.length) this.swarms = swarms;
      if (swarms.length) this.lamps = sites;
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.userData.flap = flap;
      scene.add(mesh); this.meshes.push(mesh);
      for (let i = 0; i < count; i++) {
        const site = sites[Math.floor(i / perSite)];
        this.items.push({ kind, site, swarm: swarms[Math.floor(i / perSite)], mesh,
          index: i, phase: i * 2.399963, alpha: 0, flight: 0, lift: 0 });
        this.dummy.scale.setScalar(0); this.dummy.updateMatrix(); mesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
  }
  updateSwarms(camera) {
    if (!this.swarms) return;
    // Keep an occupied swarm until its old lamp is dark or distant. Only an
    // invisible swarm can move to a new fixture.
    for (const swarm of this.swarms) {
      if (swarm.site) continue;
      let best = 31 ** 2;
      for (const lamp of this.lamps) {
        if (!lamp.output) continue;
        const distance = (lamp.x - camera.x) ** 2 + (lamp.z - camera.z) ** 2;
        if (distance >= best) continue;
        let taken = false;
        for (const other of this.swarms) if (other !== swarm && other.site === lamp) taken = true;
        if (!taken) { best = distance; swarm.site = lamp; }
      }
    }
  }
  update(dt, camera, player, cars, hour, rain, night) {
    dt = clamp(dt, 0, .1); this.time += dt;
    this.swarmSearch -= dt;
    if (night > 0 && rain < 1 && this.swarmSearch <= 0) {
      this.swarmSearch = .25;
      this.updateSwarms(camera);
    }
    const o = this.dummy;
    for (const mesh of this.meshes) mesh.count = 0;
    for (let i = 0; i < this.items.length; i++) {
      const a = this.items[i], s = a.swarm ? a.swarm.site : a.site;
      if (!s) continue;
      const dx = camera.x - s.x, dz = camera.z - s.z, distance = Math.sqrt(dx * dx + dz * dz);
      const reach = a.kind === 'insect' ? 39 : a.kind === 'butterfly' ? 29 : 70;
      const target = wildlifeActivity(a.kind, hour, rain, night, s.output ?? 0) * clamp((reach - distance) / 12, 0, 1);
      a.alpha += (target - a.alpha) * Math.min(1, dt * 3);
      if (a.alpha < .015 && target === 0) {
        a.alpha = 0;
        if (a.swarm && (distance >= reach || !s.output) && a.index % 4 === 3 &&
            this.items[i - 1]?.alpha === 0 && this.items[i - 2]?.alpha === 0 && this.items[i - 3]?.alpha === 0) a.swarm.site = null;
        continue;
      }
      if (a.kind === 'pigeon') {
        if (pigeonThreat(s.x, s.z, player, cars)) a.flight = 2.5 + .6 * Math.sin(a.phase);
        else a.flight = Math.max(0, a.flight - dt);
        a.lift += ((a.flight > 0 ? 1 : 0) - a.lift) * Math.min(1, dt * (a.flight > 0 ? 2.8 : 1.7));
      }
      const t = this.time + a.phase;
      const insect = a.kind === 'insect', butterfly = a.kind === 'butterfly', harbor = a.kind === 'harbor';
      const radius = insect ? .62 : butterfly ? .68 : harbor ? 12 : .60 + a.lift * 3.7;
      const angle = t * (insect ? 3.5 : butterfly ? 1.2 : harbor ? .37 : .72) + a.phase;
      const height = insect ? Math.sin(t * 6) * .42 : butterfly ? .25 + Math.sin(t * 3) * .17
        : harbor ? 4 + Math.sin(t) * 1.3 : .067 + Math.sin(t * 8) * .006 + a.lift * (2.6 + Math.sin(t * 2) * .24);
      o.position.set(s.x + Math.cos(angle) * radius, s.y + height, s.z + Math.sin(angle) * radius);
      o.rotation.set(0, -angle, harbor ? .17 : 0);
      o.scale.setScalar(a.alpha);
      const wing = butterfly ? Math.sin(t * 32) : harbor ? Math.sin(t * 10) * .28 : Math.sin(t * 21) * a.lift;
      o.updateMatrix();
      const index = a.mesh.count++;
      a.mesh.setMatrixAt(index, o.matrix);
      if (!insect) a.mesh.userData.flap.setXY(index, wing, butterfly || harbor ? 1 : a.lift);
    }
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.flap.needsUpdate = true;
    }
  }
  dispose() {
    for (const mesh of this.meshes) {
      this.scene.remove(mesh);
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.length = 0; this.items.length = 0;
  }
}
