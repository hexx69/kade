// Collects the instances, lights, colliders and walk nodes of one chunk in the contract's exact record layouts.
// Everything is built from unit meshes, so most helpers just turn "a box from here to there" into position + scale + rotation.
import {
  COLLIDER_WORDS, C, ERA, FLAG, I, INSTANCE_WORDS, L, LIGHT_WORDS, MATERIAL as M, MESH, NODE_WORDS, SHAPE,
} from "../../shared/contract.ts";
import type { CatalogMesh, WorldChunk } from "../../shared/contract.ts";

export const rgb = (r: number, g: number, b: number, a = 255): number => (((a << 24) | (b << 16) | (g << 8) | r) >>> 0);
export const WHITE = 0xffffffff;

export const P = ERA.PRESENT, F = ERA.FUTURE, BOTH = ERA.BOTH;

/** Yaw whose local +Z points out of face f (0 = -Z, 1 = +X, 2 = +Z, 3 = -X). */
export const FACE_YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2] as const;
export const FACE_NX = [0, 1, 0, -1] as const;
export const FACE_NZ = [-1, 0, 1, 0] as const;

/** A local 2D frame on the ground: u runs to the right as seen from outside, v runs outward (along the frame's +Z). */
export class Frame {
  ox: number;
  oz: number;
  yaw: number;
  private c: number;
  private s: number;
  constructor(ox: number, oz: number, yaw: number) {
    this.ox = ox;
    this.oz = oz;
    this.yaw = yaw;
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
  }
  x(u: number, v: number): number {
    return this.ox + u * this.c + v * this.s;
  }
  z(u: number, v: number): number {
    return this.oz - u * this.s + v * this.c;
  }
}

