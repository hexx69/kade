// The sighthound. It has no body in the physics world, so it can never stop a hero or the camera; it only asks
// the level questions. It keeps near whoever is played, takes their path round things, and when they stand it
// looks up at them, sits and sniffs about. Only numbers: render/dog.ts draws it.
import data from "./data/dog.json" with { type: "json" };
import { STEP } from "./loop.ts";
import { copy, v, type Physics, type V } from "./physics.ts";
import { active, type Hero, type World } from "./world.ts";

export const DOG_CLIPS = ["Stand", "Walk", "Trot", "Gallop", "Sit", "Sniff", "Look up"] as const;
const [STAND, WALK, TROT, GALLOP, SIT, SNIFF, LOOK] = [0, 1, 2, 3, 4, 5, 6];
/** Metres covered by one cycle of each gait, from the speed its paws were animated for. */
export const STRIDE = [data.walk, data.trot, data.gallop].map((g) => g.speed * g.seconds);
export type Mood = "follow" | "stand" | "look" | "sit" | "sniff" | "leap";

export function createDog(at: number[], yaw: number) {
  const pos = v(at[0], at[1], at[2]), weight = new Float32Array(DOG_CLIPS.length);
  weight[STAND] = 1;
  return {
    pos, prev: v(pos.x, pos.y, pos.z), yaw, prevYaw: yaw, speed: 0, pitch: 0, prevPitch: 0, mood: "stand" as Mood,
    /** Seconds in this mood, and seconds the hero has been standing. */
    since: 0, still: 0, clock: 0, phase: 0, sit: 0, side: 1,
    weight, wasWeight: Float32Array.from(weight), time: new Float32Array(DOG_CLIPS.length), wasTime: new Float32Array(DOG_CLIPS.length),
    /** Where the hero has been, oldest first: the way round things is the way they went. */
    trail: [] as V[], hero: v(), from: v(), to: v(), stuck: 0, best: Infinity,
  };
}
export type Dog = ReturnType<typeof createDog>;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The floor under a point, looked for from `from` downwards. */
function ground(P: Physics, x: number, z: number, from: number) {
  const d = P.ray(x, from, z, 0, -1, 0, 8);
  return d < 8 ? from - d : -Infinity;
}
/** Nothing at chest height between two points at the dog's level. */
function open(P: Physics, x: number, y: number, z: number, x1: number, z1: number) {
  const dx = x1 - x, dz = z1 - z, far = Math.hypot(dx, dz);
  return far < .001 || P.ray(x, y + data.chest, z, dx / far, 0, dz / far, far) >= far;
}
/** Can it simply trot from here to there: no wall, no drop, no ledge on the way? */
export function walkable(P: Physics, from: V, to: V) {
  const far = Math.hypot(to.x - from.x, to.z - from.z), steps = Math.max(1, Math.ceil(far / .4));
  let y = from.y, x = from.x, z = from.z;
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, nx = from.x + (to.x - from.x) * k, nz = from.z + (to.z - from.z) * k, g = ground(P, nx, nz, y + .7);
    if (Math.abs(g - y) > data.step * (far / steps) / .4 + .02 || !open(P, x, Math.max(y, g), z, nx, nz)) return false;
    x = nx; y = g; z = nz;
  }
  return Math.abs(y - to.y) < .4;
}

const spot = v(), aim = v();
/** A place beside the hero with floor under it and nothing between; tries its own side first. */
function beside(P: Physics, dog: Dog, h: Hero, out: V) {
  const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), moving = h.anim.speed > data.stillUnder;
  for (const [across, along] of moving ? data.heel : data.rest) {
    const x = h.pos.x - fz * across * dog.side + fx * along, z = h.pos.z + fx * across * dog.side + fz * along;
    const y = ground(P, x, z, h.pos.y + .7);
    if (Math.abs(y - h.pos.y) > .5 || !open(P, h.pos.x, h.pos.y, h.pos.z, x, z)) continue;
    out.x = x; out.y = y; out.z = z;
    return true;
  }
  copy(out, h.pos);
  return false;
}

