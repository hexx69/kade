// Project both axes of each vehicle onto the driver's lane. A crossing bus
// occupies almost its entire length across the lane, even at walking speed.
type Vehicle = {
  pos: { x: number, z: number }, fwd: { x: number, z: number },
  length: number, width: number, v: number, off?: boolean
};
export function followingSpeed(car: Vehicle, cars: Vehicle[], x: number, z: number, fx: number, fz: number, speed: number, goal: number, buffer = 1.8) {
  for (const other of cars) {
    if (other === car || other.off) continue;
    const dx = other.pos.x - x, dz = other.pos.z - z;
    const along = dx * fx + dz * fz;
    if (along <= 0 || along > 14 + speed * 1.2 + speed * speed / 8) continue;
    const dot = fx * other.fwd.x + fz * other.fwd.z;
    const parallel = Math.abs(dot), across = Math.abs(fx * other.fwd.z - fz * other.fwd.x);
    const width = parallel * other.width + across * other.length;
    if (Math.abs(dx * fz - dz * fx) > (car.width + width) * .5 + .1) continue;
    const gap = along - (car.length + parallel * other.length + across * other.width) * .5 - buffer;
    const lead = Math.max(0, other.v * dot);
    // Leave reaction time and braking distance even when the lead car stops.
    const room = Math.max(0, gap + lead * lead / 8);
    goal = Math.min(goal, Math.max(0, Math.sqrt(16 + 8 * room) - 4));
    if (gap < 0) return 0;
  }
  return goal;
}