// ---- tiny quaternion helpers (xyzw) -----------------------------------------------------------------------------------
const Q: [number, number, number, number] = [0, 0, 0, 1];
function qmul(ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number): void {
  Q[0] = aw * bx + ax * bw + ay * bz - az * by;
  Q[1] = aw * by - ax * bz + ay * bw + az * bx;
  Q[2] = aw * bz + ax * by - ay * bx + az * bw;
  Q[3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** yaw (about Y) * pitch (about X) * roll (about Z), written into Q. */
function qYPR(yaw: number, pitch: number, roll: number): void {
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
  if (pitch === 0 && roll === 0) { Q[0] = 0; Q[1] = sy; Q[2] = 0; Q[3] = cy; return; }
  const sx = Math.sin(pitch / 2), cx = Math.cos(pitch / 2), sz = Math.sin(roll / 2), cz = Math.cos(roll / 2);
  qmul(0, sy, 0, cy, sx, 0, 0, cx);
  const x = Q[0], y = Q[1], z = Q[2], w = Q[3];
  qmul(x, y, z, w, 0, 0, sz, cz);
}

// ---- stroke font for neon signs ---------------------------------------------------------------------------------------
// 3 x 5 grid of points, index = col + 3 * row, row 0 at the bottom. Pairs are the strokes.
const FONT: Record<string, number[]> = {
  A: [0, 6, 6, 12, 12, 14, 14, 8, 8, 2, 6, 8], B: [0, 12, 12, 14, 14, 8, 8, 6, 8, 2, 2, 0], C: [14, 12, 12, 0, 0, 2],
  D: [0, 12, 12, 13, 13, 8, 8, 1, 1, 0], E: [14, 12, 12, 0, 0, 2, 6, 7], F: [14, 12, 12, 0, 6, 7],
  G: [14, 12, 12, 0, 0, 2, 2, 8, 8, 7], H: [0, 12, 2, 14, 6, 8], I: [12, 14, 1, 13, 0, 2], J: [14, 2, 2, 0, 0, 3],
  K: [0, 12, 14, 6, 6, 2], L: [12, 0, 0, 2], M: [0, 12, 12, 7, 7, 14, 14, 2], N: [0, 12, 12, 2, 2, 14],
  O: [0, 12, 12, 14, 14, 2, 2, 0], P: [0, 12, 12, 14, 14, 8, 8, 6], Q: [0, 12, 12, 14, 14, 2, 2, 0, 4, 2],
  R: [0, 12, 12, 14, 14, 8, 8, 6, 6, 2], S: [14, 12, 12, 6, 6, 8, 8, 2, 2, 0], T: [12, 14, 1, 13],
  U: [12, 0, 0, 2, 2, 14], V: [12, 1, 1, 14], W: [12, 0, 0, 7, 7, 2, 2, 14], X: [12, 2, 0, 14], Y: [12, 7, 14, 7, 7, 1],
  Z: [12, 14, 14, 0, 0, 2],
  "0": [0, 12, 12, 14, 14, 2, 2, 0], "1": [10, 13, 13, 1], "2": [12, 14, 14, 8, 8, 6, 6, 0, 0, 2],
  "3": [12, 14, 14, 2, 2, 0, 6, 8], "4": [12, 6, 6, 8, 14, 2], "5": [14, 12, 12, 6, 6, 8, 8, 2, 2, 0],
  "6": [14, 12, 12, 0, 0, 2, 2, 8, 8, 6], "7": [12, 14, 14, 0], "8": [0, 12, 12, 14, 14, 2, 2, 0, 6, 8],
  "9": [6, 12, 12, 14, 14, 2, 6, 8], "-": [6, 8], "/": [0, 14],
};

export interface Counts { instances: number; present: number; future: number; lightsP: number; lightsF: number; colliders: number; nodes: number; edges: number }

export class ChunkBuilder {
  cx: number;
  cz: number;
  /** Era mask applied to everything added until changed. */
  era: number = BOTH;
  private f32: Float32Array;
  private u32: Uint32Array;
  n = 0;
  private lf: Float32Array;
  private lu: Uint32Array;
  nl = 0;
  private cf: Float32Array;
  private cu: Uint32Array;
  nc = 0;
  private nf: Float32Array;
  private nu: Uint32Array;
  nn = 0;
  private nodeIndex = new Map<string, number>();
  private edgeList: number[] = [];

  private optional: { first: number; end: number; priority: number }[] = [];
  private catalog: ReadonlyMap<string, CatalogMesh> | undefined;

  constructor(cx: number, cz: number, catalog?: ReadonlyMap<string, CatalogMesh>) {
    this.catalog = catalog;
    this.cx = cx;
    this.cz = cz;
    const ib = new ArrayBuffer(4096 * INSTANCE_WORDS * 4);
    this.f32 = new Float32Array(ib); this.u32 = new Uint32Array(ib);
    const lb = new ArrayBuffer(64 * LIGHT_WORDS * 4);
    this.lf = new Float32Array(lb); this.lu = new Uint32Array(lb);
    const cb = new ArrayBuffer(256 * COLLIDER_WORDS * 4);
    this.cf = new Float32Array(cb); this.cu = new Uint32Array(cb);
    const nb = new ArrayBuffer(256 * NODE_WORDS * 4);
    this.nf = new Float32Array(nb); this.nu = new Uint32Array(nb);
  }

  // ---- instances ----------------------------------------------------------------------------------------------------
  /** Fit a base-origin model to the fallback's footprint and preserve the same collision envelope. */
  model(name: string, material: number, x: number, base: number, z: number,
    width: number, height: number, depth: number, yaw: number, tint = WHITE): boolean {
    const mesh = this.catalog?.get(name);
    if (!mesh || (this.era & (mesh.eraMask ?? BOTH)) !== this.era) return false;
    const sx = width / (mesh.max[0] - mesh.min[0]);
    const sy = height / (mesh.max[1] - mesh.min[1]);
    const sz = depth / (mesh.max[2] - mesh.min[2]);
    const offX = -(mesh.max[0] + mesh.min[0]) * sx / 2;
    const offZ = -(mesh.max[2] + mesh.min[2]) * sz / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.put(mesh.id, material, x + offX * c + offZ * s, base - mesh.min[1] * sy,
      z - offX * s + offZ * c, sx, sy, sz, tint, 0, yaw, 0, 0, 1);
    return true;
  }

  /** The one place instances are written. Position is the centre of the unit mesh. */
  put(mesh: number, mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tint = WHITE, em = 0, yaw = 0, pitch = 0, roll = 0, shadow = -1): void {
    if (this.n * INSTANCE_WORDS >= this.f32.length) {
      const nb = new ArrayBuffer(this.f32.byteLength * 2);
      const nf = new Float32Array(nb);
      nf.set(this.f32);
      this.f32 = nf; this.u32 = new Uint32Array(nb);
    }
    qYPR(yaw, pitch, roll);
    const o = this.n++ * INSTANCE_WORDS, f = this.f32, u = this.u32;
    f[o + I.POS] = x; f[o + I.POS + 1] = y; f[o + I.POS + 2] = z; u[o + I.MESH] = mesh;
    f[o + I.ROT] = Q[0]; f[o + I.ROT + 1] = Q[1]; f[o + I.ROT + 2] = Q[2]; f[o + I.ROT + 3] = Q[3];
    f[o + I.SCALE] = sx; f[o + I.SCALE + 1] = sy; f[o + I.SCALE + 2] = sz;
    // Shadows only for things big enough to read in a shadow map; glow and glass never cast.
    const big = Math.max(sx, sy, sz) > 1.2 && mat !== M.GLASS && mat !== M.NEON && mat !== M.HOLOGRAM;
    const cast = shadow < 0 ? big : shadow > 0;
    u[o + I.FLAGS] = this.era | (cast ? FLAG.CAST_SHADOW : 0);
    u[o + I.ENTITY] = 0; u[o + I.TINT] = tint; f[o + I.EMISSIVE] = em; u[o + I.MATERIAL] = mat;
  }
  box(mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tint = WHITE, em = 0, yaw = 0): void {
    this.put(MESH.BOX, mat, x, y, z, sx, sy, sz, tint, em, yaw);
  }
  /** Axis-aligned box from min to max corner. */
  ext(mat: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint = WHITE, em = 0): void {
    this.put(MESH.BOX, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, tint, em);
  }
  /** Vertical cylinder centred at (x, y, z). */
  cyl(mat: number, x: number, y: number, z: number, d: number, h: number, tint = WHITE, em = 0): void {
    this.put(MESH.CYLINDER, mat, x, y, z, d, h, d, tint, em);
  }
  sph(mat: number, x: number, y: number, z: number, d: number, tint = WHITE, em = 0, sy = 1): void {
    this.put(MESH.SPHERE, mat, x, y, z, d, d * sy, d, tint, em);
  }
  /** A thin cylinder or box between two points. */
  seg(mat: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, th: number, tint = WHITE, em = 0, mesh: number = MESH.CYLINDER): void {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    // Rotation taking +Y onto d: axis = Y x d, w = 1 + Y.d, then normalise.
    const nx = dx / len, ny = dy / len, nz = dz / len;
    let qx = nz, qy = 0, qz = -nx, qw = 1 + ny;
    if (qw < 1e-6) { qx = 1; qy = 0; qz = 0; qw = 0; }
    const ql = Math.hypot(qx, qy, qz, qw);
    qx /= ql; qy /= ql; qz /= ql; qw /= ql;
    this.putQ(mesh, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, th, len, th, qx, qy, qz, qw, tint, em);
  }
  putQ(mesh: number, mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, qx: number, qy: number, qz: number, qw: number, tint = WHITE, em = 0): void {
    this.put(mesh, mat, x, y, z, sx, sy, sz, tint, em, 0, 0, 0, -1);
    const o = (this.n - 1) * INSTANCE_WORDS;
    this.f32[o + I.ROT] = qx; this.f32[o + I.ROT + 1] = qy; this.f32[o + I.ROT + 2] = qz; this.f32[o + I.ROT + 3] = qw;
  }
  /** Catenary-ish cable through n segments with the given sag in metres. */
  cable(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sag: number, n: number, th = 0.035, tint = rgb(18, 18, 20)): void {
    let px = x0, py = y0, pz = z0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const y = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t);
      this.seg(M.RUBBER, px, py, pz, x, y, z, th, tint, 0, MESH.BOX);
      px = x; py = y; pz = z;
    }
  }

  // ---- frame-relative helpers (u right, v outward, y up) ---------------------------------------------------------------
  fbox(f: Frame, mat: number, u: number, y: number, v: number, su: number, sy: number, sv: number, tint = WHITE, em = 0, dyaw = 0, pitch = 0, roll = 0): void {
    this.put(MESH.BOX, mat, f.x(u, v), y, f.z(u, v), su, sy, sv, tint, em, f.yaw + dyaw, pitch, roll);
  }
  fcyl(f: Frame, mat: number, u: number, y: number, v: number, d: number, h: number, tint = WHITE, em = 0): void {
    this.put(MESH.CYLINDER, mat, f.x(u, v), y, f.z(u, v), d, h, d, tint, em);
  }
  fsph(f: Frame, mat: number, u: number, y: number, v: number, d: number, tint = WHITE, em = 0): void {
    this.put(MESH.SPHERE, mat, f.x(u, v), y, f.z(u, v), d, d, d, tint, em);
  }
  /** A cylinder lying along the frame's u axis (roll 90 degrees). */
  fcylU(f: Frame, mat: number, u: number, y: number, v: number, d: number, len: number, tint = WHITE, em = 0): void {
    this.put(MESH.CYLINDER, mat, f.x(u, v), y, f.z(u, v), d, len, d, tint, em, f.yaw, 0, Math.PI / 2);
  }
  /** A cylinder lying along the frame's v axis. */
  fcylV(f: Frame, mat: number, u: number, y: number, v: number, d: number, len: number, tint = WHITE, em = 0): void {
    this.put(MESH.CYLINDER, mat, f.x(u, v), y, f.z(u, v), d, len, d, tint, em, f.yaw, Math.PI / 2, 0);
  }
  /** Neon (or any) stroke text, centred on u, standing in the frame plane at depth v, facing outward. */
  ftext(f: Frame, str: string, u: number, y: number, v: number, h: number, tint: number, em: number, th = 0.07, mat: number = M.NEON, dyaw = 0): void {
    const k = h / 4, adv = 3 * k;
    let u0 = u - (str.length * adv - k) / 2;
    for (let ci = 0; ci < str.length; ci++, u0 += adv) {
      const g = FONT[str[ci]];
      if (!g) continue;
      for (let i = 0; i < g.length; i += 2) {
        const a = g[i], b = g[i + 1];
        const ax = u0 + (a % 3) * k, ay = y - h / 2 + Math.floor(a / 3) * k;
        const bx = u0 + (b % 3) * k, by = y - h / 2 + Math.floor(b / 3) * k;
        const len = Math.hypot(bx - ax, by - ay) + th;
        const ang = Math.atan2(by - ay, bx - ax);
        const mu = (ax + bx) / 2;
        this.put(MESH.BOX, mat, f.x(mu, v), (ay + by) / 2, f.z(mu, v), len, th, th, tint, em, f.yaw + dyaw, 0, ang, 0);
      }
    }
  }

  // ---- lights ---------------------------------------------------------------------------------------------------------
  light(x: number, y: number, z: number, range: number, r: number, g: number, b: number, intensity: number, flicker = 0, dx = 0, dy = 0, dz = 0, cosOuter = -1): void {
    if ((this.nl + 1) * LIGHT_WORDS > this.lf.length) {
      const nb = new ArrayBuffer(this.lf.byteLength * 2);
      const nf = new Float32Array(nb); nf.set(this.lf); this.lf = nf; this.lu = new Uint32Array(nb);
    }
    const o = this.nl++ * LIGHT_WORDS, f = this.lf;
    f[o + L.POS] = x; f[o + L.POS + 1] = y; f[o + L.POS + 2] = z; f[o + L.RANGE] = range;
    f[o + L.COLOR] = r; f[o + L.COLOR + 1] = g; f[o + L.COLOR + 2] = b; f[o + L.INTENSITY] = intensity;
    f[o + L.DIR] = dx; f[o + L.DIR + 1] = dy; f[o + L.DIR + 2] = dz; f[o + L.COS_OUTER] = cosOuter;
    this.lu[o + L.ERA] = this.era; f[o + L.FLICKER] = flicker;
  }
  /** Downward cone, for lamps. */
  spot(x: number, y: number, z: number, range: number, r: number, g: number, b: number, intensity: number, cosOuter: number, flicker = 0): void {
    this.light(x, y, z, range, r, g, b, intensity, flicker, 0, -1, 0, cosOuter);
  }

  /** How many lights are visible in the given era so far; dressing code uses it to stay inside the per-chunk budget. */
  lightsFor(era: number): number {
    let k = 0;
    for (let i = 0; i < this.nl; i++) if (this.lu[i * LIGHT_WORDS + L.ERA] & era) k++;
    return k;
  }

  // ---- colliders ------------------------------------------------------------------------------------------------------
  colBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0, era = this.era): void {
    const o = this.colSlot();
    const f = this.cf;
    f[o + C.POS] = x; f[o + C.POS + 1] = y; f[o + C.POS + 2] = z; this.cu[o + C.SHAPE] = SHAPE.BOX;
    f[o + C.ROT] = 0; f[o + C.ROT + 1] = Math.sin(yaw / 2); f[o + C.ROT + 2] = 0; f[o + C.ROT + 3] = Math.cos(yaw / 2);
    f[o + C.HALF] = hx; f[o + C.HALF + 1] = hy; f[o + C.HALF + 2] = hz; this.cu[o + C.ERA] = era;
  }
  colExt(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, era = this.era): void {
    this.colBox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0, era);
  }
  /** Vertical cylinder collider; y is the centre. */
  colCyl(x: number, y: number, z: number, radius: number, halfHeight: number, era = this.era): void {
    const o = this.colSlot();
    const f = this.cf;
    f[o + C.POS] = x; f[o + C.POS + 1] = y; f[o + C.POS + 2] = z; this.cu[o + C.SHAPE] = SHAPE.CYLINDER;
    f[o + C.ROT] = 0; f[o + C.ROT + 1] = 0; f[o + C.ROT + 2] = 0; f[o + C.ROT + 3] = 1;
    f[o + C.HALF] = radius; f[o + C.HALF + 1] = halfHeight; f[o + C.HALF + 2] = 0; this.cu[o + C.ERA] = era;
  }
  private colSlot(): number {
    if ((this.nc + 1) * COLLIDER_WORDS > this.cf.length) {
      const nb = new ArrayBuffer(this.cf.byteLength * 2);
      const nf = new Float32Array(nb); nf.set(this.cf); this.cf = nf; this.cu = new Uint32Array(nb);
    }
    return this.nc++ * COLLIDER_WORDS;
  }

  // ---- walk graph -----------------------------------------------------------------------------------------------------
  /** Returns the index of the node at this spot, creating it on first use (1 cm tolerance). */
  node(x: number, y: number, z: number): number {
    const key = Math.round(x * 100) + "," + Math.round(z * 100);
    const have = this.nodeIndex.get(key);
    if (have !== undefined) return have;
    if ((this.nn + 1) * NODE_WORDS > this.nf.length) {
      const nb = new ArrayBuffer(this.nf.byteLength * 2);
      const nf = new Float32Array(nb); nf.set(this.nf); this.nf = nf; this.nu = new Uint32Array(nb);
    }
    const o = this.nn * NODE_WORDS;
    this.nf[o] = x; this.nf[o + 1] = y; this.nf[o + 2] = z; this.nu[o + 3] = BOTH;
    this.nodeIndex.set(key, this.nn);
    return this.nn++;
  }
  edge(a: number, b: number): void {
    if (a !== b) this.edgeList.push(a, b);
  }

  optionalSince(first: number, priority: number): void {
    if (first < this.n) this.optional.push({ first, end: this.n, priority });
  }

  trimDetails(limit: number): void {
    if (this.n <= limit) return;
    const keep = new Uint8Array(this.n);
    keep.fill(1);
    const counts = this.counts();
    let present = counts.present, future = counts.future, remaining = this.n;
    this.optional.sort((a, b) => a.priority - b.priority);
    for (const { first, end } of this.optional) {
      if (remaining <= limit) break;
      let p = 0, f = 0, n = 0;
      for (let i = first; i < end; i++) {
        if (!keep[i]) continue;
        const era = this.u32[i * INSTANCE_WORDS + I.FLAGS];
        if (era & P) p++;
        if (era & F) f++;
        n++;
      }
      if (present - p < 600 || future - f < 600) continue;
      keep.fill(0, first, end);
      present -= p;
      future -= f;
      remaining -= n;
    }
    if (remaining === this.n) return;
    let write = 0;
    for (let i = 0; i < this.n; i++) {
      if (!keep[i]) continue;
      const o = i * INSTANCE_WORDS;
      if (write !== o) this.u32.copyWithin(write, o, o + INSTANCE_WORDS);
      write += INSTANCE_WORDS;
    }
    this.n = remaining;
  }

  counts(): Counts {
    let present = 0, future = 0;
    for (let i = 0; i < this.n; i++) {
      const e = this.u32[i * INSTANCE_WORDS + I.FLAGS] & FLAG.ERA_MASK;
      if (e & P) present++;
      if (e & F) future++;
    }
    let lp = 0, lf = 0;
    for (let i = 0; i < this.nl; i++) {
      const e = this.lu[i * LIGHT_WORDS + L.ERA];
      if (e & P) lp++;
      if (e & F) lf++;
    }
    return { instances: this.n, present, future, lightsP: lp, lightsF: lf, colliders: this.nc, nodes: this.nn, edges: this.edgeList.length / 2 };
  }

  finish(): WorldChunk {
    return {
      cx: this.cx, cz: this.cz,
      instances: this.f32.slice(0, this.n * INSTANCE_WORDS).buffer as ArrayBuffer,
      lights: this.lf.slice(0, this.nl * LIGHT_WORDS).buffer as ArrayBuffer,
      colliders: this.cf.slice(0, this.nc * COLLIDER_WORDS).buffer as ArrayBuffer,
      nodes: this.nf.slice(0, this.nn * NODE_WORDS).buffer as ArrayBuffer,
      edges: new Uint32Array(this.edgeList).buffer as ArrayBuffer,
    };
  }
}
