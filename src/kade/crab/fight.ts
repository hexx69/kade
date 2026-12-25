import cfg from "../data/crab.json" with { type: "json" };
import fight from "../data/fight.json" with { type: "json" };
import { copy, set, v, type V } from "../physics.ts";
import { STEP } from "../loop.ts";
import { active, place, say, type Hero, type World } from "../world.ts";
import { bellNear, bearing, distance } from "../fight/round.ts";
import { attackOf, begin, cue } from "../fight/state.ts";
import { clearLine } from "../fight/blade.ts";
import { crabOn, FOOT_X, FOOT_Z, type Crab, type CrabMove } from "./state.ts";

const from = v(), to = v();
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const rad = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const aware = (h: Hero, p: V) => Math.abs(rad(bearing(h.pos, p) - h.yaw)) < 1.35;
const next = (c: Crab, move: CrabMove) => { c.move = move; c.time = c.previous = 0; c.struck = false; };
export const crabGround = (w: World, x: number, z: number, y: number) => {
  const fall = w.physics.ray(x, y + .76, z, 0, -1, 0, 1.62);
  return fall < 1.62 ? y + .76 - fall : y;
};

function mark(c: Crab, x: number, y: number, z: number, crack = false) {
  const m = c.marks[c.markIndex];
  c.markIndex = (c.markIndex + 1) % c.marks.length;
  set(m.at, x, y, z);
  m.age = 0; m.yaw = c.yaw; m.crack = crack;
}

function footPlan(w: World, reset = false) {
  const c = w.crab, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  let steps = 0;
  for (const f of c.feet) if (f.t < 1) steps++;
  for (let i = 0; i < 8; i++) {
    const f = c.feet[(i + c.side + 8) % 8], index = (i + c.side + 8) % 8;
    const lx = FOOT_X[index % 4] * (index < 4 ? -1 : 1), lz = FOOT_Z[index % 4];
    const x = c.pos.x + lx * cos + lz * sin, z = c.pos.z - lx * sin + lz * cos;
    if (reset) { set(f.at, x, crabGround(w, x, z, c.pos.y), z); f.t = 1; continue; }
    if (f.t === 1 && steps < 3 && Math.hypot(x - f.at.x, z - f.at.z) > .30) {
      const leadX = .54 * (c.pos.x - c.prev.x) / STEP, leadZ = .54 * (c.pos.z - c.prev.z) / STEP;
      const tx = x + clamp(leadX, -.33, .33), tz = z + clamp(leadZ, -.33, .33);
      copy(f.from, f.at); set(f.to, tx, crabGround(w, tx, tz, c.pos.y), tz); f.t = 0; steps++;
      if (Math.abs(f.to.y - f.from.y) < .08) mark(c, f.at.x, f.at.y, f.at.z);
    }
    if (f.t === 1) continue;
    f.t = Math.min(1, f.t + STEP / .23);
    const t = f.t * f.t * (3 - 2 * f.t);
    set(f.at, f.from.x + (f.to.x - f.from.x) * t, f.from.y + (f.to.y - f.from.y) * t + Math.sin(Math.PI * t) * .14, f.from.z + (f.to.z - f.from.z) * t);
    if (f.t === 1) {
      cue(w.fight, "crabStep", f.at);
      mark(c, f.at.x, f.at.y, f.at.z);
    }
  }
}

export function resetCrab(w: World, won = w.crab.won, at: number[] = cfg.spawn) {
  const c = w.crab;
  next(c, won ? "dead" : "heap");
  c.won = won; c.hp = won ? 0 : cfg.hp; c.choice = 0; c.side = 1; c.cut = false;
  c.tileDelay = 0; c.damageTiles = won ? 8 : 0; c.yaw = c.prevYaw = 0; c.rolled = false;
  set(c.pos, at[0], at[1], at[2]); copy(c.prev, c.pos);
  for (let i = 0; i < c.debris.length; i++) {
    const d = c.debris[i];
    d.age = 0; d.state = won && i < 8 ? 2 : 0;
    if (d.state) {
      const angle = i * 2.39996, r = 1.1 + i * .1;
      set(d.at, c.pos.x + Math.sin(angle) * r, c.pos.y, c.pos.z + Math.cos(angle) * r);
      d.at.y = crabGround(w, d.at.x, d.at.z, d.at.y) + .04;
    }
  }
  for (const m of c.marks) m.age = Infinity;
  c.markIndex = 0;
  footPlan(w, true);
}