/** Puts it down near the hero without ceremony: after a load, a teleport or a way it could not follow. */
export function warp(w: World, dog: Dog) {
  const h = active(w), back = w.camera.yaw;
  let x = h.pos.x, z = h.pos.z;
  // Behind and to a side, out of the middle of the picture.
  for (const turn of [2.2, -2.2, 1.5, -1.5, 3.14]) {
    const tx = h.pos.x + Math.sin(back + turn) * 1.5, tz = h.pos.z + Math.cos(back + turn) * 1.5;
    if (Math.abs(ground(w.physics, tx, tz, h.pos.y + .7) - h.pos.y) < .4 && open(w.physics, h.pos.x, h.pos.y, h.pos.z, tx, tz)) { x = tx; z = tz; break; }
  }
  dog.pos.x = x; dog.pos.z = z; dog.pos.y = ground(w.physics, x, z, h.pos.y + .7);
  if (!Number.isFinite(dog.pos.y)) dog.pos.y = h.pos.y;
  copy(dog.prev, dog.pos); copy(dog.hero, h.pos);
  dog.yaw = dog.prevYaw = h.yaw; dog.speed = 0; dog.pitch = dog.prevPitch = 0; dog.sit = 0; dog.mood = "stand"; dog.since = dog.still = dog.stuck = 0; dog.best = Infinity; dog.trail.length = 0;
}

function set(dog: Dog, mood: Mood) {
  if (dog.mood !== mood) { dog.mood = mood; dog.since = 0; }
}
/** What it does while the hero stands: looks up, sits, gets up to sniff, sits again. */
function idling(still: number): Mood {
  if (still < data.settle) return "stand";
  let t = (still - data.settle) % data.idle.reduce((sum, [, s]) => sum + (s as number), 0);
  for (const [mood, seconds] of data.idle as [Mood, number][]) {
    if (t < seconds) return mood;
    t -= seconds;
  }
  return "stand";
}

function leap(dog: Dog, to: V) {
  copy(dog.from, dog.pos); copy(dog.to, to); set(dog, "leap");
  dog.yaw = Math.atan2(to.x - dog.pos.x, to.z - dog.pos.z);
}

function move(w: World, dog: Dog, h: Hero) {
  const P = w.physics, far = Math.hypot(h.pos.x - dog.pos.x, h.pos.z - dog.pos.z), drop = dog.pos.y - h.pos.y;
  // The far side of the hero from where it stands now would mean crossing in front of them.
  const across = (dog.pos.x - h.pos.x) * -Math.cos(h.yaw) + (dog.pos.z - h.pos.z) * Math.sin(h.yaw);
  if (Math.abs(across) > .6) dog.side = across > 0 ? 1 : -1;
  const placed = beside(P, dog, h, spot);
  let target = spot, direct = placed && walkable(P, dog.pos, spot);
  if (!direct) {
    // The newest crumb it can reach in a straight line, and from there onwards.
    let found = -1;
    for (let i = dog.trail.length - 1; i >= 0; i--) if (walkable(P, dog.pos, dog.trail[i])) { found = i; break; }
    if (found >= 0 && Math.hypot(dog.trail[found].x - dog.pos.x, dog.trail[found].z - dog.pos.z) < .5 && found + 1 < dog.trail.length) {
      // There is no walking to the next one: a hop up or a jump down, if the hero's way allows it.
      const next = dog.trail[found + 1], rise = next.y - dog.pos.y;
      dog.trail.splice(0, found + 1);
      if (rise < data.leapUp && rise > -data.leapDown && Math.hypot(next.x - dog.pos.x, next.z - dog.pos.z) < data.leapFar) return leap(dog, next);
    } else if (found >= 0) target = dog.trail[found];
    else if (dog.trail.length) target = dog.trail[0];
  }
  copy(aim, target);
  const gap = Math.hypot(aim.x - dog.pos.x, aim.z - dog.pos.z), heroSpeed = h.anim.speed, standing = heroSpeed <= data.stillUnder;
  // Keeps pace, and hurries in proportion to how far behind it is. A small slack stops it shuffling.
  const arrived = direct && standing && (gap < data.slack || (dog.speed < .05 && gap < data.restSlack));
  let want = arrived ? 0 : Math.min(data.top, (direct ? heroSpeed : 0) + gap * data.eager);
  if (!standing && direct && gap < .25) want = heroSpeed;
  if (!direct && want < data.walk.speed) want = gap > .2 ? data.walk.speed : 0;

  // A hero about to walk into it is stepped round, whatever it was doing.
  let pushX = 0, pushZ = 0;
  for (const other of w.heroes) {
    const dx = dog.pos.x - other.pos.x, dz = dog.pos.z - other.pos.z, d = Math.hypot(dx, dz);
    if (Math.abs(other.pos.y - dog.pos.y) < 1 && d < data.personal && d > .001) { const k = (data.personal - d) / data.personal; pushX += dx / d * k; pushZ += dz / d * k; }
  }
  const pushed = Math.hypot(pushX, pushZ);
  if (pushed > .12) want = Math.max(want, data.walk.speed);
  if (dog.sit > .05 && want > 0) want = 0;

  dog.speed += Math.max(-data.brake * STEP, Math.min(data.accel * STEP, want - dog.speed));
  if (dog.speed < .02 && want === 0) dog.speed = 0;
  if (dog.speed > 0) {
    let heading = Math.atan2(aim.x - dog.pos.x + pushX * 3, aim.z - dog.pos.z + pushZ * 3);
    // Round small things: the first clear way to either side of the straight one.
    const reach = .35 + dog.speed * .12;
    for (const turn of data.turns) {
      const a = heading + turn, x = dog.pos.x + Math.sin(a) * reach, z = dog.pos.z + Math.cos(a) * reach, y = ground(P, x, z, dog.pos.y + .7);
      if (open(P, dog.pos.x, dog.pos.y, dog.pos.z, x, z) && y - dog.pos.y < .4 && dog.pos.y - y < .4) { heading = a; break; }
    }
    const off = wrap(heading - dog.yaw);
    dog.yaw += Math.sign(off) * Math.min(Math.abs(off), (dog.speed < 2 ? data.turnSlow : data.turnFast) * STEP);
    // Sharply wrong way round: slow right down and turn, so it never circles its target.
    const step = Math.min(dog.speed * STEP * Math.max(0, Math.cos(off)) ** 2, direct ? Math.max(gap, pushed * .1) : Infinity);
    const x = dog.pos.x + Math.sin(dog.yaw) * step, z = dog.pos.z + Math.cos(dog.yaw) * step, y = ground(P, x, z, dog.pos.y + .7);
    if (y - dog.pos.y < .36 && dog.pos.y - y < .5 && open(P, dog.pos.x, Math.max(y, dog.pos.y), dog.pos.z, x, z)) { dog.pos.x = x; dog.pos.y = y; dog.pos.z = z; }
  }

  // Lost: much too far, or getting nowhere while the hero is out of reach. Better reappear than be a fool.
  const lost = far > 3.5 || Math.abs(drop) > 1;
  if (far < dog.best - .3 || !lost) { dog.best = far; dog.stuck = 0; } else dog.stuck += STEP;
  if (far > data.lost || dog.stuck > data.giveUp) warp(w, dog);
}

