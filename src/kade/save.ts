import { validProgress } from "./story/mission.ts";
import { closeSpeech } from "./story/dialogue.ts";
// One automatic slot for both heroes. The version number decides how an old save is read.
import { SEA, senseWater } from "./swim.ts";
import { resetCrab } from "./crab/fight.ts";
import { clearRound } from "./fight/round.ts";
import { place, HEROES, type Name, type World } from "./world.ts";

export const VERSION = 1, SLOT = "afterkade.save.auto";
type Spot = { at: number[]; yaw: number; breath?: number };
export type Save = { version: number; area: string; active: Name; camera: { yaw: number; pitch: number }; heroes: Record<Name, Spot>; story?: number; fight?: { cleared: number; drawn: boolean; crabWon?: boolean; crabAt?: number[] } };
type Store = Pick<Storage, "getItem" | "setItem">;

export function snapshot(w: World): Save {
  const spot = (i: number): Spot => {
    const h = w.heroes[i], spawn = w.area.spawns[h.name];
    if (h.water.mode && !h.move.kind) return { at: [h.pos.x, h.pos.y, h.pos.z], yaw: h.yaw, breath: h.water.breath };
    if (w.fight.mode !== "quiet") return { at: [...spawn.at], yaw: spawn.yaw };
    return { at: [h.safe.x, h.safe.y, h.safe.z], yaw: h.yaw };
  };
  return { story: w.story.enabled ? w.story.flags : undefined, version: VERSION, area: w.area.name, active: HEROES[w.active], camera: { yaw: w.camera.yaw, pitch: w.camera.pitch }, heroes: { kade: spot(0), halvar: spot(1) }, fight: { cleared: w.fight.cleared, crabWon: w.crab.won, crabAt: w.crab.won ? [w.crab.pos.x, w.crab.pos.y, w.crab.pos.z] : undefined, drawn: w.fight.mode === "quiet" && w.heroes[1].fight.drawn } };
}
/** Returns null for anything that cannot be trusted, so a damaged save never strands a player. */
export function read(text: string | null): Save | null {
  try {
    const s = JSON.parse(text ?? "null") as Save | null;
    // Later versions add their upgrade steps here, oldest first.
    if (!s || s.version !== VERSION || !HEROES.includes(s.active)) return null;
    if (s.fight && (!Number.isInteger(s.fight.cleared) || s.fight.cleared < 0 || s.fight.cleared > 3 || typeof s.fight.drawn !== "boolean" || (s.fight.crabWon !== undefined && typeof s.fight.crabWon !== "boolean"))) return null;
    const at = s.fight?.crabAt;
    if (at !== undefined && (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite) ||
        Math.abs(at[0]) > 4.5 || Math.abs(at[1]) > 1.1 || at[2] < -19.3 || at[2] > -10.6)) return null;
    const good = HEROES.every((n) => s.heroes[n].at.length === 3 && [...s.heroes[n].at, s.heroes[n].yaw, s.heroes[n].breath ?? 0].every(Number.isFinite));
    return good && Number.isFinite(s.camera.yaw) && Number.isFinite(s.camera.pitch) ? s : null;
  } catch { return null; }
}
export function restore(w: World, s: Save) {
  if (s.area !== w.area.name) return false;
  clearRound(w);
  w.fight.cleared = s.fight?.cleared ?? 0;
  const crabWon = s.fight?.crabWon === true && (w.story.enabled || w.fight.cleared === 3);
  const m = w.story;
  m.flags = validProgress(s.story) ? s.story : 0;
  m.last = m.chatter = ""; m.waited = m.idle = m.after = m.card = m.visitors = 0;
  m.action.clip = "";
  for (const p of w.life.people) p.respect = 0;
  closeSpeech(w);
  resetCrab(w, crabWon, crabWon ? s.fight?.crabAt : undefined);
  w.heroes[1].fight.drawn = s.fight?.drawn ?? false;
  w.fight.markIndex = 0;
  for (const m of w.fight.marks) m.age = Infinity;
  HEROES.forEach((n, i) => { const { at, yaw } = s.heroes[n]; place(w.heroes[i], at[0], at[1], at[2], yaw); });
  w.active = HEROES.indexOf(s.active);
  w.camera.yaw = s.camera.yaw; w.camera.pitch = s.camera.pitch; w.camera.cut = true; w.camera.blend = 0;
  w.inside.clear();
  w.physics.world.step();
  for (const h of w.heroes) {
    // The shelf now slopes off the beach. Lift an old dive save that would start beneath that sand.
    if (w.area.name === "terrace" && h.pos.y < SEA - .055) {
      const depth = w.physics.ray(h.pos.x, SEA, h.pos.z, 0, -1, 0, 8);
      const floor = SEA - depth;
      if (depth > .055 && depth < 8 && h.pos.y < floor - .02) place(h, h.pos.x, floor + .05, h.pos.z);
    }
    senseWater(w, h);
    if (h.water.mode === "swim") {
      h.water.target = Math.min(h.water.target, h.pos.y);
      h.water.breath = Math.max(0, Math.min(h.water.breath, s.heroes[h.name].breath ?? Infinity));
    }
  }
  return true;
}
/** Storage can be refused (private windows), and the game must go on without it. */
export function store(w: World, to: Store | undefined = globalThis.localStorage) {
  try { to?.setItem(SLOT, JSON.stringify(snapshot(w))); return !!to; } catch { return false; }
}
export function load(from: Store | undefined = globalThis.localStorage) {
  try { return read(from?.getItem(SLOT) ?? null); } catch { return null; }
}