export function ringCrab(w: World) {
  const f = w.fight, h = active(w), c = w.crab;
  if (w.area.name !== "terrace" || f.mode !== "quiet" || f.cleared !== 3 || c.move !== "heap" || !bellNear(h.pos) || !h.grounded) return;
  resetCrab(w, false);
  f.mode = "active"; f.round = 0; f.lock = f.turn = f.finisher = -1;
  const other = w.heroes[1 - w.active];
  if (distance(h.pos, other.pos) > 4 || Math.abs(h.pos.y - other.pos.y) > .8) place(other, -3.3, 0, -11.2, Math.PI);
  begin(other.fight, "idle");
  c.yaw = c.prevYaw = bearing(c.pos, h.pos);
  next(c, "entrance"); cue(f, "bell", h.pos);
  w.dog.yaw = bearing(w.dog.pos, c.pos); cue(f, "bark", w.dog.pos);
  if (h.name === "halvar" && !h.fight.drawn) begin(h.fight, "draw");
}

function tip(w: World) {
  w.crab.rolled = true;
  next(w.crab, "tipped"); cue(w.fight, "crabClaw", w.crab.pos); w.fight.shake = .22;
}

export function crabFinish(w: World, h: Hero) {
  const c = w.crab;
  if (!crabOn(c) || distance(h.pos, c.pos) > 2.03 || Math.abs(h.pos.y - c.pos.y) > .65 || !aware(h, c.pos)) return false;
  set(from, h.pos.x, h.pos.y + .9, h.pos.z); set(to, c.pos.x, c.pos.y + .6, c.pos.z);
  if (!clearLine(w.physics.ray, from, to)) return false;
  if (h.name === "kade" && c.move === "roof") {
    begin(h.fight, "tool"); tip(w); return true;
  }
  if (h.name === "halvar" && h.fight.drawn && c.move === "tipped") {
    begin(h.fight, "takedown"); next(c, "finish");
    h.yaw = bearing(h.pos, c.pos);
    set(h.fight.contact, c.pos.x - Math.sin(h.yaw) * .65, c.pos.y + .60, c.pos.z - Math.cos(h.yaw) * .65);
    return true;
  }
  return false;
}

export function interruptCrab(w: World) {
  if (w.crab.move === "finish") {
    if (w.crab.hp === 0) endCrab(w);
    else tip(w);
  }
}

function throwTile(w: World, index: number, fan: number, thrown: boolean) {
  const c = w.crab, d = c.debris[index], yaw = c.yaw + fan;
  d.state = 1; d.age = 0; d.fan = yaw;
  set(d.at, c.pos.x + Math.sin(yaw) * .64, c.pos.y + 1.5, c.pos.z + Math.cos(yaw) * .64);
  set(d.vel, Math.sin(yaw) * (thrown ? 7 : 1.9), thrown ? 2.3 : 1.2, Math.cos(yaw) * (thrown ? 7 : 1.9));
}

function injury(w: World, p: V, damage: number, big = false) {
  const h = active(w), s = h.fight, f = w.fight;
  if (h.water.mode || f.switchSafe > 0 || s.move === "dodge" && s.time <= fight.invulnerable) return;
  if (s.move === "guard" && aware(h, p)) {
    if (big && s.time <= fight.parry + 1e-8) {
      tip(w); cue(f, "parry", h.pos); f.freeze = .09; return;
    }
    cue(f, "guard", h.pos); s.balance = Math.max(0, s.balance - damage);
    if (!s.balance) begin(s, "broken");
    return;
  }
  s.hp = Math.max(0, s.hp - damage); begin(s, s.hp ? "stagger" : "fall");
  const yaw = bearing(p, h.pos);
  set(s.recoil, Math.sin(yaw), 0, Math.cos(yaw));
  cue(f, "body", h.pos); f.shake = .18; f.freeze = .06;
}

