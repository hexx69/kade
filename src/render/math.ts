// Small column-major matrix helpers writing into caller-owned arrays, so nothing allocates per frame.
// Conventions follow AGENTS.md: right-handed, +Y up, yaw 0 looks down -Z and positive yaw turns left, reversed-Z depth.

export type Mat = Float32Array;

export function mul(out: Mat, a: Mat, b: Mat, ao = 0, bo = 0, oo = 0): void {
  for (let c = 0; c < 4; c++) {
    const b0 = b[bo + c * 4], b1 = b[bo + c * 4 + 1], b2 = b[bo + c * 4 + 2], b3 = b[bo + c * 4 + 3];
    for (let r = 0; r < 4; r++) {
      out[oo + c * 4 + r] = a[ao + r] * b0 + a[ao + 4 + r] * b1 + a[ao + 8 + r] * b2 + a[ao + 12 + r] * b3;
    }
  }
}

/** General 4x4 inverse. `out` must not alias `m`. */
export function invert(out: Mat, m: Mat, mo = 0): void {
  const a00 = m[mo], a01 = m[mo + 1], a02 = m[mo + 2], a03 = m[mo + 3];
  const a10 = m[mo + 4], a11 = m[mo + 5], a12 = m[mo + 6], a13 = m[mo + 7];
  const a20 = m[mo + 8], a21 = m[mo + 9], a22 = m[mo + 10], a23 = m[mo + 11];
  const a30 = m[mo + 12], a31 = m[mo + 13], a32 = m[mo + 14], a33 = m[mo + 15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  det = det ? 1 / det : 0;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
}

/** Reversed-Z, infinite far plane. Jitter is in NDC units. */
export function perspective(out: Mat, fovY: number, aspect: number, near: number, jx: number, jy: number): void {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[8] = -jx;
  out[9] = -jy;
  out[11] = -1;
  out[14] = near;
}

/** forward = (-sin(yaw) cos(pitch), sin(pitch), -cos(yaw) cos(pitch)) */
export function forwardOf(out: Float32Array, yaw: number, pitch: number): void {
  const cp = Math.cos(pitch);
  out[0] = -Math.sin(yaw) * cp;
  out[1] = Math.sin(pitch);
  out[2] = -Math.cos(yaw) * cp;
}

const fwdTmp = new Float32Array(3);
export function viewFromYawPitch(out: Mat, px: number, py: number, pz: number, yaw: number, pitch: number): void {
  forwardOf(fwdTmp, yaw, pitch);
  const fx = fwdTmp[0], fy = fwdTmp[1], fz = fwdTmp[2];
  // right = normalize(cross(forward, up)), up' = cross(right, forward)
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  out[0] = rx; out[4] = 0; out[8] = rz; out[12] = -(rx * px + rz * pz);
  out[1] = ux; out[5] = uy; out[9] = uz; out[13] = -(ux * px + uy * py + uz * pz);
  out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] = fx * px + fy * py + fz * pz;
  out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
}

/** Orthographic, reversed depth: nearest = 1. d is the distance along the view direction. */
export function orthoReversed(out: Mat, half: number, near: number, far: number): void {
  out.fill(0);
  out[0] = 1 / half;
  out[5] = 1 / half;
  out[10] = 1 / (far - near);
  out[14] = far / (far - near);
  out[15] = 1;
  // z_view = -d  =>  depth = (far + z_view) / (far - near)  (near term folded: near is 0 here)
}

/** Normalised frustum planes (inside is positive) from a clip matrix with 0..1 depth. Six vec4 starting at `oo`. */
export function planesFromVP(out: Float32Array, oo: number, m: Mat, mo = 0): void {
  const row = (r: number, c: number) => m[mo + c * 4 + r];
  const set = (k: number, a: number, b: number, c: number, d: number) => {
    const l = Math.hypot(a, b, c) || 1;
    out[oo + k * 4] = a / l; out[oo + k * 4 + 1] = b / l; out[oo + k * 4 + 2] = c / l; out[oo + k * 4 + 3] = d / l;
  };
  set(0, row(3, 0) + row(0, 0), row(3, 1) + row(0, 1), row(3, 2) + row(0, 2), row(3, 3) + row(0, 3));
  set(1, row(3, 0) - row(0, 0), row(3, 1) - row(0, 1), row(3, 2) - row(0, 2), row(3, 3) - row(0, 3));
  set(2, row(3, 0) + row(1, 0), row(3, 1) + row(1, 1), row(3, 2) + row(1, 2), row(3, 3) + row(1, 3));
  set(3, row(3, 0) - row(1, 0), row(3, 1) - row(1, 1), row(3, 2) - row(1, 2), row(3, 3) - row(1, 3));
  set(4, row(2, 0), row(2, 1), row(2, 2), row(2, 3)); // depth >= 0 (far side for reversed-Z)
  set(5, row(3, 0) - row(2, 0), row(3, 1) - row(2, 1), row(3, 2) - row(2, 2), row(3, 3) - row(2, 3)); // depth <= 1 (near plane)
}

export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
