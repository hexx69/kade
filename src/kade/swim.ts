// Water uses the same capsule and collision solver as land movement.
import data from "./data/movement.json" with { type: "json" };
import { STEP } from "./loop.ts";
import { v } from "./physics.ts";
import { traverse } from "./traverse.ts";
import type { Hero, World } from "./world.ts";

import { SEA, waveHeight } from "./swell.ts";
export { SEA };
const cfg = data.water, clearDeck = v();
export type WaterMode = "" | "wade" | "swim";
export const waterState = () => ({ mode: "" as WaterMode, depth: 0, breath: cfg.breath, target: 0, wet: 0, spent: false });
export const surfaceFeet = (h: Hero) => SEA - h.height * .88;
export const swimming = (h: Hero) => h.water.mode === "swim";

export function senseWater(w: World, h: Hero) {
  const s = h.water;
  const surface = SEA + waveHeight(h.pos.x, h.pos.z, w.steps * STEP);
  const wet = w.area.name === "terrace" && !h.move.kind && h.pos.y < surface - .055;
  const depth = wet ? w.physics.waterDepth(h.pos.x, surface, h.pos.z, cfg.floorDepth + 1) : 0;
  s.depth = wet ? depth + SEA - surface : 0;
  const old = s.mode;
  s.mode = !wet ? "" : depth > (old === "swim" ? .72 : .93) ? "swim" : "wade";
  if (old !== s.mode) {
    if (s.mode) h.turn.t = 1;
    if (s.mode === "swim") s.target = surfaceFeet(h);
    if (old === "swim") h.vel.y = Math.min(0, h.vel.y);
  }
  if (s.mode) s.wet = cfg.wetSeconds;
  else s.wet = Math.max(0, s.wet - STEP);
  const submerged = s.mode === "swim" && h.pos.y + h.height < surface - .09;
  if (!submerged && s.breath >= cfg.breath) s.spent = false;
  s.breath = submerged ? Math.max(0, s.breath - STEP) : Math.min(cfg.breath, s.breath + STEP * 16);
}

/** The companion heads for a strand of water they can walk out of after a swap. */
export function shoreIntent(h: Hero) {
  if (!h.water.mode) return;
  const i = h.intent, p = h.pos;
  const approach = p.z < -50 || p.x < 6.1 || p.x > 39.3;
  const x = p.x < 6.1 ? 7.5 : Math.min(38.7, p.x);
  const dx = approach ? x - p.x : 0;
  const dz = approach && Math.abs(dx) > 1.1 ? Math.min(0, -48 - p.z) : -34 - p.z;
  const distance = Math.hypot(dx, dz);
  if (distance > .09) { i.x = dx / distance; i.z = dz / distance; }
}

/** Press Space toward the bank to pull up, or in open water to ascend. */
export function swim(w: World, h: Hero, amount: number) {
  const s = h.water, i = h.intent, surface = surfaceFeet(h);
  const mine = h === w.heroes[w.active];
  const up = i.jump || (mine && w.commands.ascend);
  const dx = amount > .1 ? i.x / amount : Math.sin(h.yaw);
  const dz = amount > .1 ? i.z / amount : Math.cos(h.yaw);
  const waterline = SEA + waveHeight(h.pos.x, h.pos.z, w.steps * STEP);
  if (up && h.pos.y >= surface + waterline - SEA - .3 && traverse(w, h, dx, dz, waterline - .08)) {
    s.mode = "";
    return;
  }
  if (s.breath <= 0) s.spent = true;
  const pitch = i.run && mine ? w.camera.pitch : 0;
  const forward = mine ? Math.max(0, w.commands.moveY) : 0;
  if (up || s.spent || !mine) s.target = surface;
  else if (w.commands.dive) s.target -= cfg.vertical * STEP;
  else if (forward && pitch) {
    const climb = Math.sin(pitch) * forward * cfg.fast;
    // A reversal should change direction promptly, even when the target led the body.
    if ((s.target - h.pos.y) * climb < 0) s.target = h.pos.y;
    s.target += climb * STEP;
  }
  // Keep the target just above the bed so that steering into it cannot leave a backlog of depth.
  s.target = Math.min(surface, Math.max(SEA - s.depth + .05, s.target));
  const speed = i.run ? cfg.fast : cfg.speed;
  const shorten = forward * (1 - Math.cos(pitch));
  let x = i.x - shorten * Math.sin(w.camera.yaw), z = i.z - shorten * Math.cos(w.camera.yaw);
  if (up && w.physics.deckEdge(clearDeck, h.pos.x, h.pos.z, h.radius)) {
    x = clearDeck.x * .85; z = clearDeck.z * .85;
  }
  const oz = h.pos.z - cfg.currentCentreZ, range = Math.hypot(h.pos.x, oz);
  const current = Math.min(cfg.fast + 1, Math.max(0, (range - cfg.currentStart) * .32)) / Math.max(1, range);
  const drag = Math.min(1, STEP * 5);
  h.vel.x += (x * speed - h.pos.x * current - h.vel.x) * drag;
  h.vel.z += (z * speed - oz * current - h.vel.z) * drag;
  const afloat = Math.max(0, 1 - (surface - s.target) / .8);
  const seconds = (w.steps + 1) * STEP;
  const bob = (waveHeight(h.pos.x, h.pos.z, seconds) + Math.sin(seconds * 2.4) * .024) * afloat;
  const ahead = amount > .1 && s.target >= surface - .15
    ? SEA - w.physics.ray(h.pos.x + dx * .65, SEA, h.pos.z + dz * .65, 0, -1, 0, cfg.floorDepth + 1)
    : -Infinity;
  // Swim kicks clear the submerged risers. An above-water wall still needs a pull-up.
  const step = ahead < SEA - .12 && ahead < h.pos.y + .62 ? ahead + .075 : -Infinity;
  const lift = Math.max(-cfg.vertical, Math.min(cfg.vertical, (Math.max(s.target + bob, step) - h.pos.y) * 5));
  h.vel.y += (lift - h.vel.y) * Math.min(1, STEP * 12);
  h.grounded = false;
}
