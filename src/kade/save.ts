// One automatic slot for both heroes. The version number decides how an old save is read.
import { place, HEROES, type Name, type World } from "./world.ts";

export const VERSION = 1, SLOT = "afterkade.save.auto";
type Spot = { at: number[]; yaw: number };
export type Save = { version: number; area: string; active: Name; camera: { yaw: number; pitch: number }; heroes: Record<Name, Spot> };
type Store = Pick<Storage, "getItem" | "setItem">;

export function snapshot(w: World): Save {
  const spot = (i: number): Spot => { const h = w.heroes[i]; return { at: [h.safe.x, h.safe.y, h.safe.z], yaw: h.yaw }; };
  return { version: VERSION, area: w.area.name, active: HEROES[w.active], camera: { yaw: w.camera.yaw, pitch: w.camera.pitch }, heroes: { kade: spot(0), halvar: spot(1) } };
}
/** Returns null for anything that cannot be trusted, so a damaged save never strands a player. */
export function read(text: string | null): Save | null {
  try {
    const s = JSON.parse(text ?? "null") as Save | null;
    // Later versions add their upgrade steps here, oldest first.
    if (!s || s.version !== VERSION || !HEROES.includes(s.active)) return null;
    const good = HEROES.every((n) => s.heroes[n].at.length === 3 && [...s.heroes[n].at, s.heroes[n].yaw].every(Number.isFinite));
    return good && Number.isFinite(s.camera.yaw) && Number.isFinite(s.camera.pitch) ? s : null;
  } catch { return null; }
}
export function restore(w: World, s: Save) {
  if (s.area !== w.area.name) return false;
  HEROES.forEach((n, i) => { const { at, yaw } = s.heroes[n]; place(w.heroes[i], at[0], at[1], at[2], yaw); });
  w.active = HEROES.indexOf(s.active);
  w.camera.yaw = s.camera.yaw; w.camera.pitch = s.camera.pitch; w.camera.cut = true; w.camera.blend = 0;
  w.inside.clear();
  w.physics.world.step();
  return true;
}
/** Storage can be refused (private windows), and the game must go on without it. */
export function store(w: World, to: Store | undefined = globalThis.localStorage) {
  try { to?.setItem(SLOT, JSON.stringify(snapshot(w))); return !!to; } catch { return false; }
}
export function load(from: Store | undefined = globalThis.localStorage) {
  try { return read(from?.getItem(SLOT) ?? null); } catch { return null; }
}
