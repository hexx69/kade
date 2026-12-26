import cfg from "../data/fight.json" with { type: "json" };
import { v, type V } from "../physics.ts";

export const LIGHTS = ["light1", "light2", "light3", "light4"] as const;
export type Attack = keyof typeof cfg.attacks;
export type Move = Attack | "guard" | "dodge" | "draw" | "stagger" | "broken" | "takedown" | "fall" | "idle";
export type Press = "light" | "heavy" | "dodge" | "draw" | "takedown" | "jump";
export type Blade = { base: V; tip: V };
export const blade = (): Blade => ({ base: v(), tip: v() });
export const attackOf = (move: Move) => Object.hasOwn(cfg.attacks, move) ? cfg.attacks[move as Attack] : undefined;
export const duration = (a: NonNullable<ReturnType<typeof attackOf>>) => a.startup + a.active + a.recovery;
export const phase = (a: NonNullable<ReturnType<typeof attackOf>>, t: number) => t < a.startup ? "startup" : t < a.startup + a.active ? "active" : "recovery";
export function fighter(kind: 0 | 1 | 2) {
  return {
    kind, hp: cfg.health[kind], balance: cfg.balance[kind], charge: 0, unhurt: 0,
    move: "idle" as Move, time: 0, previous: 0, drawn: kind === 2, chain: 0, link: 0,
    guardHeld: false, dodged: false, dodgeClip: "roll", dx: 0, dz: 0,
    buffer: null as Press | null, buffered: 0, stopped: false, stoppedAt: -1, struck: 0,
    lunge: { target: -1, left: 0, vx: 0, vz: 0 },
    contact: v(), recoil: v(), zone: .55, blade: blade(), oldBlade: blade(),
  };
}
export type Fighter = ReturnType<typeof fighter>;
export const SOUNDS = [
  "bell", "draw", "warn", "swing", "body", "heavy", "guard", "parry", "stone", "dodge", "fall",
  "bark", "crabStep", "crabClaw", "crabTile", "crabBubble", "pickup", "repair", "notebook",
] as const;
export type Sound = typeof SOUNDS[number];
export const begin = (s: Fighter, move: Move) => {
  s.move = move; s.time = s.previous = 0; s.struck = 0; s.stopped = false; s.stoppedAt = -1; s.dodged = false;
  s.lunge.target = -1; s.lunge.left = s.lunge.vx = s.lunge.vz = 0;
};
export function createFight() {
  return {
    mode: "quiet" as "quiet" | "active" | "lost", cleared: 0, round: 0,
    freeze: 0, slow: 0, lock: -1, turn: -1, gap: 0, switchSafe: 0, reset: 0, nextBark: 0,
    heldGuard: -1, finisher: -1, flickAt: 0, shake: 0, drawReminder: 0,
    sampler: null as null | ((index: number, out: Blade) => void),
    cue: Array.from({ length: 24 }, () => ({ sound: "bell" as Sound, x: 0, z: 0 })),
    serial: 0, step: 0,
    marks: Array.from({ length: 200 }, () => ({ at: v(), age: Infinity, angle: 0, size: 0 })),
    strokes: Array.from({ length: 96 }, () => ({ a: blade(), b: blade(), age: Infinity })),
    sparks: Array.from({ length: 12 }, () => ({ at: v(), age: Infinity })),
    markIndex: 0, strokeIndex: 0, sparkIndex: 0,
  };
}
export type Fight = ReturnType<typeof createFight>;
export function cue(f: Fight, sound: Sound, at: V) {
  const e = f.cue[f.serial++ % f.cue.length]; e.sound = sound; e.x = at.x; e.z = at.z;
}
