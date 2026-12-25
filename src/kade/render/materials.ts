// @ts-nocheck
// Ink materials, copied from lab/ink.ts with flat tones. Each object writes `albedo` (colour, tone) and `shape`
// (view normal, hatch); the light pass is white Lambert, and composite.ts turns the three into the print.
import * as THREE from "three/webgpu";
import { Fn, abs, cameraPosition, color, float, floor, fract, length, log2, max, mix, mrt, normalGeometry, normalView, normalWorld, positionGeometry, positionWorld, select, smoothstep, vec2, vec3, vec4 } from "three/tsl";
import { noise } from "./noise.ts";

export const UNLIT = vec4(0, 0, 0, 0);
/** The face of a box a point belongs to, so hatching lies flat without texture coordinates. */
const flat = (p, n) => { const a = abs(n); return select(a.y.greaterThan(.62), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)); };
/** Engraver's lines that belong to the surface. Spacing doubles with distance, so they never swim. */
const hatch = Fn(([q, dist]) => {
  const l = log2(max(dist, .5).mul(.0052)), k = floor(l), f = fract(l), w = noise(q.mul(1.7)).mul(.25);
  const lines = (s) => smoothstep(.45, .75, abs(fract(q.x.add(q.y.mul(.9)).div(s).add(w)).sub(.5)).mul(2));
  const gaps = smoothstep(-.25, .30, noise(vec2(q.x.sub(q.y).mul(1.3).div(k.exp2()).mul(.05), q.x.add(q.y).div(k.exp2()).mul(.45))));
  return mix(lines(k.exp2()), lines(k.add(1).exp2()), smoothstep(.35, .85, f)).mul(gaps);
});
export function ink(base, tone = float(1)) {
  const m = new THREE.MeshLambertNodeMaterial();
  m.colorNode = vec3(1);
  m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), hatch(flat(positionWorld, normalWorld), length(positionWorld.sub(cameraPosition)))) });
  return m;
}
/** For figures that move and bend: the hatching is pinned to the body as modelled, so it does not swim. */
export function skinned(base, tone, width = 1) {
  const m = new THREE.MeshLambertNodeMaterial();
  m.colorNode = vec3(1);
  m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), hatch(flat(positionGeometry, normalGeometry), length(positionWorld.sub(cameraPosition))).mul(width)) });
  return m;
}
export function unlit(colour, options = {}) {
  const m = new THREE.MeshBasicNodeMaterial(options);
  m.colorNode = colour; m.mrtNode = mrt({ albedo: vec4(colour, 1), shape: UNLIT });
  return m;
}
/** Every material of this area, made once: all compile behind the loading screen. */
export function palette() {
  const height = positionWorld.sub(cameraPosition).normalize().y;
  return {
    stone: ink(color(0xd8c7b2), float(.86)), paving: ink(color(0xf0e4d8)), wood: ink(color(0x7a4a2e), float(.8)),
    sea: unlit(color(0x0a2a80)),
    sky: unlit(mix(color(0x6f9fe8), color(0x123f9e), smoothstep(0, .5, height)), { side: THREE.BackSide, depthWrite: false }),
  };
}
