// Cover the path to the look-ahead point so a doorway along the route is
// still considered when the player is moving fast enough to pass it.
export function streamPath(path: { x: number; z: number }, vx: number, vz: number) {
  const speed = Math.hypot(vx, vz);
  const seconds = speed > 0 ? Math.min(2.2, 65 / speed) : 0;
  path.x = vx * seconds;
  path.z = vz * seconds;
}

export function distanceToApproach(x: number, z: number, dx: number, dz: number) {
  const length2 = dx * dx + dz * dz;
  const t = length2 ? Math.max(0, Math.min(1, (x * dx + z * dz) / length2)) : 0;
  return Math.hypot(x - t * dx, z - t * dz);
}
