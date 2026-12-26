import { createMission } from "./story/mission.ts";
import { dialogue } from "./story/dialogue.ts";
import { waterState } from "./swim.ts";
import { createLife } from "./life/people.ts";
// Everything the game knows, with no drawing objects in it, so it can run in a test and be saved.
import movement from "./data/movement.json" with { type: "json" };
import cameraData from "./data/camera.json" with { type: "json" };
import { solids, type Area } from "./area.ts";
import { createCinema, type Subject } from "./cinema.ts";
import { commands } from "./commands.ts";
import { createCrab } from "./crab/state.ts";
import { createDog } from "./dog.ts";
import fightData from "./data/fight.json" with { type: "json" };
import { createFight, fighter } from "./fight/state.ts";
import { createGait } from "./gait.ts";
import { makePhysics, copy, v, type Physics } from "./physics.ts";

export const HEROES = ["kade", "halvar"] as const;
export type Name = (typeof HEROES)[number];
export type Action = "idle" | "walk" | "run" | "air" | "vault" | "climb";
/** A vault or climb under way. `kind` is "" when there is none; the object is reused. */
export type Traverse = { kind: "" | "vault" | "climb"; t: number; seconds: number; x: number; y: number; z: number; dx: number; dz: number; hang: number; crest: number; land: number; landY: number };
/** A turn on the spot under way: `t` runs to 1, `by` is in radians, positive to the left. */
export type Turn = { t: number; seconds: number; from: number; by: number };
export type Intent = { x: number; z: number; run: boolean; walk: boolean; jump: boolean };

function hero(name: Name, physics: Physics, area: Area, guard?: number) {
  const size = movement.heroes[name], spawn = guard === undefined ? area.spawns[name] : { at: fightData.guards[guard], yaw: 0 }, at = v(spawn.at[0], spawn.at[1], spawn.at[2]);
  return {
    name, fight: fighter(guard !== undefined ? 2 : name === "kade" ? 0 : 1), height: size.height, radius: size.radius, walker: physics.walker(size.height, size.radius, at),
    pos: at, prev: v(at.x, at.y, at.z), safe: v(at.x, at.y, at.z), vel: v(), pace: 0, yaw: spawn.yaw, prevYaw: spawn.yaw, grounded: true,
    water: waterState(),
    action: "idle" as Action, intent: { x: 0, z: 0, run: false, walk: false, jump: false } as Intent,
    turn: { t: 1, seconds: 0, from: 0, by: 0 } as Turn, anim: createGait(size.height / movement.heroes.kade.height),
    move: { kind: "", t: 0, seconds: 0, x: 0, y: 0, z: 0, dx: 0, dz: 0, hang: 0, crest: 0, land: 0, landY: 0 } as Traverse,
  };
}
export type Hero = ReturnType<typeof hero>;

export async function createWorld(area: Area, story = false) {
  const list = solids(area);
  if (area.name === "terrace") {
    const [x, y, z] = fightData.bell;
    list.push({ shape: "box", x: x + .4, y: y + .705, z, hx: .065, hy: .705, hz: .065, turn: 0, material: "wood", seen: false, solid: true });
  }
  const physics = await makePhysics(list, area.name === "terrace"), heroes = HEROES.map((n) => hero(n, physics, area));
  const guards = fightData.guards.map((_, i) => hero("halvar", physics, area, i));
  for (const g of guards) g.walker.shape.setEnabled(false);
  // Queries see colliders only after a step.
  physics.world.step();
  const yaw = area.spawns.kade.yaw, p = heroes[0].pos, pitch = area.spawns.kade.pitch ?? cameraData.pitch;
  const hound = area.spawns.dog ?? { at: [p.x + 1, p.y, p.z], yaw }, dog = createDog(hound.at, hound.yaw);
  Object.assign(dog.hero, p);
  return {
    area, solids: list, physics, heroes, active: 0, commands: commands(), place: "", notice: "", noticeTime: 0, steps: 0, switches: 0,
    inside: new Set<string>(),
    dog, guards, speech: dialogue(), story: createMission(story && area.name === "terrace", physics), life: createLife(area.name, list), crab: createCrab(), fight: createFight(),
    cinema: createCinema(),
    /** What the cinema films; refreshed every step from the hero being played. */
    subject: { pos: heroes[0].pos, yaw, speed: 0, height: heroes[0].height, grounded: true, collider: heroes[0].walker.shape } as Subject,
    camera: {
      yaw, pitch, orbitPitch: pitch, pivot: v(p.x, p.y + cameraData.pivot, p.z), shoulder: cameraData.shoulder, arm: cameraData.distance, lift: 0, tilt: 0,
      prev: { yaw, pitch, orbitPitch: pitch, pivot: v(p.x, p.y + cameraData.pivot, p.z), shoulder: cameraData.shoulder, arm: cameraData.distance, lift: 0, tilt: 0 },
      from: v(), blend: 0, cut: true,
      swimView: { on: false, from: v(), at: v(), beforeTrack: 0, track: 0 },
      // With his back to a wall: seconds since the player last turned the view, and the yaw it swings round to.
      still: 0, swing: NaN,
    },
  };
}
export type World = Awaited<ReturnType<typeof createWorld>>;
export const active = (w: World) => w.heroes[w.active];
export function subject(w: World) {
  const h = active(w), s = w.subject;
  s.pos = h.pos; s.yaw = h.yaw; s.speed = h.anim.speed; s.height = h.height; s.grounded = h.grounded || !!h.move.kind; s.collider = h.walker.shape;
  return s;
}

/** Teleport, for spawning, loading and falling out of the world. */
export function place(h: Hero, x: number, y: number, z: number, yaw = h.yaw) {
  h.pos.x = x; h.pos.y = y; h.pos.z = z; copy(h.prev, h.pos); copy(h.safe, h.pos);
  h.yaw = h.prevYaw = yaw; h.vel.x = h.vel.y = h.vel.z = 0; h.move.kind = ""; h.turn.t = 1; h.grounded = true;
  Object.assign(h.water, waterState());
  const centre = { x, y: y + h.height / 2, z };
  h.walker.body.setTranslation(centre, true); h.walker.body.setNextKinematicTranslation(centre);
}
export function say(w: World, text: string, seconds = 2) { w.notice = text; w.noticeTime = seconds; }
