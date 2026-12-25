import fightData from "../data/fight.json" with { type: "json" };
import data from "../data/story/regulator.json" with { type: "json" };
import { bellNear, ringStoryBell } from "../fight/round.ts";
import { cue } from "../fight/state.ts";
import { STEP } from "../loop.ts";
import { v, type Physics, type V } from "../physics.ts";
import { SEA } from "../swim.ts";
import { active, type World } from "../world.ts";
import { closeSpeech, names, nearby, nextLine, speak, voice, type Mood, type Person } from "./dialogue.ts";

export const mark = {
  old: 1, seller: 2, spool: 4, gear: 8, lever: 16, fisher: 32, beach: 64,
  ring: 128, repaired: 256, rung: 512, guards: 1024, regulator: 2048,
};
export const validProgress = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= 0 && Number(n) < 4096;
export const parts = { spool: mark.spool, gear: mark.gear, lever: mark.lever, ring: mark.ring, regulator: mark.regulator };
export type Part = keyof typeof parts;
export type Task = keyof typeof data.tasks;
const at = ([x, y, z]: number[]) => v(x, y, z);
export const props = {
  gear: at(data.props.gear), lever: at(data.props.lever), table: at(data.props.table), shore: at(data.props.shore),
};
const bell = at(fightData.bell), candidate = v();
function ringSite(physics: Physics) {
  let best = Infinity, site: V | null = null;
  for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
    const x = 12 + (col - 3) * .9, z = -58 + (row - 3) * .9;
    const depth = physics.ray(x, SEA, z, 0, -1, 0, 9);
    if (depth < 4.2 || depth >= 8) continue;
    candidate.x = x; candidate.y = SEA - depth + .6; candidate.z = z;
    const score = Math.abs(depth - 6.7) + Math.hypot(x - 12, z + 58) * .22;
    if (score >= best || !physics.free(candidate, .51)) continue;
    best = score; site = v(x, SEA - depth + .14, z);
  }
  return site;
}
export function createMission(enabled: boolean, physics: Physics) {
  return {
    enabled, flags: 0, ring: enabled ? ringSite(physics) : null, last: "" as Task | "",
    waited: 0, idle: 0, chatter: "" as Task | "", after: 0, card: 0, visitors: 0,
    action: { hero: -1, clip: "" as "" | "kneel" | "draw" | "swimForward", part: null as Part | null, elapsed: 0, duration: 0 },
  };
}
export const has = (w: World, part: number) => (w.story.flags & part) === part;
const all = mark.gear | mark.lever | mark.ring;
const gap = (a: V, b: V) => Math.hypot(a.x - b.x, a.z - b.z);
const within = (p: V, q: V, range: number) => Math.abs(p.y - q.y) < 1.15 && gap(p, q) < range;
function add(w: World, n: number) { w.story.flags |= n; }
export function task(w: World): Task {
  if (has(w, mark.regulator)) return "end";
  if (!has(w, mark.gear)) {
    if (!has(w, mark.old)) return "old";
    if (!has(w, mark.seller)) return "seller";
    return has(w, mark.spool) ? "trade" : "child";
  }
  if (!has(w, mark.lever)) return "lever";
  if (!has(w, mark.ring)) {
    if (!has(w, mark.fisher)) return "fisher";
    return has(w, mark.beach) ? "ring" : "beach";
  }
  if (!has(w, mark.repaired)) return "table";
  if (w.fight.mode === "active") return w.fight.round ? "guards" : "fight";
  if (!has(w, mark.guards)) return "bell";
  return w.crab.won ? "regulator" : "crab";
}
const heroes = ["Kade", "Halvar"];
function line(w: World, text: string) { speak(w, heroes[w.active], [text], null, true); }
function act(w: World, clip: World["story"]["action"]["clip"], duration: number, target: V, part: Part | null = null) {
  const h = active(w);
  Object.assign(w.story.action, { hero: w.active, clip, duration, part, elapsed: 0 });
  const yaw = Math.atan2(target.x - h.pos.x, target.z - h.pos.z);
  h.yaw = h.prevYaw = yaw; h.turn.t = 1;
  if (part) cue(w.fight, "pickup", target);
}
function talk(w: World, person: NonNullable<World["speech"]["person"]>) {
  const id = person.spec.id as Person, name = names[id].name;
  let mood: Mood = has(w, mark.regulator) ? "end" : has(w, mark.guards) ? "guards" : "first";
  if (mood === "first") {
    if (id === "old") { if (has(w, mark.old)) mood = "later"; add(w, mark.old); }
    if (id === "seller") {
      if (has(w, mark.gear)) mood = "later";
      else if (has(w, mark.spool)) {
        add(w, mark.seller | mark.gear);
        act(w, "draw", .68, person.pos, "gear");
        speak(w, name, ["That's my spool. Here. Mind the teeth."], person);
        return;
      }
      add(w, mark.seller);
    }
    if (id === "child") {
      if (has(w, mark.spool)) mood = "later";
      else { add(w, mark.spool); act(w, "draw", .68, person.pos, "spool"); }
    }
    if (id === "fisher") { if (has(w, mark.fisher)) mood = "later"; add(w, mark.fisher); }
    if (id === "carrier" && has(w, mark.gear)) mood = "later";
    if (id === "carpenter" && has(w, all)) mood = "later";
  }
  speak(w, name, voice(id, mood), person);
}
export function missionUse(w: World) {
  if (!w.story.enabled || w.fight.mode !== "quiet") return false;
  if (w.speech.person) { nextLine(w); return true; }
  const h = active(w), p = h.pos;
  if (!h.water.mode && h.grounded && bellNear(p) && !has(w, mark.regulator)) {
    if (!has(w, mark.repaired)) line(w, h.name === "kade" ? "The striker's gone. I'll need a table." : "The bell has lost its tongue.");
    else if (h.name !== "halvar") line(w, "Halvar knows the call. I only fixed the thing.");
    else { closeSpeech(w); ringStoryBell(w); }
    return true;
  }
  if (w.crab.won && has(w, mark.guards) && !has(w, mark.regulator) && within(p, w.crab.pos, 2.2)) {
    add(w, mark.regulator); act(w, "kneel", 1, w.crab.pos, "regulator"); closeSpeech(w); w.story.after = .9;
    return true;
  }
  if (!has(w, mark.lever) && within(p, props.lever, 1.7)) {
    add(w, mark.lever); act(w, "kneel", .86, props.lever, "lever"); line(w, "A pry bar. That explains the leaning hay.");
    return true;
  }
  const ring = w.story.ring;
  if (!has(w, mark.ring) && ring && h.water.mode === "swim" && p.y + h.height < SEA && within(p, ring, 1.5)) {
    if (h.name !== "kade") line(w, "Kade will know which ring.");
    else { add(w, mark.ring); act(w, "swimForward", .7, ring, "ring"); line(w, "Same nick. I put that there."); }
    return true;
  }
  if (within(p, props.table, 1.15) && !has(w, mark.repaired)) {
    if (!has(w, all)) line(w, "Gear, bar, ring. Still short.");
    else if (h.name !== "kade") line(w, "This needs the Maker's hands.");
    else {
      add(w, mark.repaired); act(w, "kneel", 1.7, props.table);
      line(w, "It fits. The hammer was technically involved.");
    }
    return true;
  }
  const person = nearby(w);
  if (!person) return false;
  talk(w, person);
  return true;
}