function debris(w: World) {
  const c = w.crab;
  for (let i = 0; i < c.debris.length; i++) {
    const d = c.debris[i];
    if (d.state === 3) {
      d.age += STEP;
      if (d.age < .9) {
        const drop = (1.6 + d.age * 8) * STEP;
        const floor = w.physics.ray(d.at.x, d.at.y, d.at.z, 0, -1, 0, drop + .035);
        d.at.y -= Math.min(drop, Math.max(0, floor - .035));
      }
    }
    if (d.state !== 1) continue;
    d.age += STEP;
    const dx = d.vel.x * STEP, dy = d.vel.y * STEP, dz = d.vel.z * STEP, travel = Math.hypot(dx, dy, dz);
    if (travel && w.physics.ray(d.at.x, d.at.y, d.at.z, dx / travel, dy / travel, dz / travel, travel) < travel) {
      d.state = i < 8 ? 2 : 3; d.age = 0; cue(w.fight, "crabTile", d.at); continue;
    }
    d.at.x += dx; d.at.y += dy; d.at.z += dz; d.vel.y -= 11 * STEP;
    const h = active(w);
    if (i >= 8 && distance(h.pos, d.at) < .47 && d.at.y > h.pos.y && d.at.y < h.pos.y + h.height) {
      injury(w, c.pos, 13); d.state = 3; d.age = 0; cue(w.fight, "crabTile", d.at);
    } else if (d.age > 2) { d.state = 0; }
  }
}

function damage(w: World, amount: number) {
  const c = w.crab;
  c.hp = Math.max(0, c.hp - amount);
  w.fight.shake = .13; cue(w.fight, "crabTile", c.pos);
}

function endCrab(w: World) {
  const c = w.crab;
  next(c, "dead"); c.won = true; w.fight.mode = "quiet";
  say(w, "The roof settles", 3);
}

