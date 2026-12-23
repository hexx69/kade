// Predicts the time a pedestrian overlaps the car's lateral lane and longitudinal front bumper.
// All positions in world metres, velocities in m/s. Returns gap in metres or Infinity on non-conflict.

export function crossingGap(
  dx: number, dz: number,
  vx: number, vz: number,
  fx: number, fz: number,
  speed: number,
  halfWidth: number,
  nose: number
): number {
  // Relative velocity of pedestrian in car frame (car moves along its forward vector)
  const cvx = vx - fx * speed;
  const cvz = vz - fz * speed;

  // Lateral axis is perpendicular to forward in the xz plane
  const latX = -fz;
  const latZ = fx;
  const pLat = dx * latX + dz * latZ;
  const vLat = cvx * latX + cvz * latZ;

  // Longitudinal axis is the forward direction
  const pLon = dx * fx + dz * fz;
  const vLon = cvx * fx + cvz * fz;

  const gap = pLon - nose;
  if (gap <= 0 || vLon >= 0 || pLat * vLat >= 0) return Infinity;
  // Check the interval from front bumper arrival until the rear clears.
  // Existing path blockers still handle people already standing in the lane.
  const arrival = gap / -vLon;
  if (arrival > 2.5) return Infinity;
  const clear = Math.min(2.5, (pLon + nose) / -vLon);
  const enter = (Math.abs(pLat) - halfWidth) / Math.abs(vLat);
  const leave = (Math.abs(pLat) + halfWidth) / Math.abs(vLat);
  if (leave < arrival - .2 || enter > clear + .2) return Infinity;
  return Math.max(0, gap + Math.min(0, vLon + speed) * arrival);
}
