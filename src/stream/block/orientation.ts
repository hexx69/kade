import { CHUNK_SIZE } from "../../shared/contract.ts";
import type { Point } from "./schema.ts";

// Keep set measurements street-aligned while putting the avenue near the late-sun azimuth.
export const SET_YAW = -.81;
const centre = CHUNK_SIZE / 2;
const c = Math.cos(SET_YAW);
const s = Math.sin(SET_YAW);
export const directionX = (x: number, z: number) => x * c + z * s;
export const directionZ = (x: number, z: number) => -x * s + z * c;
export const xAt = (x: number, z: number) => centre + directionX(x - centre, z - centre);
export const zAt = (x: number, z: number) => centre + directionZ(x - centre, z - centre);
export const setPoint = ([x, y, z]: Point): Point => [xAt(x, z), y, zAt(x, z)];
