export function travelSpeed(dx: number, dz: number, dt: number, fallback: number): number {
  if (!(dt > 0) || !Number.isFinite(dt)) return 0;
  const speed = Math.hypot(dx, dz) / dt;
  // Route and companion catch-ups can reposition a walker in a single tick.
  return Number.isFinite(speed) && speed <= 6 ? speed : fallback;
}

/** Match clip playback to displacement after collision and injury have set the pace. */
export function gaitRate(speed: number, clipSpeed: number, min = .1, max = 2.5): number {
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  const nominal = Number.isFinite(clipSpeed) && clipSpeed > 0 ? clipSpeed : 1;
  return Math.max(min, Math.min(max, speed / nominal));
}