export function stepDog(w: World) {
  const dog = w.dog, h = active(w);
  copy(dog.prev, dog.pos); dog.prevYaw = dog.yaw; dog.prevPitch = dog.pitch; dog.wasWeight.set(dog.weight); dog.wasTime.set(dog.time);
  if (w.fight.mode !== "quiet" || h.water.mode) {
    copy(dog.hero, h.pos);
    dog.speed = 0; dog.pitch = 0; dog.mood = "stand";
    dog.weight.fill(0); dog.weight[0] = 1;
    return;
  }
  dog.clock += STEP; dog.since += STEP;
  // A hero put somewhere else in one step: go with them.
  if (Math.hypot(h.pos.x - dog.hero.x, h.pos.y - dog.hero.y, h.pos.z - dog.hero.z) > 2.5) warp(w, dog);
  copy(dog.hero, h.pos);
  if (h.grounded && !h.move.kind) {
    const last = dog.trail[dog.trail.length - 1];
    if (!last || Math.hypot(h.pos.x - last.x, h.pos.y - last.y, h.pos.z - last.z) > .6) {
      dog.trail.push(v(h.pos.x, h.pos.y, h.pos.z));
      if (dog.trail.length > 48) dog.trail.shift();
    }
  }
  if (dog.mood === "leap") {
    const t = Math.min(1, dog.since / data.leapSeconds), high = .25 + Math.max(0, dog.to.y - dog.from.y) * .35;
    dog.pos.x = dog.from.x + (dog.to.x - dog.from.x) * t; dog.pos.z = dog.from.z + (dog.to.z - dog.from.z) * t;
    dog.pos.y = dog.from.y + (dog.to.y - dog.from.y) * t + Math.sin(t * Math.PI) * high;
    dog.speed = data.gallop.speed * .6;
    if (t >= 1) { set(dog, "follow"); dog.speed = data.walk.speed; }
  } else {
    const x = dog.pos.x, z = dog.pos.z, yaw = dog.yaw;
    move(w, dog, h);
    const covered = Math.hypot(dog.pos.x - x, dog.pos.z - z), resting = dog.speed < .06;
    dog.still = h.anim.speed <= data.stillUnder && resting ? dog.still + STEP : 0;
    // Once settled it turns its front to the hero, stepping round.
    if (resting && dog.still > .4 && dog.sit < .05) {
      const off = wrap(Math.atan2(h.pos.x - dog.pos.x, h.pos.z - dog.pos.z) - dog.yaw);
      if (Math.abs(off) > .5 || (dog.mood === "stand" && Math.abs(off) > .08)) dog.yaw += Math.sign(off) * Math.min(Math.abs(off), data.turnIdle * STEP);
    }
    // move() may have sent it into a hop.
    if ((dog.mood as Mood) !== "leap") set(dog, dog.still > 0 ? idling(dog.still) : "follow");
    // Turning on the spot moves the paws too.
    dog.phase += covered > .001 ? 0 : Math.abs(wrap(dog.yaw - yaw)) * .32 / STRIDE[0];
  }
  pose(dog, dog.mood === "leap" ? 0 : Math.hypot(dog.pos.x - dog.prev.x, dog.pos.z - dog.prev.z), wrap(dog.yaw - dog.prevYaw));
  // The back follows the slope of the stairs.
  const fx = Math.sin(dog.yaw) * .34, fz = Math.cos(dog.yaw) * .34;
  const front = ground(w.physics, dog.pos.x + fx, dog.pos.z + fz, dog.pos.y + .6), back = ground(w.physics, dog.pos.x - fx, dog.pos.z - fz, dog.pos.y + .6);
  const slope = dog.mood === "leap" ? Math.atan2(dog.pos.y - dog.prev.y, .12) * .4 : Math.abs(front - back) < .7 ? Math.atan2(front - back, .68) : 0;
  dog.pitch += (slope - dog.pitch) * Math.min(1, STEP * 8);
}