export function crabStep(w: World) {
  const c = w.crab, f = w.fight, h = active(w), s = h.fight;
  copy(c.prev, c.pos); c.prevYaw = c.yaw; c.previous = c.time;
  if (f.freeze > 0 || c.move === "heap" || f.mode === "lost") return;
  c.time += STEP; debris(w);
  for (const m of c.marks) m.age += STEP;
  c.tileDelay = Math.max(0, c.tileDelay - STEP);
  const tiles = Math.min(8, Math.floor((1 - c.hp / cfg.hp) * 8));
  if (c.damageTiles < tiles && c.tileDelay === 0) {
    const i = c.damageTiles++;
    throwTile(w, i, i * 2.39996, false);
    cue(f, "crabTile", c.pos);
    c.tileDelay = .085;
  }
  if (c.move === "dead") return;
  if (s.hp <= 0) { f.mode = "lost"; f.reset = 0; return; }

  const gap = distance(h.pos, c.pos), yaw = bearing(c.pos, h.pos), face = rad(yaw - c.yaw);
  set(from, c.pos.x, c.pos.y + .8, c.pos.z); set(to, h.pos.x, h.pos.y + .85, h.pos.z);
  const open = Math.abs(h.pos.y - c.pos.y) < .74 && clearLine(w.physics.ray, from, to);
  const t = c.time, a = attackOf(s.move);
  if (a && !c.cut && t > 0 && s.time >= a.startup && s.time <= a.startup + a.active) {
    c.cut = true;
    if (gap < 2.38 && open && aware(h, c.pos)) {
      if (c.move === "roof" || c.move === "entrance") cue(f, "stone", c.pos);
      else if (c.move !== "finish") {
        damage(w, c.move === "tipped" ? a.damage * 1.7 : a.damage * .62);
        s.charge = Math.min(3, s.charge + .25); f.freeze = a.stop;
      }
    }
  }
  if (!a || s.time < a.startup) c.cut = false;
  if (!c.hp && c.move !== "finish") { endCrab(w); return; }
  switch (c.move) {
    case "entrance":
      if (c.previous < .71 && t >= .71) cue(f, "crabBubble", c.pos);
      if (t >= cfg.entrance) next(c, "stalk");
      break;
    case "stalk": {
      c.yaw += clamp(face, -.052, .052);
      const delay = c.choice ? .58 : .37;
      if (t > delay && open && (gap < 2.65 || c.choice % 4 === 2 && gap < 8)) {
        const attacks = ["snap", "sweep", "tiles", "roof"] as const;
        next(c, attacks[c.choice++ % attacks.length]); copy(c.aim, h.pos); cue(f, "warn", c.pos);
      } else if (gap > 1.75) {
        const forward = gap > 2.35 ? 1.32 : .15, sideways = gap < 5 ? c.side * 1.48 : .25;
        const x = clamp(c.pos.x + (Math.sin(yaw) * forward + Math.cos(yaw) * sideways) * STEP, -4.4, 4.4);
        const z = clamp(c.pos.z + (Math.cos(yaw) * forward - Math.sin(yaw) * sideways) * STEP, -19.2, -10.7);
        const y = crabGround(w, x, z, c.pos.y);
        if (Math.abs(y - c.pos.y) < .30) set(c.pos, x, y, z);
        footPlan(w);
      }
      break;
    }
    case "snap":
    case "sweep": {
      const big = c.move === "sweep", wind = big ? cfg.sweep : cfg.snap;
      if (t < wind * .54) c.yaw += clamp(face, -.035, .035);
      if (c.previous < wind && t >= wind) {
        const x = c.pos.x + Math.sin(c.yaw) * 1.40, z = c.pos.z + Math.cos(c.yaw) * 1.40;
        const floor = crabGround(w, x, z, c.pos.y);
        mark(c, x, floor, z, true);
        mark(c, x, floor, z);
        cue(f, "crabClaw", c.pos);
      }
      if (t >= wind && !c.struck && open && gap < (big ? 2.75 : 2.3) && Math.abs(face) < (big ? 1.52 : .72)) {
        c.struck = true; injury(w, c.pos, big ? 30 : 18, big);
      }
      if (c.time > 0 && t > wind + .54) { c.side *= -1; next(c, "stalk"); }
      break;
    }
    case "tiles":
      if (t >= cfg.tiles && !c.struck) {
        c.struck = true; c.yaw = bearing(c.pos, c.aim);
        for (let i = 0; i < 3; i++) throwTile(w, 8 + i, (i - 1) * .14, true);
        cue(f, "crabTile", c.pos);
      }
      if (t > cfg.tiles + .58) next(c, "stalk");
      break;
    case "roof":
      if (c.previous < .55 && t >= .55) cue(f, "crabBubble", c.pos);
      if (t >= cfg.roof) { next(c, "jump"); cue(f, "crabClaw", c.pos); }
      break;
    case "jump":
      if (t > .54 && !c.struck) {
        c.struck = true; f.shake = .21; cue(f, "crabStep", c.pos);
        for (let i = 0; i < c.feet.length; i += 2) {
          const p = c.feet[i].at;
          mark(c, p.x, p.y, p.z);
        }
        if (open && gap < 1.85) injury(w, c.pos, 21);
      }
      if (t > .74) { c.rolled = false; next(c, "stalk"); }
      break;
    case "tipped":
      if (t >= cfg.tipped) next(c, "jump");
      break;
    case "finish":
      if (s.time >= cfg.finish && c.hp > 0) { damage(w, c.hp); f.freeze = .14; }
      if (t >= fight.takedown || s.move !== "takedown") endCrab(w);
      break;
  }
}

export function stayOutsideCrab(w: World, h: Hero) {
  const c = w.crab;
  if (w.area.name !== "terrace" ||
      Math.abs(c.pos.y - h.pos.y) > .65) return;
  const x = c.pos.x - h.pos.x, z = c.pos.z - h.pos.z, gap = Math.hypot(x, z);
  if (gap <= .001 || gap > 1.75) return;
  const radius = c.move === "tipped" || c.move === "finish" ? 1.02 : 1.3;
  const nx = x / gap, nz = z / gap;
  const into = h.vel.x * nx + h.vel.z * nz;
  const push = Math.max(0, into - Math.max(-1.6, (gap - radius) / STEP));
  h.vel.x -= push * nx; h.vel.z -= push * nz;
}
