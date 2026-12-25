// @ts-nocheck
// The sea and what drifts on the wind. The sea is flat colour with drawn strokes, not light: a swell that moves,
// dark backs and pale crests to the waves, paler water over the shallows and white foam where it meets stone.
import * as THREE from "three/webgpu";
import { abs, attribute, cameraPosition, color, cos, float, fract, length, max, min, mix, positionLocal, positionWorld, sin, smoothstep, vec2, vec3 } from "three/tsl";
import { time, unlit } from "./materials.ts";
import { noise } from "./noise.ts";
import decor from "../data/town.json" with { type: "json" };
import { shoreRocks } from "../town/coast.ts";

export const SEA = -1.2;
/** Rectangles of stone that stand in the water: centre x, z, half width, half depth. */
const LAND = [[0, 4.6, 20.5, 34.7], [24, -42, .85, 16.2], [18.5, -60.5, 5.6, 1.1]];

export function createSea() {
  // Rings that widen with distance: fine near the quay, where the swell shows.
  const radii = [0];
  for (let r = 6; r < 1600; r *= 1.22) radii.push(r);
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
  let edge = float(1e3);
  for (const [x, z, w, d] of LAND) {
    const dx = abs(q.x.sub(x)).sub(w), dz = abs(q.y.sub(z)).sub(d);
    edge = min(edge, length(max(vec2(dx, dz), vec2(0))));
  }
  for (const { at: [x, , z], yaw, length: len } of decor.boats) {
    const dx = q.x.sub(x), dz = q.y.sub(z), s = Math.sin(yaw), c = Math.cos(yaw);
    const along = dx.mul(s).add(dz.mul(c)), across = dx.mul(c).sub(dz.mul(s));
    edge = min(edge, length(vec2(along.div(len * .5), across.div(len * .17))).sub(1).max(0).mul(len * .17));
  }
  for (const { at: [x, , z], size: [w, , d], yaw } of shoreRocks) {
    const dx = q.x.sub(x), dz = q.y.sub(z), s = Math.sin(yaw), c = Math.cos(yaw);
    const span = vec2(dx.mul(c).sub(dz.mul(s)).div(w * .39), dx.mul(s).add(dz.mul(c)).div(d * .39));
    edge = min(edge, length(span).sub(1).max(0).mul(Math.min(w, d) * .39));
  }
  const far = length(P.sub(cameraPosition));
  // Waves: lines that run across the view, broken into strokes and bent by the noise.
  const wobble = noise(q.mul(.13).add(vec2(time.mul(.03), 0))).mul(2.6).add(noise(q.mul(.47)).mul(.7));
  const lines = (spacing) => fract(q.y.div(spacing).add(wobble.mul(1.4 / spacing)).add(time.mul(.11)));
  const stroke = (spacing) => {
    const band = lines(spacing), gaps = noise(vec2(q.x.mul(.9 / spacing).add(time.mul(.05)), q.y.mul(2.2 / spacing)));
    const dark = smoothstep(.20, .14, band).mul(smoothstep(-.12, .02, gaps));
    const pale = smoothstep(.62, .66, band).mul(smoothstep(.72, .68, band)).mul(smoothstep(.16, .30, gaps));
    return vec2(dark, pale);
  };
  const near = stroke(1.25), mid = stroke(4.6), s = mix(near, mid, smoothstep(20, 80, far));
  const fade = smoothstep(350, 90, far);
  let c = mix(color(0x0e2f74), color(0x133b8d), smoothstep(-.3, .3, noise(q.mul(.035))));
  c = mix(color(0x1c6b86), c, smoothstep(1.2, 9, edge.add(noise(q.mul(.6)).mul(2.2))));
  c = mix(c, color(0x061238), s.x.mul(fade));
  c = mix(c, color(0x6f9bd6), s.y.mul(fade));
  // Far water pales into the sky.
  c = mix(c, color(0x40669f), smoothstep(150, 900, far));
  const lap = sin(time.mul(1.1).add(q.x.mul(.45)).add(q.y.mul(.31))).mul(.22);
  const broken = noise(q.mul(2.3).add(vec2(time.mul(.22), time.mul(-.13))));
  const contact = smoothstep(.34, .22, edge.add(broken.mul(.3)));
  const ring = smoothstep(.13, .07, abs(edge.sub(float(.95).add(lap)))).mul(smoothstep(-.05, .1, broken));
  const outer = smoothstep(.09, .04, abs(edge.sub(float(2.0).sub(lap)))).mul(smoothstep(.15, .3, broken));
  c = mix(c, color(0xe9f0ee), max(max(contact, ring), outer.mul(.7)));
  const material = unlit(c);
  const swell = sin(q.x.mul(.21).add(time.mul(.9))).mul(sin(q.y.mul(.33).add(time.mul(1.2)))).mul(.11).add(sin(q.x.add(q.y).mul(.71).add(time.mul(1.7))).mul(.04));
  material.positionNode = positionLocal.add(vec3(0, swell.mul(smoothstep(120, 40, far)), 0));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = SEA;
  return mesh;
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
