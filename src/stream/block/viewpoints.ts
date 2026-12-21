import { ERA } from "../../shared/contract.ts";
import shots from "./shots.json" with { type: "json" };

export function blockReviewPose(index: number) {
  const shot = shots[index - 1];
  if (!Number.isInteger(index) || !shot) throw new RangeError("Review shots are numbered 1–6.");
  const [x, y, z] = shot.at, [tx, ty, tz] = shot.aim;
  return {
    x, y, z, yaw: Math.atan2(x - tx, z - tz),
    pitch: Math.atan2(ty - y, Math.hypot(x - tx, z - tz)), era: ERA.PRESENT,
    hour: shot.hour, rain: shot.rain, subject: shot.subject,
    fov: shot.fovDegrees === undefined ? undefined : shot.fovDegrees * Math.PI / 180,
  };
}
