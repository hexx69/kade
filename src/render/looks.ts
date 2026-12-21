// Art direction as data: the material table, the two era looks and the quality presets.
import { MATERIAL, type Quality } from "../shared/contract.ts";
import { LOOK_VECS, MATERIAL_SLOTS } from "./consts.ts";

// ---- materials --------------------------------------------------------------------------------------------------------------
// a = roughness, metallic, wet response (0 dry-only .. 1 puddles), unused    b = base albedo (linear), unused
export const MATERIALS: Record<number, [number, number, number, number, number, number, number, number]> = {
  [MATERIAL.CONCRETE]: [0.85, 0, 0.7, 0, 0.30, 0.30, 0.29, 0],
  [MATERIAL.ASPHALT]: [0.88, 0, 1.0, 0, 0.05, 0.05, 0.055, 0],
  [MATERIAL.BRICK]: [0.82, 0, 0.5, 0, 0.40, 0.17, 0.12, 0],
  [MATERIAL.FACADE_OLD]: [0.8, 0, 0.5, 0, 0.42, 0.36, 0.30, 0],
  [MATERIAL.FACADE_FUTURE]: [0.3, 0.6, 0.3, 0, 0.30, 0.32, 0.36, 0],
  [MATERIAL.GLASS]: [0.04, 0, 0.2, 0, 0.02, 0.03, 0.04, 0],
  [MATERIAL.METAL]: [0.38, 1, 0.3, 0, 0.62, 0.63, 0.65, 0],
  [MATERIAL.PAINTED_METAL]: [0.45, 0, 0.4, 0, 0.22, 0.24, 0.27, 0],
  [MATERIAL.NEON]: [0.2, 0, 0, 0, 0, 0, 0, 0],
  [MATERIAL.SKIN]: [0.52, 0, 0.1, 0, 0.55, 0.36, 0.28, 0],
  [MATERIAL.CLOTH]: [0.92, 0, 0.3, 0, 0.18, 0.18, 0.2, 0],
  [MATERIAL.LEATHER]: [0.5, 0, 0.3, 0, 0.07, 0.045, 0.035, 0],
  [MATERIAL.RUBBER]: [0.88, 0, 0.2, 0, 0.02, 0.02, 0.02, 0],
  [MATERIAL.PAVEMENT]: [0.82, 0, 1.0, 0, 0.30, 0.295, 0.285, 0],
  [MATERIAL.SIGN]: [0.4, 0, 0.2, 0, 0.02, 0.02, 0.02, 0],
  [MATERIAL.HOLOGRAM]: [0.1, 0, 0, 0, 0, 0, 0, 0],
  [MATERIAL.FOLIAGE]: [0.7, 0, 0.3, 0, 0.06, 0.14, 0.05, 0],
  [MATERIAL.CAR_PAINT]: [0.3, 0, 0.3, 0, 0.5, 0.5, 0.5, 0],
};

export function fillMaterials(out: Float32Array): void {
  out.fill(0);
  for (let i = 0; i < MATERIAL.COUNT; i++) out.set(MATERIALS[i], i * 8);
  void MATERIAL_SLOTS;
}

// ---- eras ---------------------------------------------------------------------------------------------------------------------
// 8 vec4 per era. See common.wgsl lookv() users:
// 0 key dir (toward the light) + intensity; 1 key colour; 2 sky zenith + brightness; 3 sky horizon + glow;
// 4 fog colour + density; 5 ambient + wetness; 6 grade shadow tint + saturation; 7 bloom, rain, fog height falloff, exposure bias
function norm3(x: number, y: number, z: number): [number, number, number] { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }
const kp = norm3(-0.42, 0.72, 0.55);
const kf = norm3(0.5, 0.62, 0.6);

export const LOOK_PRESENT = [
  kp[0], kp[1], kp[2], 1.0, // key: moon behind cloud, weak
  0.46, 0.62, 0.9, 1,
  0.010, 0.017, 0.032, 1.0,
  0.40, 0.17, 0.06, 1.1,
  0.20, 0.125, 0.085, 0.011,
  0.020, 0.032, 0.050, 0.92,
  0.86, 1.0, 1.10, 1.06,
  1.0, 1.0, 0.07, 1.0,
];
export const LOOK_FUTURE = [
  kf[0], kf[1], kf[2], 1.25,
  0.85, 0.38, 1.0, 1,
  0.030, 0.008, 0.055, 1.1,
  0.62, 0.12, 0.52, 1.6,
  0.30, 0.10, 0.36, 0.026,
  0.040, 0.020, 0.075, 0.68,
  1.08, 0.88, 1.18, 1.22,
  1.35, 0.55, 0.035, 1.0,
];
export const LOOK_FLOATS = LOOK_VECS * 4;

// ---- quality ------------------------------------------------------------------------------------------------------------------
export interface QualityPreset {
  shadowRes: number; cascades: number; maxLights: number; ssrSteps: number; aoSteps: number;
  fog: [number, number, number]; fogFar: number; rain: number; splashes: number;
  minScale: number; maxScale: number; startScale: number; ssr: boolean; ao: boolean; bloomMips: number; hiz: boolean;
}
export const QUALITY: Record<Quality, QualityPreset> = {
  low: {
    shadowRes: 1024, cascades: 2, maxLights: 256, ssrSteps: 14, aoSteps: 3, fog: [40, 24, 16], fogFar: 90,
    rain: 4000, splashes: 600, minScale: 0.5, maxScale: 0.85, startScale: 0.65, ssr: true, ao: true, bloomMips: 5, hiz: true,
  },
  medium: {
    shadowRes: 1536, cascades: 3, maxLights: 512, ssrSteps: 26, aoSteps: 4, fog: [64, 36, 24], fogFar: 110, rain: 8000, splashes: 1500,
    minScale: 0.5, maxScale: 1.0, startScale: 0.85, ssr: true, ao: true, bloomMips: 6, hiz: true,
  },
  high: {
    shadowRes: 2048, cascades: 3, maxLights: 1024, ssrSteps: 40, aoSteps: 6, fog: [96, 54, 32], fogFar: 130, rain: 16000, splashes: 3000,
    minScale: 0.5, maxScale: 1.0, startScale: 1.0, ssr: true, ao: true, bloomMips: 6, hiz: true,
  },
};
