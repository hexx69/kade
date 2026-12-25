import cfg from "../data/crab.json" with { type: "json" };
import { v } from "../physics.ts";

export type CrabMove = "heap" | "entrance" | "stalk" | "snap" | "sweep" | "tiles" | "roof" | "jump" | "tipped" | "finish" | "dead";
export const FOOT_X = [1.40, 1.55, 1.53, 1.25];
export const FOOT_Z = [.72, .25, -.38, -.92];
export function createCrab() {
  return {
    move: "heap" as CrabMove, time: 0, previous: 0, hp: cfg.hp, damageTiles: 0, tileDelay: 0, won: false,
    pos: v(...cfg.spawn as [number, number, number]), prev: v(...cfg.spawn as [number, number, number]),
    yaw: 0, prevYaw: 0, rolled: false, choice: 0, side: 1, aim: v(), struck: false, cut: false,
    feet: Array.from({ length: 8 }, () => ({ at: v(), from: v(), to: v(), t: 1 })),
    markIndex: 0,
    marks: Array.from({ length: 14 }, () => ({ at: v(), age: Infinity, yaw: 0, crack: false })),
    debris: Array.from({ length: 11 }, () => ({ at: v(), vel: v(), state: 0, age: 0, fan: 0 })),
  };
}
export type Crab = ReturnType<typeof createCrab>;
export const crabOn = (c: Crab) => c.move !== "heap" && c.move !== "dead";

/** A brief reframing around the tell and impact. The normal chase camera takes over during recovery. */
export function crabFraming(c: Crab, gap: number) {
  const end = c.move === "snap" ? cfg.snap : c.move === "sweep" ? cfg.sweep :
    c.move === "tiles" ? cfg.tiles : c.move === "jump" ? .54 : 0;
  const close = Math.max(0, Math.min(1, (4.1 - gap) / 1.45));
  return end ? close * Math.max(0, Math.min(1, c.time / .19, (end + .22 - c.time) / .17)) : 0;
}
