// What matters on the screen right now, and how tense it is. The lens and the heroes' heads both follow it.
// It only reads the world, so it can never change a fight.
import cfg from "./data/fight.json" with { type: "json" };
import { attackOf } from "./fight/state.ts";
import { crabOn } from "./crab/state.ts";
import { v, type V } from "./physics.ts";
import { taskTarget } from "./story/mission.ts";
import { active, type World } from "./world.ts";

export type Kind = "walk" | "rest" | "talk" | "thing" | "fight" | "threat" | "reveal" | "lost" | "film";
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const far = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** How deep the sharp zone is behind its subject, how strong the blur is, and how fast the lens turns (per second). */
const LENS: Record<Kind, { behind: number; blur: number; speed: number }> = {
  walk: { behind: 3.2, blur: .08, speed: 4 }, rest: { behind: 60, blur: .12, speed: 1.6 }, talk: { behind: 1.14, blur: 1, speed: 5 },
  thing: { behind: 1.3, blur: .75, speed: 5 }, fight: { behind: 1.3, blur: .6, speed: 9 }, threat: { behind: 1.12, blur: .8, speed: 13 },
  reveal: { behind: 1.25, blur: 1, speed: 3.6 }, lost: { behind: 1.05, blur: 1, speed: 3 }, film: { behind: 1.5, blur: .9, speed: 6 },
};

export function createAttention() {
  let still = 0;
  const at = v(), out = { kind: "walk" as Kind, at, /** Something other than the hero himself. */ other: false, tension: 0 };
  const point = (p: V, up: number) => { at.x = p.x; at.y = p.y + up; at.z = p.z; out.other = true; };
  return (w: World, dt: number) => {
    const h = active(w), f = w.fight, c = w.crab, hurt = clamp(1 - h.fight.hp / (cfg.health[h.fight.kind] * .35));
    still = h.anim.speed < .1 && f.mode === "quiet" ? still + dt : 0;
    point(h.pos, h.height * .6); out.other = false; out.tension = 0;
    if (f.mode === "lost") { out.kind = "lost"; out.tension = 1; return out; }
    if (c.move === "entrance") { out.kind = "reveal"; point(c.pos, .9); out.tension = .75; return out; }
    if (f.mode === "active") {
      out.kind = "fight"; out.tension = .22;
      if (crabOn(c)) {
        point(c.pos, .8);
        const tell = c.move === "stalk" || c.move === "tipped" || c.move === "finish" ? 0 : clamp(c.time / .5);
        if (tell) out.kind = "threat";
        out.tension += .5 * tell;
      } else {
        const g = w.guards[f.turn >= 0 ? f.turn : f.lock], a = g && attackOf(g.fight.move);
        if (g && g.fight.hp > 0) point(g.pos, g.height * .7);
        // The room closes in while the blow is being drawn back, and opens the moment it has passed.
        if (a && g.fight.time < a.startup + a.active) { out.kind = "threat"; out.tension += .55 * clamp(g.fight.time / a.startup); }
      }
      // A heart beats faster the less is left of him.
      out.tension = clamp(out.tension + hurt * (.24 + .16 * Math.max(0, Math.sin(w.steps * (.1 + .06 * hurt)))));
      return out;
    }
    if (w.cinema.on) { out.kind = "film"; return out; }
    if (w.speech.person) { out.kind = "talk"; point(w.speech.person.pos, 1.45 * w.speech.person.spec.scale[1]); return out; }
    const thing = w.story.enabled && w.story.last && w.story.last !== "end" ? taskTarget(w, w.story.last) : undefined;
    if (thing && far(thing, h.pos) < 2.6) { out.kind = "thing"; point(thing, .3); return out; }
    out.kind = still > 2.5 ? "rest" : "walk";
    return out;
  };
}
export type Seen = ReturnType<ReturnType<typeof createAttention>>;

/** A lens with weight: it turns towards what matters instead of jumping there. Works in 1 / distance, as glass does. */
export function createLens() {
  const lens = { near: 3, far: 8, blur: 0, tension: 0 };
  let first = true, near = 0, end = 0, vNear = 0, vEnd = 0;
  const pull = (x: number, speed: number, to: number, rate: number, dt: number) => {
    const c = speed + rate * (x - to), e = Math.exp(-rate * dt);
    return [to + (x - to + c * dt) * e, (speed - rate * c * dt) * e];
  };
  return {
    lens,
    cut() { first = true; },
    update(eye: V, hero: V, seen: Seen, dt: number, lookingAt?: V) {
      const l = LENS[seen.kind];
      let own = far(eye, hero), aim = far(eye, seen.at);
      if (lookingAt) {
        // The depth buffer uses planes perpendicular to the lens, including for a speaker off to one side.
        const x = lookingAt.x - eye.x, y = lookingAt.y - eye.y, z = lookingAt.z - eye.z;
        const inverse = 1 / Math.max(.001, Math.hypot(x, y, z));
        own = ((hero.x - eye.x) * x + (hero.y - eye.y) * y + (hero.z - eye.z) * z) * inverse;
        const focus = seen.at;
        aim = ((focus.x - eye.x) * x + (focus.y - eye.y) * y + (focus.z - eye.z) * z) * inverse;
      }
      own = Math.max(.8, own); aim = Math.max(.8, aim);
      // In a fight both men stay sharp. In a talk or a reveal the eye goes to the other one.
      const both = seen.kind === "fight" || seen.kind === "threat" || seen.kind === "thing";
      const wantNear = 1 / ((both ? Math.min(own, aim) : aim) * .9), wantEnd = 1 / ((both ? Math.max(own, aim) : aim) * l.behind);
      if (first) { near = wantNear; end = wantEnd; vNear = vEnd = 0; lens.blur = l.blur; lens.tension = seen.tension; first = false; }
      [near, vNear] = pull(near, vNear, wantNear, l.speed, dt);
      [end, vEnd] = pull(end, vEnd, wantEnd, l.speed, dt);
      lens.near = 1 / Math.max(1e-4, near); lens.far = Math.max(lens.near, 1 / Math.max(1e-4, end));
      lens.blur += (l.blur - lens.blur) * (1 - Math.exp(-l.speed * dt));
      // Tension comes quickly and leaves slowly.
      lens.tension += (seen.tension - lens.tension) * (1 - Math.exp(-(seen.tension > lens.tension ? 11 : 2.6) * dt));
      return lens;
    },
  };
}