export function interaction(w: World) {
  if (!w.story.enabled || w.cinema.on || w.fight.mode !== "quiet" || w.speech.speaker) return "";
  const h = active(w), p = h.pos;
  if (h.grounded && bellNear(p) && !has(w, mark.regulator)) return has(w, mark.repaired) ? "Sound the bell" : "Inspect the bell";
  if (w.crab.won && has(w, mark.guards) && !has(w, mark.regulator) && within(p, w.crab.pos, 2.2)) return "Search the broken tiles";
  if (!has(w, mark.lever) && within(p, props.lever, 1.7)) return "Search the hay";
  const ring = w.story.ring;
  if (!has(w, mark.ring) && ring && h.water.mode === "swim" && p.y + h.height < SEA && within(p, ring, 1.5)) return "Take the brass ring";
  if (!has(w, mark.repaired) && within(p, props.table, 1.15)) return "Use Bram’s table";
  const person = nearby(w);
  return person ? names[person.spec.id as Person].name : "";
}

export function taskTarget(w: World, key: Task) {
  const id = key === "trade" ? "seller" : key;
  switch (id) {
    case "old": case "child": case "seller": case "fisher": return w.life.people.find(p => p.spec.id === id)?.pos;
    case "lever": case "table": return props[id];
    case "beach": return props.shore;
    case "ring": return w.story.ring;
    case "bell": case "crab": return bell;
    case "regulator": return w.crab.pos;
    default: return undefined;
  }
}
const witnesses: readonly Person[] = ["carrier", "seller", "fisher", "old", "child", "carpenter"];
export function missionStep(w: World) {
  const m = w.story;
  if (!m.enabled) return;
  const action = m.action;
  if (action.clip) {
    const before = action.elapsed;
    action.elapsed += STEP;
    if (action.clip === "kneel" && !action.part && before < .55 && action.elapsed >= .55)
      cue(w.fight, "repair", props.table);
    if (action.elapsed >= action.duration) action.clip = "";
  }
  const p = active(w).pos;
  if (!has(w, mark.beach) && p.x > 6 && p.x < 39 && p.z < -31 && p.z > -47 && p.y < .2) add(w, mark.beach);
  const key = task(w), moving = !!(w.commands.moveX || w.commands.moveY);
  if (key !== m.last) { m.last = key; m.waited = 0; }
  if (w.fight.mode !== "quiet") { m.action.clip = ""; return; }

  if (m.after > 0 && (m.after -= STEP) <= 0) {
    for (const id of witnesses) {
      const resident = w.life.people.find(n => n.spec.id === id);
      if (!resident || !within(p, resident.pos, 17)) continue;
      resident.respect = 7;
    }
    m.after = -1;
  }
  if (m.after === -1 && !w.speech.speaker) {
    const id = witnesses[m.visitors++];
    const resident = id && w.life.people.find(n => n.spec.id === id && n.respect > 0);
    if (resident) {
      speak(w, names[id].name, voice(id, "end"), resident, true);
      w.speech.left = 1.8;
      w.speech.person = null;
    }
    if (m.visitors >= witnesses.length) { m.after = 0; m.card = 5; }
    return;
  }
  if (m.card > 0) m.card = Math.max(0, m.card - STEP);
  if (key === "end" || w.speech.speaker || w.cinema.on) return;
  m.waited += STEP;
  if (m.waited >= 60) {
    m.waited = 0;
    const target = taskTarget(w, key);
    const kade = w.heroes[0];
    if (target && (!moving || w.active !== 0)) {
      kade.yaw = Math.atan2(target.x - kade.pos.x, target.z - kade.pos.z);
      kade.turn.t = 1;
    }
    speak(w, "Kade", [data.tasks[key].hint], null, true);
  } else if (moving && key in data.chatter && key !== m.chatter && m.waited > 2) {
    m.chatter = key;
    speak(w, "Kade", data.chatter[key as keyof typeof data.chatter], null, true, "Halvar");
  } else if (key === "old" && !m.idle && w.steps > 35) {
    m.idle = 1;
    speak(w, "Kade", ["The bench under the arches. I know that wheel. B for my notebook."], null, true);
  }
}
