import { has, mark } from "../story/mission.ts";
import cfg from "../data/fight.json" with { type: "json" };
import { interruptCrab, resetCrab, ringCrab } from "../crab/fight.ts";
import { STEP } from "../loop.ts";
import { copy, set, type V } from "../physics.ts";
import { active, place, say, type Hero, type World } from "../world.ts";
import { begin, cue, fighter } from "./state.ts";

export const distance = (a: V, b: V) => Math.hypot(a.x - b.x, a.z - b.z);
export const bearing = (a: V, b: V) => Math.atan2(b.x - a.x, b.z - a.z);
export const bellNear = (p: V) => Math.abs(p.y - cfg.bell[1]) < .9 && Math.hypot(p.x - cfg.bell[0], p.z - cfg.bell[2]) < 2.2;
export const living = (w: World, i: number) => i >= 0 && i < w.fight.round && w.guards[i].fight.hp > 0;
export function clearRound(w: World) {
  const f = w.fight;
  f.mode = "quiet"; f.round = f.freeze = f.slow = f.shake = f.switchSafe = f.reset = 0;
  f.turn = f.lock = f.finisher = f.heldGuard = -1;
  for (const g of w.guards) g.walker.shape.setEnabled(false);
  for (const h of w.heroes) {
    const drawn = h.fight.drawn;
    Object.assign(h.fight, fighter(h.fight.kind)); h.fight.drawn = drawn;
  }
  for (const stroke of f.strokes) stroke.age = Infinity;
  for (const spark of f.sparks) spark.age = Infinity;
}

export function startRound(w: World, opening = false) {
  const f = w.fight;
  if (w.area.name !== "terrace" || f.mode !== "quiet" || (!opening && f.cleared >= 3) || !bellNear(active(w).pos) || !active(w).grounded) return;
  const charge = w.heroes.map((hero) => hero.fight.charge);
  clearRound(w);
  for (let i = 0; i < w.heroes.length; i++) w.heroes[i].fight.charge = charge[i];
  f.mode = "active"; f.round = opening ? 1 : f.cleared + 1; f.gap = .8; f.lock = 0;
  const h = active(w), other = w.heroes[1 - w.active];
  if (distance(h.pos, other.pos) > 4 || Math.abs(h.pos.y - other.pos.y) > .8) {
    place(other, -1.55, 0, -10.65, Math.PI);
  }
  h.turn.t = 1;
  if (h.fight.kind === 1 && !h.fight.drawn) { begin(h.fight, "draw"); cue(f, "draw", h.pos); }
  for (let i = 0; i < f.round; i++) {
    const g = w.guards[i], [x, y, z] = cfg.guards[i];
    Object.assign(g.fight, fighter(2));
    place(g, x, y, z, bearing(g.pos, h.pos)); g.yaw = g.prevYaw = bearing(g.pos, h.pos);
    g.walker.shape.setEnabled(true);
  }
  set(w.dog.pos, -.85, .2, -7.75);
  copy(w.dog.prev, w.dog.pos); copy(w.dog.hero, h.pos);
  w.dog.trail.length = 0; w.dog.yaw = Math.PI; w.dog.speed = 0;
  f.nextBark = f.step + 60; cue(f, "bell", h.pos);
  say(w, `Round ${f.round} · ${f.round === 1 ? "one guard" : f.round + " guards"}`, 2);
}

export function ringStoryBell(w: World) {
  if (!has(w, mark.guards)) {
    startRound(w, true);
    if (w.fight.mode === "active") w.story.flags |= mark.rung;
    return;
  }
  // The opening's crab uses the same entrance as the optional three-round challenge.
  const cleared = w.fight.cleared;
  w.fight.cleared = 3;
  ringCrab(w);
  w.fight.cleared = cleared;
}

export function returnToStairs(w: World) {
  clearRound(w);
  resetCrab(w);
  for (const h of w.heroes) {
    const s = w.area.spawns[h.name];
    place(h, s.at[0], s.at[1], s.at[2], s.yaw);
    h.fight.drawn = false;
  }
  w.camera.yaw = active(w).yaw; w.camera.cut = true; w.camera.blend = 0;
  say(w, "Ring the bell to try the round again", 3);
}

export function nearest(w: World, from: V, next = -1) {
  if (next >= 0) {
    for (let j = 1; j <= w.fight.round; j++) {
      const i = (next + j) % w.fight.round;
      if (living(w, i)) return i;
    }
  }
  let chosen = -1, best = Infinity;
  for (let i = 0; i < w.fight.round; i++) {
    const d = distance(w.guards[i].pos, from);
    if (living(w, i) && d < best) { chosen = i; best = d; }
  }
  return chosen;
}

export function fightEvents(w: World) {
  const f = w.fight;
  f.step++;
  f.freeze = Math.max(0, f.freeze - STEP); f.shake = Math.max(0, f.shake - STEP);
  for (const m of f.marks) m.age += STEP;
  for (const m of f.strokes) m.age += STEP;
  for (const m of f.sparks) m.age += STEP;
  if (f.mode === "lost") {
    const before = f.reset;
    f.reset += STEP;
    if (before < 1.42 && f.reset >= 1.42) {
      const reset = f.reset;
      returnToStairs(w);
      f.mode = "lost"; f.reset = reset;
    }
    if (f.reset >= cfg.reset) { f.mode = "quiet"; f.reset = 0; }
    return;
  }
  if (f.mode !== "active" || !f.round) return;
  const h = active(w);
  if (f.step >= f.nextBark) { cue(f, "bark", w.dog.pos); f.nextBark = f.step + 290; }
  if (h.fight.hp <= 0) {
    f.mode = "lost"; f.reset = 0; f.turn = f.finisher = -1;
    for (const guard of w.guards) if (guard.fight.hp > 0) begin(guard.fight, "idle");
  } else if (nearest(w, h.pos) < 0 && w.guards[f.round - 1].fight.time > .9 &&
      w.guards.every((g, i) => i >= f.round || (g.fight.move === "fall" && g.fight.time >= .9))) {
    for (let i = 0; i < f.round; i++) w.guards[i].walker.shape.setEnabled(false);
    const opening = w.story.enabled && has(w, mark.rung) && !has(w, mark.guards);
    if (opening) w.story.flags |= mark.guards;
    f.cleared = Math.max(f.cleared, f.round); f.mode = "quiet"; f.lock = f.turn = f.finisher = -1;
    say(w, opening ? "The roof moved · ring again" : f.cleared === 3 ? "Something under the tiles · ring the bell" : "Round won · ring the bell again", 3);
  }
}

export function swapFight(w: World, from: Hero, to: Hero) {
  if (w.fight.mode !== "active") return;
  interruptCrab(w);
  w.fight.switchSafe = cfg.switch;
  w.fight.heldGuard = -1;
  // A finishing pair returns to the broken pose if control is handed over before contact.
  const victim = w.guards[w.fight.finisher];
  if (victim?.fight.hp > 0) begin(victim.fight, "broken");
  w.fight.finisher = -1;
  for (const h of [from, to]) {
    begin(h.fight, "idle"); h.fight.buffer = null; h.fight.guardHeld = false;
    h.vel.x = h.vel.z = 0; copy(h.prev, h.pos);
  }
}
