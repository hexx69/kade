import { speechStep } from "./story/dialogue.ts";
import { missionStep, missionUse } from "./story/mission.ts";
import { SEA, senseWater, shoreIntent } from "./swim.ts";
import { stepAnimals } from "./life/animals.ts";
import { stepBirds } from "./life/birds.ts";
import { crabOn } from "./crab/state.ts";
import { stepPeople } from "./life/people.ts";
// One simulation step, in the order book/BUILD.md gives. Later work fills its own slot and leaves the order alone.
import cinemaData from "./data/cinema.json" with { type: "json" };
import movementData from "./data/movement.json" with { type: "json" };
import { glide, look, pose } from "./camera.ts";
import { crabStep, stayOutsideCrab } from "./crab/fight.ts";
import { danger, direct, start, steer, stop } from "./cinema.ts";
import type { Commands } from "./commands.ts";
import { stepDog } from "./dog.ts";
import { combatFacing, combatMotion, fightDecide, spaceFighters } from "./fight/control.ts";
import { fightHits } from "./fight/hits.ts";
import { fightEvents, swapFight } from "./fight/round.ts";
import { animate } from "./gait.ts";
import { collide, walk } from "./movement.ts";
import { copy, set, v } from "./physics.ts";
import { STEP } from "./loop.ts";
import { active, say, subject, type Hero, type World } from "./world.ts";

type System = (w: World) => void;

const held = (c: Commands) => c.moveX !== 0 || c.moveY !== 0;
/** Ends the cinema, if it runs. `blend` false cuts straight to the play camera (pause, load, teleport). */
export function endCinema(w: World, blend = true) {
  const c = w.cinema;
  if (!c.on) { if (!blend) c.back = 0; return; }
  w.camera.yaw = stop(c, subject(w), held(w.commands), blend);
  // The play camera has been unseen: measure its arm afresh instead of easing from where it was.
  w.camera.cut = true;
}

