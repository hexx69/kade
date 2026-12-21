// Procedural unit meshes for every MESH id. Vertex = f32x3 position, snorm16x4 (normal xyz, part id in w), 20 bytes.
// The part id lets one mesh carry several surfaces (car paint, glass, trim, lamps) without extra draws.
import { MESH } from "../shared/contract.ts";

export const VERTEX_STRIDE = 20;
export const PART = { BODY: 0, GLASS: 1, TRIM: 2, HEADLAMP: 3, TAILLAMP: 4 } as const;

export interface MeshInfoCpu {
  indexCount: number; firstIndex: number; baseVertex: number; radius: number; center: [number, number, number];
}
export interface MeshSet { vertices: ArrayBuffer; indices: Uint32Array; infos: MeshInfoCpu[] }

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  part: number[] = [];
  idx: number[] = [];
  count() { return this.pos.length / 3; }
  vert(p: V3, n: V3, part = 0): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.part.push(part);
    return this.count() - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }

  /** Parametric grid. fn(u,v) gives a position; normals come from finite differences. Winding is fixed to face outward. */
  grid(fn: (u: number, v: number) => V3, nu: number, nv: number, partFn?: (iu: number, iv: number) => number, vClamp = 0.003): void {
    const base = this.count();
    const pts: V3[] = [];
    const nrms: V3[] = [];
    const e = 1e-3;
    let outward = 0;
    let c: V3 = [0, 0, 0];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      pts.push(p); c = [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
    }
    c = [c[0] / pts.length, c[1] / pts.length, c[2] / pts.length];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = clamp(j / nv, vClamp, 1 - vClamp);
      const du = sub(fn(u + e, v), fn(u - e, v));
      const dv = sub(fn(u, v + e), fn(u, v - e));
      const n = norm(cross(du, dv));
      nrms.push(n);
      outward += dot(n, sub(pts[j * (nu + 1) + i], c));
    }
    const flip = outward < 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const n = nrms[j * (nu + 1) + i];
      this.vert(pts[j * (nu + 1) + i], flip ? [-n[0], -n[1], -n[2]] : n, partFn ? partFn(Math.min(i, nu - 1), Math.min(j, nv - 1)) : 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, d = a + nu + 1, cc = d + 1;
      if (flip) this.quad(a, d, cc, b); else this.quad(a, b, cc, d);
    }
  }

  /** Surface of revolution around Y from a profile of (radius, y, normalRadius, normalY). */
  lathe(profile: number[][], seg: number, part = 0): void {
    const base = this.count();
    const rings = profile.length;
    for (let r = 0; r < rings; r++) {
      const [rad, y, nr, ny] = profile[r];
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        this.vert([rad * ca, y, rad * sa], norm([nr * ca, ny, nr * sa]), part);
      }
    }
    for (let r = 0; r < rings - 1; r++) for (let s = 0; s < seg; s++) {
      const a = base + r * (seg + 1) + s, b = a + 1, d = a + seg + 1, c = d + 1;
      // Profile runs top to bottom; with +angle going from +X towards +Z this winding faces outwards.
      this.quad(a, b, c, d);
    }
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, part = 0, bevel = 0): void {
    if (bevel > 0) { this.bevelBox(cx, cy, cz, sx, sy, sz, part, bevel); return; }
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces: [V3, V3, V3][] = [
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const ext = (a: V3) => Math.abs(a[0]) * hx + Math.abs(a[1]) * hy + Math.abs(a[2]) * hz;
    for (const [n, u, v] of faces) {
      const ps: number[] = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const du = a * ext(u), dv = b * ext(v), dn = ext(n);
        ps.push(this.vert([
          cx + n[0] * dn + u[0] * du + v[0] * dv,
          cy + n[1] * dn + u[1] * du + v[1] * dv,
          cz + n[2] * dn + u[2] * du + v[2] * dv,
        ], n, part));
      }
      this.quad(ps[0], ps[1], ps[2], ps[3]);
    }
  }

  /** Box with rounded edges: a subdivided cube pushed onto an inset box plus a radius. */
  bevelBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, part: number, r: number, seg = 3): void {
    const h: V3 = [sx / 2 - r, sy / 2 - r, sz / 2 - r];
    const half: V3 = [sx / 2, sy / 2, sz / 2];
    const axisCoords = (k: number): number[] => {
      // Lines at the flat extent plus `seg` steps across each rounded band, as fractions of the half extent.
      const hh = h[k], ff = half[k];
      const out = [-ff];
      for (let i = 1; i < seg; i++) out.push(-ff + (ff - hh) * (i / seg));
      out.push(-hh, hh);
      for (let i = 1; i < seg; i++) out.push(hh + (ff - hh) * (i / seg));
      out.push(ff);
      return out;
    };
    const coords = [axisCoords(0), axisCoords(1), axisCoords(2)];
    const dirs: [number, number, number][] = [[0, 1, 2], [0, 2, 1], [1, 2, 0]]; // (u axis, v axis, normal axis)
    for (const [ua, va, na] of dirs) for (const sgn of [1, -1]) {
      const base = this.count();
      const cu = coords[ua], cv = coords[va];
      for (let j = 0; j < cv.length; j++) for (let i = 0; i < cu.length; i++) {
        const q: V3 = [0, 0, 0];
        q[ua] = cu[i]; q[va] = cv[j]; q[na] = sgn * half[na];
        const inner: V3 = [clamp(q[0], -h[0], h[0]), clamp(q[1], -h[1], h[1]), clamp(q[2], -h[2], h[2])];
        const n = norm(sub(q, inner));
        this.vert([cx + inner[0] + n[0] * r, cy + inner[1] + n[1] * r, cz + inner[2] + n[2] * r], n, part);
      }
      const w = cu.length;
      // Choose the winding so that (u x v) agrees with the outward normal.
      const uv: V3 = [0, 0, 0], vv: V3 = [0, 0, 0];
      uv[ua] = 1; vv[va] = 1;
      const nn = cross(uv, vv);
      const faceOut = nn[na] * sgn > 0;
      for (let j = 0; j < cv.length - 1; j++) for (let i = 0; i < w - 1; i++) {
        const a = base + j * w + i, b = a + 1, d = a + w, c = d + 1;
        if (faceOut) this.quad(a, b, c, d); else this.quad(a, d, c, b);
      }
    }
  }

  /** Transform helper: appends another builder's geometry. */
  append(o: Builder, t: (p: V3) => V3, tn: (n: V3) => V3) {
    const base = this.count();
    for (let i = 0; i < o.count(); i++) {
      this.vert(t([o.pos[i * 3], o.pos[i * 3 + 1], o.pos[i * 3 + 2]]), tn([o.nrm[i * 3], o.nrm[i * 3 + 1], o.nrm[i * 3 + 2]]), o.part[i]);
    }
    for (const i of o.idx) this.idx.push(base + i);
  }
}

