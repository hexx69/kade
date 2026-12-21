// Shared palette and small helpers for the dressing code. Colours are chosen for a dark, wet night: mid-dark bases so the
// emissive and lit parts carry the picture.
import { Frame, FACE_NX, FACE_NZ, FACE_YAW, rgb } from "./builder.ts";
import type { Plot } from "./layout.ts";
import type { Rng } from "./rng.ts";

export const BRICKS = [rgb(118, 56, 44), rgb(92, 50, 44), rgb(132, 84, 62), rgb(70, 62, 62), rgb(104, 72, 60), rgb(84, 44, 40)];
export const PLASTERS = [rgb(120, 112, 98), rgb(96, 104, 104), rgb(128, 108, 84), rgb(82, 88, 98), rgb(110, 96, 100)];
export const PAINTS = [rgb(150, 40, 36), rgb(36, 90, 96), rgb(180, 140, 40), rgb(40, 60, 100), rgb(70, 100, 60), rgb(130, 60, 100)];
export const STEEL = rgb(70, 74, 82);
export const DARK = rgb(24, 26, 30);
export const RUST = rgb(110, 56, 34);
export const GREY = rgb(96, 98, 102);

/** Neon palette, bright and saturated; the renderer's bloom does the rest. */
export const NEON = [
  rgb(255, 40, 150), rgb(30, 230, 255), rgb(255, 160, 30), rgb(255, 50, 50), rgb(70, 255, 130), rgb(160, 90, 255),
];
export const NEON_RGB = [[1, 0.1, 0.55], [0.1, 0.8, 1], [1, 0.55, 0.1], [1, 0.12, 0.12], [0.2, 1, 0.45], [0.55, 0.3, 1]];

export const CAR_COLOURS = [
  rgb(150, 30, 30), rgb(30, 50, 90), rgb(180, 170, 140), rgb(40, 40, 44), rgb(90, 96, 100), rgb(20, 80, 70), rgb(190, 150, 30), rgb(120, 120, 124),
];

export const SHOP_NAMES = ["BAR", "PIZZA", "HOTEL", "NOODLE", "VIDEO", "24H", "LIQUOR", "CAFE", "PAWN", "TAXI", "BOOKS", "REPAIR", "CLUB", "TACOS", "MOTEL", "LAUNDRY"];
export const FUTURE_NAMES = ["LEASE", "MIND", "COPY", "SOUL", "NOODLE", "HOTEL", "BAR", "CLONE", "DEBT", "SLEEP", "VOID", "CASH"];

/** Frame on any face of a plot: origin at the middle of that face, u to the right seen from outside, v outward. */
export function faceFrame(p: Plot, face: number): { f: Frame; wd: number; dp: number } {
  const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
  const xs = p.x1 - p.x0, zs = p.z1 - p.z0;
  const alongN = face === 0 || face === 2 ? zs : xs;
  const alongR = face === 0 || face === 2 ? xs : zs;
  return { f: new Frame(cx + (FACE_NX[face] * alongN) / 2, cz + (FACE_NZ[face] * alongN) / 2, FACE_YAW[face]), wd: alongR, dp: alongN };
}

export function pickTint(rng: Rng, list: readonly number[]): number {
  return list[Math.floor(rng.next() * list.length)];
}

/** Scale an rgb byte triple. */
export function dim(c: number, k: number): number {
  const r = Math.min(255, Math.round((c & 255) * k)), g = Math.min(255, Math.round(((c >> 8) & 255) * k)), b = Math.min(255, Math.round(((c >> 16) & 255) * k));
  return rgb(r, g, b);
}
