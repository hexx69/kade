// Which clips a hero is showing, how much of each, and where in each. Only numbers: the drawing plays them.
// It reads what the physics did and never changes it, so animation can not move the player.
import data from "./data/anim.json" with { type: "json" };
import { STEP } from "./loop.ts";
import type { V } from "./physics.ts";
import type { Traverse, Turn } from "./world.ts";

export const CLIPS = ["idle", "walk", "jog", "sprint", "jumpStart", "jumpLoop", "jumpLand", "vault", "climb", "turnLeft", "turnRight", "turnAround", "swimIdle", "swimForward"] as const;
export type Clip = (typeof CLIPS)[number];
export type State = "swimIdle" | "swimForward" | "idle" | "gait" | "turnLeft" | "turnRight" | "turnAround" | "jump" | "fall" | "land" | "vault" | "climb";
export type Mover = { pos: V; prev: V; vel: V; yaw: number; prevYaw: number; grounded: boolean; water?: { mode: string }; move: Traverse; turn: Turn };

const at = (name: Clip) => CLIPS.indexOf(name);
const IDLE = at("idle"), GAITS = [at("walk"), at("jog"), at("sprint")];
const SPEEDS = [data.clips.walk.speed, data.clips.jog.speed, data.clips.sprint.speed];
/** Metres covered in one cycle, two steps. */
const STRIDES = [data.clips.walk, data.clips.jog, data.clips.sprint].map((c) => c.speed * c.seconds);

/** `size` is the figure's scale: longer legs cover more ground in one cycle. */
export function createGait(size = 1) {
  const weight = new Float32Array(CLIPS.length);
  weight[IDLE] = 1;
  return {
    state: "idle" as State, since: 0, air: 0, phase: 0, clock: 0, strokeTime: 0, speed: 0, lean: 0, size, weight, time: new Float32Array(CLIPS.length), want: new Float32Array(CLIPS.length),
    /** The step before, so that drawing can blend between the two. */
    wasWeight: Float32Array.from(weight), wasTime: new Float32Array(CLIPS.length), wasLean: 0,
  };
}
export type Gait = ReturnType<typeof createGait>;

/** The climb clip is stored by how far the body has come up, not by the clock: up first, then over. */
export const climbAt = (t: number) => {
  if (t >= .55) return .8 + .2 * (t - .55) / .45;
  const k = t / .55;
  return .8 * k * k * (3 - 2 * k);
};

/** What the hero is doing now, from the body the physics moved. */
function choose(g: Gait, h: Mover): State {
  if (h.move.kind) return h.move.kind;
  if (h.water?.mode === "swim") { g.air = 0; return g.speed > .25 ? "swimForward" : "swimIdle"; }
  if (h.turn.t < 1) return Math.abs(h.turn.by) > 2.35 ? "turnAround" : h.turn.by > 0 ? "turnLeft" : "turnRight";
  if (!h.grounded) {
    g.air += STEP;
    if (h.vel.y > 0 || (g.state === "jump" && g.since < data.clips.jumpStart.seconds)) return "jump";
    // A step off a stair is not a fall.
    return g.air > data.fallAfter ? "fall" : g.state;
  }
  const landed = g.air > data.landAfter;
  g.air = 0;
  if ((landed || (g.state === "land" && g.since < data.landSeconds)) && g.speed < data.landMoving) return "land";
  return g.speed > data.stillUnder ? "gait" : "idle";
}

/** One simulation step. */
export function animate(g: Gait, h: Mover) {
  g.wasWeight.set(g.weight); g.wasTime.set(g.time); g.wasLean = g.lean;
  g.speed = Math.hypot(h.pos.x - h.prev.x, h.pos.z - h.prev.z) / STEP;
  const state = choose(g, h);
  if (state !== g.state) {
    // Setting off starts just after the left heel is down, with the right foot already leaving: from a
    // standing pose any earlier point drags the back foot along the floor.
    if (state === "gait" && (g.state === "idle" || g.state.startsWith("turn"))) g.phase = .075;
    g.state = state; g.since = 0;
  } else g.since += STEP;
  g.clock += STEP;

  if (state === "swimForward") g.strokeTime += STEP * (.78 + g.speed * .18);
  const want = g.want.fill(0), s = g.speed;
  if (state === "idle") want[IDLE] = 1;
  else if (state === "gait") {
    // Walk, jog and sprint share one phase, so their feet come down together while they blend.
    const i = s < SPEEDS[1] ? 0 : 1, k = Math.max(0, Math.min(1, (s - SPEEDS[i]) / (SPEEDS[i + 1] - SPEEDS[i])));
    const moving = Math.min(1, s / (SPEEDS[0] * .7));
    want[IDLE] = 1 - moving;
    want[GAITS[i]] += moving * (1 - k); want[GAITS[i + 1]] += moving * k;
    // The legs follow the ground covered, not a clock, or the feet would slide.
    g.phase = (g.phase + STEP * s / ((STRIDES[i] + (STRIDES[i + 1] - STRIDES[i]) * k) * g.size)) % 1;
  } else want[at(state === "jump" ? (g.since < data.clips.jumpStart.seconds ? "jumpStart" : "jumpLoop") : state === "fall" ? "jumpLoop" : state === "land" ? "jumpLand" : state)] = 1;

  const fade = state === "gait" ? data.gaitFadeSeconds : state === "vault" || state === "climb" ? data.moveFadeSeconds : data.fadeSeconds;
  const by = Math.min(1, STEP / fade);
  let sum = 0;
  for (let i = 0; i < CLIPS.length; i++) sum += g.weight[i] += (want[i] - g.weight[i]) * by;
  for (let i = 0; i < CLIPS.length; i++) {
    const clip = data.clips[CLIPS[i]];
    g.weight[i] /= sum;
    if (GAITS.includes(i)) { g.time[i] = g.phase * clip.seconds; continue; }
    // A clip that is fading out keeps the place it had.
    if (!want[i] && i !== IDLE) continue;
    if (i === IDLE) g.time[i] = g.clock % clip.seconds;
    // The climb and vault clips are stretched over the move the physics is making.
    else if (state === "climb") g.time[i] = climbAt(h.move.t) * clip.seconds;
    else if (state === "vault") g.time[i] = h.move.t * clip.seconds;
    else if (CLIPS[i] === state && state.startsWith("turn")) {
      const t = h.turn.t;
      g.time[i] = t * t * (3 - 2 * t) * clip.seconds;
    }
    else if (CLIPS[i] === "swimForward") g.time[i] = g.strokeTime % clip.seconds;
    else if (CLIPS[i] === "jumpLoop" || CLIPS[i] === "swimIdle") g.time[i] = g.clock % clip.seconds;
    else g.time[i] = Math.min(g.since, clip.seconds);
  }
  // Lean towards the inside of a turn, as much as speed and turn rate ask for.
  const turn = Math.atan2(Math.sin(h.yaw - h.prevYaw), Math.cos(h.yaw - h.prevYaw)) / STEP;
  const lean = state === "gait" ? Math.max(-data.lean, Math.min(data.lean, Math.atan(turn * s / 9.81))) : 0;
  g.lean += (lean - g.lean) * Math.min(1, STEP / data.leanSeconds);
}
