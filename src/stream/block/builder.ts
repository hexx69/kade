import { ChunkBuilder } from "../gen/builder.ts";
import { directionX, directionZ, SET_YAW, xAt, zAt } from "./orientation.ts";

const halfSin = Math.sin(SET_YAW / 2);
const halfCos = Math.cos(SET_YAW / 2);

export class BlockBuilder extends ChunkBuilder {
  override put(mesh: number, mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    tint?: number, emission?: number, yaw = 0, pitch?: number, roll?: number, shadow?: number): void {
    super.put(mesh, mat, xAt(x, z), y, zAt(x, z), sx, sy, sz, tint, emission, yaw + SET_YAW, pitch, roll, shadow);
  }
  override putQ(mesh: number, mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    qx: number, qy: number, qz: number, qw: number, tint?: number, emission?: number): void {
    // Cable segments supply a complete local rotation, so compose the site yaw before it is written.
    super.putQ(mesh, mat, x, y, z, sx, sy, sz,
      halfCos * qx + halfSin * qz, halfCos * qy + halfSin * qw,
      halfCos * qz - halfSin * qx, halfCos * qw - halfSin * qy, tint, emission);
  }
  override colBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0, era?: number): void {
    super.colBox(xAt(x, z), y, zAt(x, z), hx, hy, hz, yaw + SET_YAW, era);
  }
  override node(x: number, y: number, z: number): number {
    return super.node(xAt(x, z), y, zAt(x, z));
  }
  override light(x: number, y: number, z: number, range: number, r: number, g: number, b: number, intensity: number,
    flicker?: number, dx = 0, dy = 0, dz = 0, cone?: number): void {
    super.light(xAt(x, z), y, zAt(x, z), range, r, g, b, intensity, flicker, directionX(dx, dz), dy, directionZ(dx, dz), cone);
  }
}
