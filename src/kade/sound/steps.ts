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