/** Which clips, how much of each and where in each. The legs follow the ground covered, never a clock. */
function pose(dog: Dog, covered: number, turned: number) {
  const s = covered / STEP, moving = dog.mood === "leap" || s > .08 || Math.abs(turned) > .004;
  // A gait is kept until the speed is clearly past its end.
  const was = dog.weight[GALLOP] > .5 ? GALLOP : dog.weight[TROT] > .5 ? TROT : WALK;
  let gait = was;
  if (s > data.gallopOver + .3) gait = GALLOP;
  else if (s < data.walkUnder - .25) gait = WALK;
  else if ((was === WALK && s > data.walkUnder) || (was === GALLOP && s < data.gallopOver - .3)) gait = TROT;
  if (dog.mood === "leap") gait = GALLOP;

  // Down into the sit and held there; up again through the rest of the clip before doing anything else.
  const sitting = dog.mood === "sit";
  if (sitting) dog.sit = Math.min(data.sitHold, dog.sit + STEP);
  else if (dog.sit > 0) { dog.sit = Math.min(data.sitSeconds, Math.max(dog.sit, data.sitSeconds - dog.sit) + STEP * 1.7); if (dog.sit >= data.sitSeconds) dog.sit = 0; }

  let want = STAND;
  if (dog.sit > 0) want = SIT;
  else if (moving) want = gait;
  else if (dog.mood === "sniff") want = SNIFF;
  else if (dog.mood === "look") want = LOOK;

  const by = Math.min(1, STEP / data.fade);
  let sum = 0;
  for (let i = 0; i < DOG_CLIPS.length; i++) sum += dog.weight[i] += ((i === want ? 1 : 0) - dog.weight[i]) * by;
  for (let i = 0; i < DOG_CLIPS.length; i++) dog.weight[i] /= sum;

  if (moving) dog.phase = (dog.phase + covered / STRIDE[gait - WALK]) % 1;
  for (const [clip, g] of [[WALK, data.walk], [TROT, data.trot], [GALLOP, data.gallop]] as const) dog.time[clip] = (dog.mood === "leap" ? Math.min(.99, dog.since / data.leapSeconds) * .7 + .3 : dog.phase) % 1 * g.seconds;
  dog.time[STAND] = dog.clock % data.standSeconds;
  dog.time[SIT] = dog.sit + (sitting && dog.sit >= data.sitHold ? Math.sin(dog.clock * 1.8) * .05 : 0);
  dog.time[SNIFF] = dog.clock % data.sniffSeconds;
  dog.time[LOOK] = dog.clock % data.lookSeconds;
}
