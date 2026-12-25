import type { Solid } from "../area.ts";
import cfg from "../data/life.json" with { type: "json" };
import { STEP } from "../loop.ts";
import { copy, v, type V } from "../physics.ts";
import type { World } from "../world.ts";
import { ground } from "./ground.ts";

const bearing = (a: V, b: V) => Math.atan2(b.x - a.x, b.z - a.z);
const gap = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const turn = (from: number, to: number, max: number) => {
  const offset = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, offset));
};
const from = ([x, y, z]: number[]) => v(x, y, z);
function animal(spec: { at: number[]; yaw: number }, shift = 0) {
  const home = from(spec.at);
  return { home, pos: { ...home }, prev: { ...home }, yaw: spec.yaw, clock: shift, walk: 0, alert: 0, speed: 0 };
}
export function createAnimals(solids: Solid[]) {
  return {
    cat: { ...animal(cfg.cat), awake: 0, stretch: 0, hide: cfg.cat.at[0] },
    hens: cfg.hens.map((h, i) => ({ ...animal(h, i * 3.63), peck: .2, dye: h.dye,
      target: from(h.at), wait: i * .7, flee: false })),
    yard: ground(solids, 0, .10, .4), interest: 0, eye: v(),
  };
}
export type Animals = ReturnType<typeof createAnimals>;

export function stepAnimals(w: World, danger: boolean) {
  const animals = w.life.animals;
  if (!animals) return;
  const { cat, hens, yard, eye } = animals, dog = w.dog, hero = w.heroes[w.active].pos;
  const other = w.heroes[1 - w.active].pos;
  copy(cat.prev, cat.pos);
  cat.clock += STEP;
  const closeDog = gap(cat.pos, dog.pos) < 2.1;
  const disturbed = closeDog || danger || gap(cat.pos, hero) < 2.5 || gap(cat.pos, other) < 1.55;
  const oldAlert = cat.alert;
  cat.alert = disturbed ? 2.6 : Math.max(0, cat.alert - STEP);
  if (!oldAlert && cat.alert && cat.awake < .35) cat.stretch = .95;
  cat.stretch = Math.max(0, cat.stretch - STEP);
  cat.awake += ((cat.alert > 0 || cat.clock % 27 > 22 ? 1 : 0) - cat.awake) * .075;
  if (closeDog && !oldAlert) cat.hide = cfg.cat.ends[dog.pos.x > cat.pos.x ? 0 : 1];
  if (cat.alert === 0) cat.hide = cat.home.x;
  const dx = cat.hide - cat.pos.x;
  cat.speed = cat.stretch === 0 && Math.abs(dx) > .025 ? (cat.alert > 0 ? 1.35 : .47) : 0;
  if (cat.speed > 0) {
    cat.yaw = turn(cat.yaw, dx < 0 ? -Math.PI / 2 : Math.PI / 2, .12);
    const d = Math.sign(dx) * Math.min(Math.abs(dx), cat.speed * STEP);
    cat.pos.x += d; cat.walk += Math.abs(d);
  } else if (disturbed) cat.yaw = turn(cat.yaw, bearing(cat.pos, closeDog ? dog.pos : hero), .027);
  let nearest = 3.25, seen = false;
  const catGap = gap(cat.pos, dog.pos);
  if (catGap < nearest) { nearest = catGap; copy(eye, cat.pos); seen = true; }

  for (let i = 0; i < hens.length; i++) {
    const hen = hens[i];
    copy(hen.prev, hen.pos);
    hen.clock += STEP; hen.wait -= STEP;
    const fromDog = gap(hen.pos, dog.pos), fromHero = gap(hen.pos, hero);
    const threat = fromDog < fromHero ? dog.pos : hero;
    const close = Math.min(fromDog, fromHero) < 2.25;
    if (fromDog < nearest) { nearest = fromDog; copy(eye, hen.pos); seen = true; }
    if ((close || danger) && !hen.flee && hen.alert === 0) {
      hen.flee = true; hen.alert = 2.5 + i * .31;
      const away = close ? bearing(threat, hen.pos) : Math.PI * .85;
      for (let attempt = 0; attempt < 7; attempt++) {
        const yaw = away + (i - 1) * .36 + (attempt % 2 ? -1 : 1) * Math.ceil(attempt / 2) * .63;
        const x = hen.pos.x + Math.sin(yaw) * 1.6, z = hen.pos.z + Math.cos(yaw) * 1.6;
        if (yard.free(x, z) && yard.free((x + hen.pos.x) / 2, (z + hen.pos.z) / 2)) {
          hen.target.x = x; hen.target.z = z; break;
        }
      }
    } else if (!close && !danger) {
      hen.alert = Math.max(0, hen.alert - STEP);
      if (hen.wait <= 0 && gap(hen.target, hen.pos) < .06) {
        const x = hen.home.x + Math.sin(hen.clock * .77) * .84, z = hen.home.z + Math.cos(hen.clock * .51) * .62;
        if (yard.free(x, z)) { hen.target.x = x; hen.target.z = z; }
        hen.wait = 3 + i * .75;
      }
    }
    const d = gap(hen.target, hen.pos);
    hen.speed = d > .045 ? hen.flee ? 1.8 : .46 : 0;
    if (hen.speed > 0) {
      const move = Math.min(d, hen.speed * STEP), x = hen.pos.x + (hen.target.x - hen.pos.x) * move / d,
        z = hen.pos.z + (hen.target.z - hen.pos.z) * move / d;
      if (yard.free(x, z)) {
        hen.yaw = turn(hen.yaw, bearing(hen.pos, hen.target), .18);
        hen.pos.x = x; hen.pos.z = z; hen.walk += move;
      } else { copy(hen.target, hen.pos); hen.speed = 0; }
    } else hen.flee = false;
    const dip = hen.speed || hen.alert ? 0 : Math.pow(Math.max(0, Math.sin(hen.clock * 11.1)), 5);
    hen.peck += (dip - hen.peck) * .33;
  }

  // Wildlife briefly takes the hound's attention while it is near heel and free to look.
  for (const b of w.life.birds) {
    if (b.mode !== "takeoff" && b.mode !== "perch") continue;
    const d = gap(b.pos, dog.pos);
    if (d < nearest) { nearest = d; copy(eye, b.pos); seen = true; }
  }
  animals.interest = seen ? Math.min(1.2, animals.interest + STEP) : Math.max(0, animals.interest - STEP * 3);
  if (seen && !danger && animals.interest < 1.1 && dog.speed < .28 && dog.mood !== "leap" && dog.sit < .2)
    dog.yaw = turn(dog.yaw, bearing(dog.pos, eye), .085);
}
