// @ts-nocheck
// One small tile of gradient noise, made once. Reading it costs a texture fetch; working the same noise out in the
// shader cost several times that, three times per surface pixel and twice more on every pixel of the print.
import * as THREE from "three/webgpu";
import { float, texture } from "three/tsl";

const CELLS = 32, PER = 8, SIZE = CELLS * PER;
const bytes = new Uint8Array(SIZE * SIZE * 4), angle = [];
let seed = 7;
for (let i = 0; i < CELLS * CELLS; i++) { seed = (seed * 48271) % 2147483647; angle.push(seed / 2147483647 * Math.PI * 2); }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  const gx = x / PER, gy = y / PER, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
  const dot = (cx, cy) => { const a = angle[(cy % CELLS) * CELLS + (cx % CELLS)]; return Math.cos(a) * (gx - cx) + Math.sin(a) * (gy - cy); };
  const lerp = (p, q, t) => p + (q - p) * t, u = fade(fx);
  const n = lerp(lerp(dot(ix, iy), dot(ix + 1, iy), u), lerp(dot(ix, iy + 1), dot(ix + 1, iy + 1), u), fade(fy));
  bytes.fill(Math.round(Math.max(0, Math.min(1, .5 + n * .7)) * 255), (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);
}
const tile = new THREE.DataTexture(bytes, SIZE, SIZE);
tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
tile.magFilter = tile.minFilter = THREE.LinearFilter;
tile.needsUpdate = true;
/** About -1..1 with features one unit across, like mx_noise_float. */
export const noise = (q) => texture(tile, q.div(float(CELLS)), float(0)).r.mul(2).sub(1);
