import type { P } from "./shape.ts";

type Boat = { at: P; yaw: number; length: number };
export const HULL_ROWS = 10;
export function hullSection(t: number, length: number, height: number) {
  const beam = length * .17 * Math.pow(Math.max(0, 1 - t * t), .55) + .03;
  return {
    wide: beam * Math.sin(height * Math.PI / 2 * .9 + .15),
    up: (.55 + t * t * .55) * height ** 1.6 - .12,
  };
}

export function hullPoint(boat: Boat, along: number, side: number, up: number): P {
  const [x, y, z] = boat.at, c = Math.cos(boat.yaw), s = Math.sin(boat.yaw);
  return [x + along * s + side * c, y + up, z + along * c - side * s];
}

/** A closed camera volume up to the gunwales, sampled from the same sections that draw the boat. */
export function hullVolume(boat: Boat, clearance = 0) {
  const points: number[] = [];
  for (let i = 0; i <= HULL_ROWS; i++) {
    const t = i / HULL_ROWS * 2 - 1, along = t * boat.length / 2;
    for (const h of [0, .5, 1]) {
      const { wide, up } = hullSection(t, boat.length, h);
      for (const side of [-1, 1]) {
        const edge = side * (wide + .06 + Math.min(.09, clearance));
        if (h === 0) points.push(...hullPoint(boat, along, edge, up - .04 - clearance));
        else {
          points.push(...hullPoint(boat, along, edge, up + (h === 1 ? .09 + clearance : 0)));
          if (clearance > 0) points.push(...hullPoint(boat, along, edge, up - clearance));
        }
      }
    }
  }
  return new Float32Array(points);
}
