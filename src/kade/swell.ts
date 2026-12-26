// Shared world-space wave phases for the ink surface, floating boats and swimming.
export const SEA = -1.2;
export const SWELL = [
  { lift: .137, x: .14, z: .32, speed: .83 },
  { lift: .058, x: -.21, z: .16, speed: .57 },
] as const;

export function waveHeight(x: number, z: number, seconds: number) {
  let y = 0;
  for (let i = 0; i < SWELL.length; i++) {
    const w = SWELL[i];
    y += Math.sin(x * w.x + z * w.z - seconds * w.speed) * w.lift;
  }
  return y;
}

/** A floating object's rotation follows the surface gradient at its centre. */
export function floatOn(
  point: { x: number; y: number; z: number },
  rotation: { x: number; y: number; z: number; w: number },
  x: number, y: number, z: number, seconds: number,
) {
  let height = 0, dx = 0, dz = 0;
  for (let i = 0; i < SWELL.length; i++) {
    const w = SWELL[i], phase = x * w.x + z * w.z - seconds * w.speed;
    height += Math.sin(phase) * w.lift;
    const slope = Math.cos(phase) * w.lift;
    dx += slope * w.x; dz += slope * w.z;
  }
  point.x = x; point.y = y + height; point.z = z;
  const tilt = Math.hypot(dx, dz);
  const half = Math.atan(tilt) / 2, scale = tilt > 0 ? Math.sin(half) / tilt : .5;
  rotation.x = -dz * scale; rotation.y = 0; rotation.z = dx * scale; rotation.w = Math.cos(half);
}

/** Room for both the heave and the rotation of a hull of this length. */
export function floatClearance(length: number) {
  let lift = 0, slope = 0;
  for (const w of SWELL) {
    lift += w.lift;
    slope += w.lift * Math.hypot(w.x, w.z);
  }
  const radius = Math.hypot(length / 2, length * .17, 1.2);
  return lift + 2 * radius * Math.sin(Math.atan(slope) / 2);
}