// ---- primitives ----------------------------------------------------------------------------------------------------------

function cylinderProfile(radius: number, halfH: number, bevel: number, arc = 3): number[][] {
  const p: number[][] = [[0, halfH, 0, 1], [radius - bevel, halfH, 0, 1]];
  for (let i = 1; i <= arc; i++) {
    const t = (i / arc) * Math.PI / 2;
    p.push([radius - bevel + bevel * Math.sin(t), halfH - bevel + bevel * Math.cos(t), Math.sin(t), Math.cos(t)]);
  }
  for (let i = 0; i <= arc; i++) {
    const t = (i / arc) * Math.PI / 2;
    p.push([radius - bevel + bevel * Math.cos(t), -halfH + bevel - bevel * Math.sin(t), Math.cos(t), -Math.sin(t)]);
  }
  p.push([radius - bevel, -halfH, 0, -1], [0, -halfH, 0, -1]);
  return p;
}

function buildBox(b: Builder) { b.box(0, 0, 0, 1, 1, 1); }
function buildBevelBox(b: Builder) { b.bevelBox(0, 0, 0, 1, 1, 1, 0, 0.03); }
function buildCylinder(b: Builder) {
  // Separate flat caps get their own normals; the lathe rim carries the bevel.
  b.lathe(cylinderProfile(0.5, 0.5, 0.04), 32);
}
function buildSphere(b: Builder) {
  const p: number[][] = [];
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI;
    p.push([0.5 * Math.sin(t), 0.5 * Math.cos(t), Math.sin(t), Math.cos(t)]);
  }
  b.lathe(p, 32);
}
function buildCapsule(b: Builder) {
  const p: number[][] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI / 2;
    p.push([0.25 * Math.sin(t), 0.25 + 0.25 * Math.cos(t), Math.sin(t), Math.cos(t)]);
  }
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI / 2;
    p.push([0.25 * Math.cos(t), -0.25 - 0.25 * Math.sin(t), Math.cos(t), -Math.sin(t)]);
  }
  b.lathe(p, 20);
}
function buildWedge(b: Builder) {
  // Rises towards -Z: top surface y = -z.
  const tri = (a: V3, bb: V3, c: V3, n: V3) => { const i = b.vert(a, n), j = b.vert(bb, n), k = b.vert(c, n); b.tri(i, j, k); };
  const q = (a: V3, bb: V3, c: V3, d: V3, n: V3) => { b.quad(b.vert(a, n), b.vert(bb, n), b.vert(c, n), b.vert(d, n)); };
  q([-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], [0, -1, 0]);
  q([0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0, 0, -1]); // tall back, faces -Z
  const s = Math.SQRT1_2;
  q([-0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, -0.5], [0, s, s]); // slope
  tri([0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [1, 0, 0]);
  tri([-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, -0.5], [-1, 0, 0]);
}
function buildPlane(b: Builder) {
  const n: V3 = [0, 1, 0];
  b.quad(b.vert([-0.5, 0, 0.5], n), b.vert([0.5, 0, 0.5], n), b.vert([0.5, 0, -0.5], n), b.vert([-0.5, 0, -0.5], n));
}
function buildTorso(b: Builder) {
  // Tapered rounded chest: wide shoulders, narrower waist, slightly squared (superellipse) section, domed ends.
  const fn = (u: number, v: number): V3 => {
    const t = v; // 0 bottom .. 1 top
    let w = lerp(0.8, 0.7, smooth(0, 0.3, t));
    w = lerp(w, 1.0, smooth(0.35, 0.82, t));
    const endTop = clamp((t - 0.86) / 0.14, 0, 1);
    const endBot = clamp((0.07 - t) / 0.07, 0, 1);
    const e = Math.sqrt(Math.max(0, 1 - endTop * endTop)) * Math.sqrt(Math.max(0, 1 - endBot * endBot));
    const a = u * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const n = 2.6;
    const x = 0.5 * w * e * Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n);
    const z = 0.5 * 0.62 * lerp(0.92, 1.0, smooth(0.2, 0.8, t)) * e * Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n);
    const y = -0.5 + t - 0.03 * endTop * endTop + 0.03 * endBot * endBot;
    return [x, y, z];
  };
  b.grid(fn, 32, 28);
}
function buildHead(b: Builder) {
  const fn = (u: number, v: number): V3 => {
    const a = u * Math.PI * 2;
    const t = v * Math.PI; // 0 top .. PI bottom
    const y = 0.5 * Math.cos(t);
    const r = 0.5 * Math.sin(t);
    const jaw = lerp(0.74, 1.0, smooth(-0.5, 0.15, y));
    let x = r * Math.cos(a) * jaw;
    let z = r * Math.sin(a) * 0.9;
    // Brow, nose and chin on the -Z face.
    const front = Math.max(0, -Math.sin(a));
    z -= front * (0.07 * Math.exp(-Math.pow((y + 0.02) / 0.1, 2)) + 0.03 * Math.exp(-Math.pow((y - 0.18) / 0.08, 2)) + 0.03 * Math.exp(-Math.pow((y + 0.36) / 0.07, 2)));
    x *= 1.0;
    return [x, y * 1.0, z];
  };
  b.grid(fn, 32, 22);
}