const input: System = (w) => {
  for (const h of w.heroes) { copy(h.prev, h.pos); h.prevYaw = h.yaw; }
  for (let i = 0; i < w.fight.round; i++) { const g = w.guards[i]; copy(g.prev, g.pos); g.prevYaw = g.yaw; }
  for (const h of w.heroes) senseWater(w, h);
  if (!active(w).water.mode && w.commands.cinema && w.fight.mode !== "active") {
    if (w.cinema.on) endCinema(w);
    else start(w.cinema, subject(w), w.camera.yaw, held(w.commands));
  }
  if (w.commands.use && !w.commands.switch && missionUse(w)) {
    w.commands.use = false;
    w.commands.jump = false;
  }
  if (!w.commands.switch) return;
  const from = active(w), to = w.heroes[1 - w.active];
  if (from.move.kind || w.fight.mode === "lost" || w.fight.switchSafe > 0) return;
  if (!w.story.enabled && !from.water.mode && !to.water.mode && Math.hypot(to.pos.x - from.pos.x, to.pos.y - from.pos.y, to.pos.z - from.pos.z) > movementData.switchRange) return say(w, "Too far apart to switch");
  endCinema(w);
  swapFight(w, from, to);
  from.vel.x = from.vel.z = 0;
  w.active = 1 - w.active; w.switches++;
  glide(w, to);
};
/** Who wants what. The hero being played follows the commands; the other stands until he gets a life of his own. */
const decide: System = (w) => {
  const c = w.commands, yaw = steer(w.cinema, held(c), w.camera.yaw), s = Math.sin(yaw), k = Math.cos(yaw);
  for (let n = 0; n < w.heroes.length; n++) {
    const i = w.heroes[n].intent, mine = n === w.active;
    i.x = mine ? s * c.moveY - k * c.moveX : 0;
    i.z = mine ? k * c.moveY + s * c.moveX : 0;
    // A stick tilted a little walks; speed is one of the recorded three, never something in between.
    const tilt = Math.hypot(c.moveX, c.moveY);
    i.walk = mine && (c.walk || (tilt > 0 && tilt < movementData.walkTilt));
    i.run = mine && c.run; i.jump = mine && c.jump;
    if (!mine) shoreIntent(w.heroes[n]);
  }
  fightDecide(w);
  const a = w.story.action, h = active(w);
  if (a.clip && a.hero === w.active && a.clip !== "swimForward") {
    h.intent.x = h.intent.z = 0; h.intent.jump = false;
    h.vel.x = h.vel.z = 0;
  }
  if (active(w).water.mode) {
    if (w.cinema.on) endCinema(w, false);
    active(w).intent.jump = c.jump;
  }
  if (w.fight.mode === "active" && w.cinema.on) endCinema(w, false);
};
const movement: System = (w) => {
  for (const h of w.heroes) { if (h.water.mode || !combatMotion(w, h)) walk(w, h); if (!h.water.mode) combatFacing(w, h); }
  if (w.fight.mode === "active") for (let i = 0; i < w.fight.round; i++) {
    const h = w.guards[i]; if (h.fight.hp > 0 && !combatMotion(w, h)) walk(w, h);
  }
  spaceFighters(w);
  for (const h of w.heroes) if (!h.move.kind) stayOutsideCrab(w, h);
};
const physics: System = (w) => {
  if (w.fight.freeze > 0) return;
  for (const h of w.heroes) {
    collide(w, h);
    // Resolve the shoreline transition before attacks and reactions see the new position.
    if (!h.move.kind && h.pos.y < SEA - .055 && h.water.mode === "") senseWater(w, h);
  }
  if (w.fight.mode === "active") for (let i = 0; i < w.fight.round; i++) if (w.guards[i].fight.hp > 0) collide(w, w.guards[i]);
  w.physics.tide((w.steps + 1) * STEP);
  w.physics.world.step();
};
function openingStep(w: World, h: Hero) {
  if (!(h.anim.state === "idle" || h.anim.state.startsWith("turn")) || !h.grounded ||
      Math.hypot(h.pos.x - h.prev.x, h.pos.z - h.prev.z) <= STEP * .15) return .085;
  // Shorten the first support on level ground. Keep the full step into a change of grade
  // so the first swing has enough time to clear the approaching tread.
  const dx = Math.sin(h.yaw), dz = Math.cos(h.yaw);
  for (const distance of [.65, 1.35, 2.55]) {
    const ahead = w.physics.ray(h.pos.x + dx * distance, h.pos.y + .55, h.pos.z + dz * distance, 0, -1, 0, 1.35);
    if (Math.abs(ahead - .55) > .09) return .085;
  }
  return .225;
}
const reactions: System = (w) => {
  if (w.fight.freeze <= 0) {
    for (const h of w.heroes) animate(h.anim, h, openingStep(w, h));
    for (let i = 0; i < w.fight.round; i++) animate(w.guards[i].anim, w.guards[i]);
  }
  stepDog(w);
};
const events: System = (w) => {
  fightEvents(w);
  crabStep(w);
  const danger = w.fight.mode === "active" || crabOn(w.crab);
  speechStep(w, danger);
  missionStep(w);
  stepPeople(w, danger);
  stepBirds(w, danger);
  stepAnimals(w, danger);
  const p = active(w).pos;
  for (const t of w.area.triggers) {
    const inside = Math.abs(p.x - t.at[0]) <= t.size[0] / 2 && Math.abs(p.z - t.at[2]) <= t.size[2] / 2 && p.y >= t.at[1] - .1 && p.y <= t.at[1] + t.size[1];
    if (!inside) w.inside.delete(t.name);
    else if (!w.inside.has(t.name)) { w.inside.add(t.name); if (t.event === "place") w.place = t.name; }
  }
  if (w.noticeTime > 0 && (w.noticeTime -= STEP) <= 0) w.notice = "";
};
const playEye = v(), playAt = v(), between = v();
const camera: System = (w) => {
  look(w, movementData.switchSeconds);
  const c = w.cinema;
  if (c.on) {
    const s = subject(w);
    if (danger(w.physics, s)) endCinema(w);
    else return direct(c, w.physics, s, w.area.vista ?? 0);
    look(w, movementData.switchSeconds);
  }
  if (c.back <= 0) return;
  c.back = Math.max(0, c.back - STEP / cinemaData.returnSeconds);
  // Gliding back must not take the eye through a wall: cut there instead.
  pose(playEye, playAt, w.camera);
  const k = c.back;
  set(between, playEye.x + (c.fromEye.x - playEye.x) * k, playEye.y + (c.fromEye.y - playEye.y) * k, playEye.z + (c.fromEye.z - playEye.z) * k);
  if (!w.physics.free(between, cinemaData.radius)) c.back = 0;
};
const later: System = () => {};

export const systems: readonly (readonly [string, System])[] = [
  ["input", input], ["ai", decide], ["movement", movement], ["physics", physics],
  ["hits", fightHits], ["reactions", reactions], ["events", events], ["camera", camera], ["sound", later],
];
export function step(w: World, c: Commands) {
  w.commands = c;
  for (let i = 0; i < systems.length; i++) systems[i][1](w);
  w.steps++;
}
