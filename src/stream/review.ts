import { ERA } from "../shared/contract.ts";
import { planBlock, roadZ } from "./gen/layout.ts";

export const REVIEW_CAR_X = 25.25;
export const REVIEW_LAMP_X = 24.8;

interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; era: number; subject?: boolean }

function lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number, era: number = ERA.PRESENT): Pose {
  const dx = tx - x, dz = tz - z;
  return { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(ty - y, Math.hypot(dx, dz)), era };
}

export function reviewPose(index: number, seed: number, spawn: readonly [number, number, number, number]): Pose {
  const home = planBlock(seed, 0, 0), diner = home.diner!, alley = home.alley!;
  const road = roadZ(seed, 0), nearKerb = road.c + road.hw;
  const front = (diner.x0 + diner.x1) / 2;
  switch (index) {
    case 1:
    case 6:
      return lookAt(spawn[0] - .45, 1.55, Math.max(2.2, spawn[2] - 2.55), front - 3.5, 2.35, diner.z0, index === 6 ? ERA.FUTURE : ERA.PRESENT);
    case 2:
      return lookAt(alley.x + .72, 1.47, alley.z0 + .5, alley.x - .35, 1.75, alley.z0 + 17);
    case 3:
      return { ...lookAt(REVIEW_LAMP_X + 2.2, 1.38, nearKerb + .30, REVIEW_LAMP_X + .95, 1.36, nearKerb - 1.05), subject: true };
    case 4:
      return lookAt(REVIEW_CAR_X - 3.9, 1.13, nearKerb - 4.0, REVIEW_CAR_X + .18, .65, nearKerb - 1.2);
    case 5:
      return lookAt(diner.x1 + 6.7, 1.57, nearKerb + .34, diner.x1 + 11.0, 7.3, diner.z0 + .3);
    default: throw new RangeError("Review shots are numbered 1–6.");
  }
}
