import phases from "../data/step-contacts.json" with { type: "json" };
import { residentCycles, residentMotion } from "../life/people.ts";
import type { V } from "../physics.ts";
import type { Moves } from "../figure/moves.ts";
import { CLIPS, type Gait } from "../gait.ts";
import type { Hero, World } from "../world.ts";

export function contactMask(moves: Moves, gait: Gait) {
  let left = 0, right = 0;
  for (let i = 0; i < CLIPS.length; i++) {
    const clip = moves.clips[CLIPS[i]];
    const bits = clip.contact[Math.round(gait.time[i] / clip.seconds * (clip.frames - 1))] ?? 0;
    const weight = gait.weight[i];
    left += weight * (bits & 1);
    right += weight * (bits >> 1 & 1);
  }
  return Number(left > .5) | Number(right > .5) << 1;
}

type Contact = (hero: Hero, foot: 0 | 1, impact: number) => void;

export function footContacts(world: World, moves: Moves, contact: Contact) {
  const heroes = [...world.heroes, ...world.guards];
  const masks = new Uint8Array(heroes.length);
  const active = new Uint8Array(heroes.length);
  const grounded = new Uint8Array(heroes.length);
  return {
    reset() { active.fill(0); },
    tick() {
      for (let i = 0; i < heroes.length; i++) {
        const h = heroes[i];
        if (i >= world.heroes.length &&
            (world.fight.mode !== "active" || i - world.heroes.length >= world.fight.round || h.fight.hp <= 0)) {
          active[i] = 0;
          continue;
        }
        const mask = contactMask(moves, h.anim);
        const landing = active[i] && !grounded[i] && h.grounded && h.vel.y < -2 && !h.water.mode;
        if (landing) {
          contact(h, 0, -h.vel.y);
        } else if (active[i] && h.grounded && h.anim.state === "gait" && h.fight.move === "idle") {
          const planted = mask & ~masks[i];
          if (planted & 1) contact(h, 0, 0);
          if (planted & 2) contact(h, 1, 0);
        }
        masks[i] = mask;
        grounded[i] = Number(h.grounded);
        active[i] = 1;
      }
    },
  };
}

const bank = (surface: string, count = 6) => Array.from({ length: count }, (_, i) => `/kade-audio/step-${surface}-${i + 1}.m4a`);
export const footstepVariants = {
  stone: bank("stone"), sand: bank("sand"), earth: bank("earth"), wood: bank("wood"), water: bank("water"),
  cloth: bank("cloth", 3), tool: bank("tool", 3), mail: bank("mail", 3), leather: bank("leather", 3), claw: bank("claw", 3),
};
export const footstepURLs = Object.values(footstepVariants).flat();
export function footstepSurface(material?: string) {
  if (material === "beach" || material === "sand") return "sand";
  if (material === "meadow" || material === "earth") return "earth";
  if (material === "water" || material === "wood") return material;
  return "stone";
}


const maskAt = (clip: string, cycle: number) =>
  Number.parseInt(clip[Math.floor((cycle % 1) * clip.length)], 16);
const pawClips = [phases.dog.Walk, phases.dog.Trot, phases.dog.Gallop];

export function nearbyContacts(world: World, contact: (pos: V, surface: ReturnType<typeof footstepSurface> | "claw", level: number) => void) {
  const people = world.life.people;
  const masks = new Uint8Array(people.length);
  const active = new Uint8Array(people.length);
  const dog = world.dog;
  let paws = 0, dogMoving = false;

  function material(pos: V) {
    return footstepSurface(world.physics.groundMaterial(pos.x, pos.y, pos.z));
  }
  return {
    reset() { active.fill(0); dogMoving = false; },
    tick() {
      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        const motion = residentMotion(p, world.speech.person === p && !p.alarm && world.speech.hero >= 0);
        const cycle = residentCycles(p, motion);
        if (p.hidden || cycle < 0 || (motion !== "walk" && motion !== "run" && motion !== "carry")) {
          active[i] = 0;
          continue;
        }
        const mask = maskAt(phases[p.spec.body as "female" | "male"][motion], cycle);
        if (active[i] && (mask & ~masks[i])) contact(p.pos, material(p.pos), motion === "run" ? .28 : .19);
        masks[i] = mask;
        active[i] = 1;
      }
      if (dog.mood !== "follow" || dog.speed < .09) { dogMoving = false; return; }
      let mask = 0;
      for (let paw = 0; paw < 4; paw++) {
        let weight = 0;
        for (let i = 0; i < pawClips.length; i++) {
          if (maskAt(pawClips[i], dog.phase) & (1 << paw)) weight += dog.weight[i + 1];
        }
        if (weight > .5) mask |= 1 << paw;
      }
      if (dogMoving && (mask & ~paws)) {
        const ground = material(dog.pos);
        contact(dog.pos, ground === "stone" || ground === "wood" ? "claw" : ground, .17);
      }
      paws = mask;
      dogMoving = true;
    },
  };
}
