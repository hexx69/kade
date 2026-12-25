// Fixed simulation at 60 steps a second. Drawing blends the last two steps with the returned fraction.
import { consume, type Commands } from "./commands.ts";

export const STEP = 1 / 60;
export function createLoop(step: (c: Commands) => void) {
  let left = 0;
  return {
    advance(dt: number, c: Commands) {
      // A stalled tab must not replay seconds of game when it comes back.
      left += Math.min(Math.max(dt, 0), .1);
      while (left >= STEP - 1e-9) { left -= STEP; step(c); consume(c); }
      return Math.max(0, left / STEP);
    },
    reset() { left = 0; },
  };
}