// ---- sedan -------------------------------------------------------------------------------------------------------------------

function buildCar(b: Builder) {
  const L = 4.7, Wm = 1.86, Hm = 1.46;
  // Key stations: z (m, front negative), belt height, roof height, sill height.
  const keys = [
    [-2.35, 0.56, 0.56, 0.30], [-2.15, 0.70, 0.70, 0.27], [-1.60, 0.81, 0.81, 0.21], [-0.95, 0.93, 0.93, 0.18],
    [-0.28, 0.99, 1.43, 0.17], [0.50, 1.00, 1.44, 0.17], [1.38, 0.97, 0.99, 0.17], [1.95, 0.94, 0.94, 0.20],
    [2.25, 0.84, 0.84, 0.24], [2.35, 0.64, 0.64, 0.30],
  ];
  const tab = (z: number): [number, number, number] => {
    for (let i = 0; i < keys.length - 1; i++) {
      if (z <= keys[i + 1][0] || i === keys.length - 2) {
        const t = clamp((z - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1);
        return [lerp(keys[i][1], keys[i + 1][1], t), lerp(keys[i][2], keys[i + 1][2], t), lerp(keys[i][3], keys[i + 1][3], t)];
      }
    }
    return [0.9, 0.9, 0.2];
  };
  const NS = 44; // stations along z, denser near the ends
  const NP = 9; // control points per half section
  const base = b.count();
  const zsM: number[] = [];
  for (let i = 0; i <= NS; i++) zsM.push(2.35 * Math.sin((i / NS - 0.5) * Math.PI) * 0.999);
  const sect = (z: number): V3[] => {
    const [belt, roof, sill] = tab(z);
    const w = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z / 2.35), 4.5)), 1 / 4.5);
    const W = 0.93 * w;
    const g = roof - belt;
    const k = smooth(0.0, 0.12, g);
    const Wr = lerp(0.8, 0.64, 0.5) * w * 0.93 * 0.9;
    const pts: V3[] = [
      [0, sill, 0], [0.78 * W, sill, 0], [0.97 * W, sill + 0.06, 0], [W, sill + 0.30 * (belt - sill), 0],
      [0.985 * W, belt - 0.12 * (belt - sill), 0], [0.94 * W, belt - 0.015, 0],
      [lerp(0.80, 0.87, k) * W, belt + lerp(0.008, 0, k), 0],
      [lerp(0.55 * W, Wr, k), belt + lerp(0.014, g - 0.04, k), 0],
      [lerp(0.28 * W, 0.62 * Wr, k), belt + lerp(0.018, g - 0.008, k), 0],
    ];
    pts.push([0, belt + lerp(0.02, g, k), 0]);
    return pts;
  };
  // Grid over (station, loop). The loop runs: left top-centre -> left side -> bottom -> right side -> right top-centre.
  const NPT = NP + 1;
  const loopN = NPT * 2 - 1;
  const rows: V3[][] = zsM.map((z) => {
    const half = sect(z);
    const loop: V3[] = [];
    for (let i = NPT - 1; i >= 0; i--) loop.push([-half[i][0], half[i][1], 0]);
    for (let i = 1; i < NPT; i++) loop.push([half[i][0], half[i][1], 0]);
    return loop;
  });
  const P = (i: number, j: number): V3 => {
    const r = rows[i][j];
    const z = zsM[i];
    return [r[0] / Wm, r[1] / Hm - 0.5, z / L];
  };
  // Smooth normals from face normals around each vertex.
  const nv = (NS + 1) * loopN;
  const acc: V3[] = new Array(nv);
  for (let i = 0; i < nv; i++) acc[i] = [0, 0, 0];
  const at = (i: number, j: number) => i * loopN + j;
  const faceN = (i: number, j: number): V3 => {
    const a = P(i, j), bq = P(i, j + 1), d = P(i + 1, j);
    return cross(sub(bq, a), sub(d, a));
  };
  for (let i = 0; i < NS; i++) for (let j = 0; j < loopN - 1; j++) {
    const n = faceN(i, j);
    for (const [di, dj] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const a = acc[at(i + di, j + dj)];
      a[0] += n[0]; a[1] += n[1]; a[2] += n[2];
    }
  }
  // Orientation: make the average normal point away from the centre.
  let out = 0;
  for (let i = 0; i <= NS; i++) for (let j = 0; j < loopN; j++) out += dot(acc[at(i, j)], P(i, j));
  const sgn = out >= 0 ? 1 : -1;
  const seamTop = (j: number) => j === 0 || j === loopN - 1;
  const nrmAt = (i: number, j: number): V3 => {
    const a = acc[at(i, j)];
    let n = norm([a[0] * sgn, a[1] * sgn, a[2] * sgn]);
    if (seamTop(j)) n = norm([0, Math.abs(n[1]) + 0.2, n[2]]);
    return n;
  };
  void base;
  for (let i = 0; i < NS; i++) for (let j = 0; j < loopN - 1; j++) {
    // Classify the quad: glass on the greenhouse segments.
    const zm = (zsM[i] + zsM[i + 1]) / 2;
    const [belt, roof] = tab(zm);
    const g = roof - belt;
    const [, roofA] = tab(zsM[i]);
    const [, roofB] = tab(zsM[i + 1]);
    const slope = Math.abs(roofB - roofA) / Math.max(1e-4, Math.abs(zsM[i + 1] - zsM[i]));
    // segment index counted from the nearer top centre (0..NPT-2 in the half loop)
    const seg = j < NPT - 1 ? NPT - 2 - j : j - (NPT - 1);
    let part: number = PART.BODY;
    if (g > 0.12) {
      const sloped = slope > 0.2;
      if (sloped) { if (seg >= 7) part = PART.GLASS; } // windshield and rear window across the top and roof edge
      else if (seg === 6) {
        // side windows: leave a B pillar between the doors
        const bPillar = Math.abs(zm - 0.12) < 0.1;
        if (!bPillar) part = PART.GLASS;
      }
    }
    // Front and rear fascia: trim lower valance, lamps at the corners.
    const nzAvg = (zsM[i] / 2.35);
    if (part === PART.BODY && Math.abs(nzAvg) > 0.965 && seg <= 8) {
      const yy = (rows[i][j][1] + rows[i][j + 1][1]) / 2;
      if (yy < 0.42) part = PART.TRIM;
    }
    // Own vertices per quad so each surface keeps its part id. Winding follows the sign found above.
    const va = b.vert(P(i, j), nrmAt(i, j), part);
    const vb = b.vert(P(i, j + 1), nrmAt(i, j + 1), part);
    const vc = b.vert(P(i + 1, j + 1), nrmAt(i + 1, j + 1), part);
    const vd = b.vert(P(i + 1, j), nrmAt(i + 1, j), part);
    if (sgn > 0) b.quad(va, vb, vc, vd); else b.quad(va, vd, vc, vb);
  }
  // Add-ons: lamps, grille, wheel arches, mirrors and lower trim.
  const m = (x: number, y: number, z: number): V3 => [x / Wm, y / Hm - 0.5, z / L];
  const addBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, part: number, bev: number) => {
    const t = new Builder();
    t.bevelBox(0, 0, 0, 1, 1, 1, part, bev);
    b.append(t, (p) => m(x + p[0] * sx, y + p[1] * sy, z + p[2] * sz), (n) => norm([n[0] / sx * Wm, n[1] / sy * Hm, n[2] / sz * L]));
  };
  for (const s of [-1, 1]) {
    addBox(s * 0.66, 0.66, -2.27, 0.50, 0.12, 0.10, PART.HEADLAMP, 0.35);
    addBox(s * 0.72, 0.84, 2.24, 0.42, 0.12, 0.09, PART.TAILLAMP, 0.35);
    addBox(s * 0.98, 0.99, -0.78, 0.14, 0.10, 0.22, PART.BODY, 0.3); // mirrors
    addBox(s * 0.93, 0.28, 0.0, 0.05, 0.14, 3.2, PART.TRIM, 0.3); // sill
  }
  addBox(0, 0.52, -2.33, 1.0, 0.16, 0.06, PART.TRIM, 0.3); // grille
  addBox(0, 0.30, -2.3, 1.6, 0.14, 0.12, PART.TRIM, 0.3); // lower valance
  addBox(0, 0.32, 2.3, 1.55, 0.14, 0.1, PART.TRIM, 0.3);
  // Wheel arches: dark discs just proud of the body sides, behind the separate wheel meshes.
  for (const s of [-1, 1]) for (const wz of [-1.45, 1.4]) {
    const t = new Builder();
    t.lathe(cylinderProfile(0.5, 0.5, 0.02), 20, PART.TRIM);
    // axis along X
    b.append(t, (p) => m(s * 0.915 + p[1] * 0.04, 0.34 + p[2] * 0.82, wz + p[0] * 0.82), (n) => norm([n[1] * Wm, n[2] * Hm, n[0] * L]));
  }
}

