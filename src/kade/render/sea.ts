// @ts-nocheck
// The sea and what drifts on the wind. The sea is flat colour with drawn strokes, not light: a swell that moves,
// dark backs and pale crests to the waves, paler water over the shallows and white foam where it meets stone.
import * as THREE from "three/webgpu";
import { abs, attribute, cameraPosition, color, cos, float, fract, length, max, min, mix, positionLocal, positionWorld, sin, smoothstep, uniform, vec2, vec3 } from "three/tsl";
import { time, unlit } from "./materials.ts";
import { wash } from "./swash.ts";
import { belowSky } from "./below.ts";
import { noise } from "./noise.ts";
import decor from "../data/town.json" with { type: "json" };
import { shoreRocks } from "../town/coast.ts";

import type { World } from "../world.ts";
import { SEA, SWELL, waveHeight } from "../swell.ts";
export { SEA };
/** Rectangles of stone that stand in the water: centre x, z, half width, half depth. */
const LAND = [[0, 4.6, 20.5, 34.7], [43, -43.5, .85, 14.5], [37.5, -60.5, 5.6, 1.1]];

export function createSea(world: World) {
  // Rings that widen with distance: fine near the quay, where the swell shows.
  const radii = [0];
  for (let r = 2.4; r < 1600; r = Math.min(r * 1.22, r + 2.5 + Math.max(0, r - 60) * .22)) radii.push(r);
  const around = 64, positions = [], index = [];
  for (const r of radii) for (let i = 0; i < around; i++) { const a = i / around * Math.PI * 2; positions.push(Math.cos(a) * r, 0, Math.sin(a) * r - 20); }
  for (let ring = 0; ring + 1 < radii.length; ring++) for (let i = 0; i < around; i++) {
    const a = ring * around + i, b = ring * around + (i + 1) % around, c = a + around, d = b + around;
    index.push(a, b, d, a, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const P = positionWorld, q = P.xz;
  let edge = float(1e3), hullEdge = float(1e3);
  for (const [x, z, w, d] of LAND) {
    const dx = abs(q.x.sub(x)).sub(w), dz = abs(q.y.sub(z)).sub(d);
    edge = min(edge, length(max(vec2(dx, dz), vec2(0))));
  }
  for (const { at: [x, y, z], yaw, length: len } of decor.boats) {
    if (y > SEA + .3) continue;
    const dx = q.x.sub(x), dz = q.y.sub(z), s = Math.sin(yaw), c = Math.cos(yaw);
    const along = dx.mul(s).add(dz.mul(c)), across = dx.mul(c).sub(dz.mul(s));
    // Keep the signed hull edge for foam. The broad colour field still fades out from the boat as before.
    hullEdge = min(hullEdge, length(vec2(along.div(len * .5), across.div(len * .17))).sub(1).mul(len * .17));
  }
  for (const { at: [x, , z], size: [w, , d], yaw } of shoreRocks) {
    const dx = q.x.sub(x), dz = q.y.sub(z), s = Math.sin(yaw), c = Math.cos(yaw);
    const span = vec2(dx.mul(c).sub(dz.mul(s)).div(w * .39), dx.mul(s).add(dz.mul(c)).div(d * .39));
    edge = min(edge, length(span).sub(1).max(0).mul(Math.min(w, d) * .39));
  }
  const fixedEdge = edge;
  edge = min(edge, hullEdge.max(0));
  const far = length(P.sub(cameraPosition));
  const beachSide = smoothstep(3.4, 4.3, q.x).mul(smoothstep(40.3, 39.4, q.x));
  const end = smoothstep(5.6, 0, q.x.sub(3.4)).max(smoothstep(6.6, 0, float(40.3).sub(q.x)));
  const shore = float(-30 + SEA / .17).add(end.mul(1.39 / .17));
  const shoal = smoothstep(shore.sub(11), shore.sub(.4), q.y).mul(beachSide);
  const swash = wash(q,q.y.sub(shore)).foam.mul(beachSide);
  // Waves: lines that run across the view, broken into strokes and bent by the noise.
  const wobble = noise(q.mul(.13).add(vec2(time.mul(.03), 0))).mul(2.6).add(noise(q.mul(.47)).mul(.7));
  const wind = q.y.mul(.985).add(q.x.mul(.17));
  const phase = (p, w) => p.x.mul(w.x).add(p.y.mul(w.z)).sub(time.mul(w.speed));
  const swellAt = (p) => SWELL.reduce((height, w) => height.add(sin(phase(p, w)).mul(w.lift)), float(0));
  const longCrest = sin(phase(q, SWELL[0])).mul(.54);
  const lines = (spacing) => fract(wind.add(wobble.mul(1.4)).add(time.mul(.58)).add(longCrest).div(spacing));
  const stroke = (spacing) => {
    const band = lines(spacing), gaps = noise(vec2(q.x.mul(.9 / spacing).add(time.mul(.05)), wind.mul(2.2 / spacing)));
    const dark = smoothstep(.108, .078, band).mul(smoothstep(-.12, .02, gaps));
    const margin = noise(q.mul(2.8 / spacing).add(vec2(0, time.mul(.12)))).mul(.017);
    const pale = smoothstep(.62, .648, band.add(margin)).mul(smoothstep(.676, .653, band.sub(margin))).mul(smoothstep(.19, .36, gaps));
    return vec2(dark, pale);
  };
  const near = stroke(.67), mid = stroke(4.6), s = mix(near, mid, smoothstep(20, 80, far));
  const fade = smoothstep(460, 95, far);
  let c = mix(color(0x0e2f74), color(0x133b8d), smoothstep(-.3, .3, noise(q.mul(.035))));
  c = mix(color(0x1c6b86), c, smoothstep(1.2, 9, edge.add(noise(q.mul(.6)).mul(2.2))));
  c = mix(c, color(0x102961), s.x.mul(fade).mul(smoothstep(2,12,far)));
  c = mix(c, color(0xa1c1e0), s.y.mul(fade).mul(.68));
  c = mix(c, color(0x507965), shoal.mul(float(.84).sub(s.x.mul(.35))));
  c = mix(c, color(0xd6e4d9), swash);
  const swimmers = world.heroes.map(() => uniform(new THREE.Vector4()));
  for (const h of swimmers) {
    const offset = q.sub(h.xy), gap = length(offset.mul(vec2(.92, 1.18)));
    const ripple = smoothstep(.82, .96, fract(gap.mul(2.8).sub(time.mul(1.9)).add(noise(q.mul(4.0)).mul(.26))));
    const wake = smoothstep(1.65, .1, gap).mul(smoothstep(.19, .43, gap));
    c = mix(c, color(0xc1dfcd), ripple.mul(wake).mul(h.z).mul(smoothstep(-.36, .23, noise(offset.mul(2.7)))));
  }
  // Far water pales into the sky.
  c = mix(c, color(0x40669f), smoothstep(150, 900, far));
  const lap = sin(time.mul(1.1).add(q.x.mul(.45)).add(q.y.mul(.31))).mul(.22);
  const broken = noise(q.mul(2.3).add(vec2(time.mul(.22), time.mul(-.13))));
  const teeth = noise(q.mul(7.9).add(vec2(time.mul(.26), time.mul(-.33))));
  const alongside = hullEdge.add(broken.mul(.11)).add(teeth.mul(.042).mul(smoothstep(42, 9, far)));
  const hullFoam = smoothstep(-.085, -.015, alongside).mul(smoothstep(.135, .052, alongside))
    .mul(smoothstep(-.27, .22, broken.add(teeth.mul(.33))));
  const coastFoam = smoothstep(.32, .16, fixedEdge.add(broken.mul(.22))).mul(smoothstep(-.40, .016, teeth));
  const contact = max(hullFoam, coastFoam);
  const trace = edge.add(teeth.mul(.085)).add(broken.mul(.13));
  const ring = smoothstep(.066, .022, abs(trace.sub(float(.95).add(lap))))
    .mul(smoothstep(-.12, .17, broken.add(teeth.mul(.32))));
  const outer = smoothstep(.048, .018, abs(trace.sub(float(2.0).sub(lap))))
    .mul(smoothstep(.06, .35, broken.add(teeth.mul(.37))));
  c = mix(c, color(0xe9f0ee), max(contact, max(ring.mul(.72), outer.mul(.5))));
  const eyeY = cameraPosition.y.sub(swellAt(cameraPosition.xz));
  c = mix(c, mix(color(0x173c3b), color(0x8ab59b), s.y.mul(.65).add(shoal.mul(.2))), smoothstep(SEA + .1, SEA - .2, eyeY));
  const murk = smoothstep(20, 53, far).mul(smoothstep(SEA, SEA - .12, eyeY));
  const material = unlit(mix(c, belowSky(), murk), { side: THREE.DoubleSide });
  material.positionNode = positionLocal.add(vec3(0, swellAt(positionLocal.xz), 0));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = SEA;
  return { mesh, update() {
    for (let i = 0; i < swimmers.length; i++) {
      const h = world.heroes[i];
      const near = h.pos.y + h.height > SEA - .25;
      swimmers[i].value.set(h.pos.x, h.pos.z, near && h.water.mode ? .42 + Math.min(.53, h.anim.speed * .21) : 0, 0);
    }
  } };
}

/** Petals and leaves that lift off the flowers, drift down the wind and start again. */
export function createDrift() {
  const sources = [[4.3, 8.2, 2.6, 32], [-4.3, 7.6, 1.6, 25], [-9, 4.8, -22, 20], [-14, 5.4, -11, 18]];
  const seeds = [], from = [], tone = [];
  let seed = 3;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const [x, y, z, count] of sources) for (let i = 0; i < count; i++) {
    from.push(x + (r() - .5) * 1.6, y + (r() - .5) * .8, z + (r() - .5) * 2.4);
    seeds.push(r(), r(), r(), r());
    const c = new THREE.Color(r() < .72 ? (r() < .5 ? "#d8332a" : "#e4564a") : (r() < .5 ? "#8b8c45" : "#b59a52"));
    tone.push(c.r, c.g, c.b);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-.035, 0, 0, 0, 0, -.022, .035, .006, 0, 0, 0, .022], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
  g.setAttribute("driftOrigin", new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
  g.setAttribute("colour", new THREE.InstancedBufferAttribute(new Float32Array(tone), 3));
  g.instanceCount = seeds.length / 4;

  const s = attribute("seed", "vec4"), start = attribute("driftOrigin", "vec3");
  const life = fract(time.mul(s.y.mul(.04).add(.05)).add(s.x));
  const spin = time.mul(s.z.mul(3).add(1.5)).add(s.w.mul(6.28)), tumble = spin.mul(.73);
  const p = positionLocal.mul(s.w.mul(.5).add(.75));
  const turned = vec3(p.x.mul(cos(spin)).sub(p.z.mul(sin(spin))), p.z.mul(sin(tumble)).add(p.y), p.x.mul(sin(spin)).add(p.z.mul(cos(spin))));
  // Away towards the middle of the terrace and the harbour.
  const toward = start.x.sign().negate();
  const path = vec3(
    toward.mul(life.mul(s.z.mul(3).add(2))).add(sin(life.mul(9).add(s.w.mul(6))).mul(.35)),
    life.mul(s.y.mul(-2).sub(3.6)).add(sin(life.mul(13).add(s.z.mul(6))).mul(.18)),
    life.mul(s.w.mul(-3)).add(sin(life.mul(7).add(s.x.mul(9))).mul(.4)),
  );
  const material = unlit(attribute("colour", "vec3"), { side: THREE.DoubleSide });
  // Shrinking at both ends, so that none appears or vanishes.
  material.positionNode = start.add(path).add(turned.mul(min(life.mul(12), float(1).sub(life).mul(12)).clamp(0, 1)));
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}


// One small batch for surface spray and one for breath. The pool is reused on every frame.
export function createWaterEffects(world: World) {
  const root = new THREE.Group();
  const opacity = color(0xb7dacc);
  const spray = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), unlit(opacity), 24);
  const bubbles = new THREE.InstancedMesh(new THREE.RingGeometry(.62, 1, 9), unlit(opacity, { side: THREE.DoubleSide }), 18);
  const matrix = new THREE.Object3D();
  const last = world.heroes.map(() => ({ wet: false, at: new THREE.Vector3(), x: 0, z: 0, since: -10, next: 0 }));
  for (const mesh of [spray, bubbles]) {
    mesh.count = 0; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
  }
  return { root, update(camera: THREE.PerspectiveCamera, now: number) {
    let s = 0, b = 0;
    const underwater = camera.position.y < SEA + waveHeight(camera.position.x, camera.position.z, now) - .07;
    for (let n = 0; n < last.length; n++) {
      const h = world.heroes[n], p = h.pos, event = last[n];
      const wet = !!h.water.mode, wading = h.water.mode === "wade";
      const distance = camera.position.distanceToSquared(event.at.set(p.x, p.y, p.z));
      if (distance > 24 ** 2) { event.wet = wet; continue; }
      if (wet && (!event.wet || (wading && h.anim.speed > .4 && now >= event.next))) {
        event.since = now; event.x = p.x; event.z = p.z;
        event.next = now + .37;
      }
      event.wet = wet;
      const t = now - event.since;
      if (!underwater && t < .44 && t >= 0) for (let i = 0; i < 12; i++) {
        const a = i * 2.4 + event.since, speed = .55 + (i % 5) * .35;
        matrix.position.set(event.x + Math.cos(a) * speed * t, SEA + waveHeight(event.x, event.z, now) + .04 + t * (2.1 + (i % 5) * .31 - t * 6), event.z + Math.sin(a) * speed * t);
        matrix.quaternion.identity();
        matrix.scale.set(.025, .06, .026).multiplyScalar(1 - t / .48);
        matrix.updateMatrix(); spray.setMatrixAt(s++, matrix.matrix);
      }
      if (!underwater || h.water.mode !== "swim") continue;
      matrix.quaternion.copy(camera.quaternion);
      // A cluster of air pearls next to the diver depletes one by one.
      const count = Math.ceil(h.water.breath / 5);
      for (let i = 0; i < count; i++) {
        const k = (now * .4 + i * .31) % 1;
        matrix.position.set(p.x + .42 + Math.sin(i * 2.4 + now) * .15, Math.min(SEA - .025, p.y + h.height * .72 + k * .72), p.z + Math.cos(i * 2.4) * .29);
        matrix.scale.setScalar((.026 + i * .002) * (.65 + k * .55));
        matrix.updateMatrix(); bubbles.setMatrixAt(b++, matrix.matrix);
      }
    }
    spray.count = s; bubbles.count = b;
    spray.visible = s > 0; bubbles.visible = b > 0;
    if (s) spray.instanceMatrix.needsUpdate = true;
    if (b) bubbles.instanceMatrix.needsUpdate = true;
  } };
}
