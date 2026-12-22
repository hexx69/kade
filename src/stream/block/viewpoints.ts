import { ERA } from "../../shared/contract.ts";
import { SET_YAW, setPoint } from "./orientation.ts";
import type { Point } from "./schema.ts";
import shots from "./shots.json" with { type: "json" };

export function setCamera(at: Point, aim: Point, fovDegrees = 50) {
  const [x, y, z] = setPoint(at);
  const dx = at[0] - aim[0], dz = at[2] - aim[2];
  return {
    x, y, z, yaw: Math.atan2(dx, dz) + SET_YAW,
    pitch: Math.atan2(aim[1] - at[1], Math.hypot(dx, dz)),
    fov: fovDegrees * Math.PI / 180,
  };
}

export function blockReviewPose(index: number) {
  const shot = shots[index - 1];
  if (!Number.isInteger(index) || !shot) throw new RangeError("Review shots are numbered 1–6.");
  return {
    ...setCamera(shot.at as Point, shot.aim as Point, shot.fovDegrees), era: ERA.PRESENT,
    hour: shot.hour, rain: shot.rain, subject: shot.subject,
  };
}