// ---- assembly ------------------------------------------------------------------------------------------------------------------

const BUILDERS: Record<number, (b: Builder) => void> = {
  [MESH.BOX]: buildBox, [MESH.BEVEL_BOX]: buildBevelBox, [MESH.CYLINDER]: buildCylinder, [MESH.SPHERE]: buildSphere,
  [MESH.CAPSULE]: buildCapsule, [MESH.WEDGE]: buildWedge, [MESH.PLANE]: buildPlane, [MESH.TORSO]: buildTorso,
  [MESH.HEAD]: buildHead, [MESH.CAR_BODY]: buildCar,
};

export function buildMeshes(): MeshSet {
  const all = new Builder();
  const infos: MeshInfoCpu[] = [];
  for (let id = 0; id < MESH.COUNT; id++) {
    const b = new Builder();
    BUILDERS[id](b);
    const baseVertex = all.count();
    const firstIndex = all.idx.length;
    let lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
    for (let i = 0; i < b.count(); i++) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], b.pos[i * 3 + k]); hi[k] = Math.max(hi[k], b.pos[i * 3 + k]);
    }
    const center: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    let r = 0;
    for (let i = 0; i < b.count(); i++) r = Math.max(r, Math.hypot(b.pos[i * 3] - center[0], b.pos[i * 3 + 1] - center[1], b.pos[i * 3 + 2] - center[2]));
    all.append(b, (p) => p, (n) => n);
    // append() re-adds vertices at the end; indices were rebased to the global vertex count already, so make them local.
    for (let i = firstIndex; i < all.idx.length; i++) all.idx[i] -= baseVertex;
    infos.push({ indexCount: all.idx.length - firstIndex, firstIndex, baseVertex, radius: r * 1.001, center });
  }
  const n = all.count();
  const buf = new ArrayBuffer(n * VERTEX_STRIDE);
  const f = new Float32Array(buf);
  const s = new Int16Array(buf);
  for (let i = 0; i < n; i++) {
    f[i * 5] = all.pos[i * 3]; f[i * 5 + 1] = all.pos[i * 3 + 1]; f[i * 5 + 2] = all.pos[i * 3 + 2];
    const q = (x: number) => Math.round(clamp(x, -1, 1) * 32767);
    s[i * 10 + 6] = q(all.nrm[i * 3]); s[i * 10 + 7] = q(all.nrm[i * 3 + 1]);
    s[i * 10 + 8] = q(all.nrm[i * 3 + 2]);
    s[i * 10 + 9] = Math.round((all.part[i] * 1000));
  }
  return { vertices: buf, indices: new Uint32Array(all.idx), infos };
}
