import cfg from "../data/fight.json" with { type: "json" };
import { set } from "../physics.ts";
import { crabFinish, ringCrab } from "../crab/fight.ts";
import { crabOn } from "../crab/state.ts";
import { STEP } from "../loop.ts";
import { active, say, type Hero, type World } from "../world.ts";
import { bearing, distance, living, nearest, startRound } from "./round.ts";
import { attackOf, begin, cue, duration, LIGHTS, phase, type Attack, type Press } from "./state.ts";
import { cutFlows, cutOf } from "./cuts.ts";

const angle = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const face = (h: Hero, yaw: number, max = .3) => { h.yaw += Math.max(-max, Math.min(max, angle(h.yaw, yaw))); h.turn.t = 1; };

function advance(w: World, h: Hero, dt: number) {
  const s = h.fight, a = attackOf(s.move);
  s.previous = s.time; s.time += dt;
  s.link = Math.max(0, s.link - dt);
  if ((s.unhurt += dt) >= cfg.balanceDelay && s.move !== "broken")
    s.balance = Math.min(cfg.balance[s.kind], s.balance + dt * cfg.balanceRate);
  if (a) {
    if (s.previous < a.startup && s.time >= a.startup && !s.stopped) cue(w.fight, "swing", h.pos);
    if (s.time >= duration(a)) { s.link = .20; begin(s, "idle"); }
  } else if (s.move === "fall") {
    if (s.previous < .64 && s.time >= .64) cue(w.fight, "fall", h.pos);
  } else if (s.move === "draw") {
    if (s.previous < cfg.draw * .48 && s.time >= cfg.draw * .48) s.drawn = !s.drawn;
    if (s.time >= cfg.draw) begin(s, "idle");
  } else if (s.move === "dodge" && s.time >= cfg.dodge ||
             s.move === "stagger" && s.time >= .42 ||
             s.move === "broken" && s.time >= 2.4 && w.fight.finisher < 0) {
    if (s.move === "broken") s.balance = cfg.balance[s.kind] * .55;
    begin(s, "idle");
  } else if (s.move === "takedown" && s.time >= cfg.takedown) {
    begin(s, "idle"); w.fight.finisher = -1;
  }
}

function attack(w: World, h: Hero, move: Attack, target: Hero | undefined) {
  const s = h.fight, path = s.kind === 1 && cutOf(move);
  if (target) face(h, bearing(h.pos, target.pos), path ? .16 : .65);
  h.turn.t = 1;
  begin(s, move);
  if (path) {
    s.lunge.target = target ? w.guards.indexOf(target) : -1;
    s.lunge.left = path.drive;
    s.lunge.vx = h.vel.x; s.lunge.vz = h.vel.z;
  }
  if (s.kind === 2) cue(w.fight, "warn", h.pos);
}

function action(w: World, h: Hero, press: Press) {
  const f = w.fight, s = h.fight, a = attackOf(s.move);
  const ready = s.move === "idle" || s.move === "guard";
  const path = s.kind === 1 && cutOf(s.move);
  const intoCut = path && a && cutFlows(a, s.time, "cut");
  const rising = s.kind === 1 && s.move === "dodge" && s.time >= .27;
  if (press === "jump") {
    if (s.kind !== 1 || !(ready || path && a && cutFlows(a, s.time, "travel"))) return false;
    begin(s, "idle"); s.link = 0; h.intent.jump = true; return true;
  }
  if (press === "dodge" && (ready || a && (path ? cutFlows(a, s.time, "dodge") : phase(a, s.time) === "recovery"))) {
    const length = Math.hypot(h.intent.x, h.intent.z);
    const forward = Math.sin(h.yaw) * h.intent.x + Math.cos(h.yaw) * h.intent.z;
    const across = Math.cos(h.yaw) * h.intent.x - Math.sin(h.yaw) * h.intent.z;
    s.dodgeClip = forward > .4 ? "roll" : Math.abs(across) > .55 ? across > 0 ? "dodgeLeft" : "dodgeRight" : "dodgeBack";
    s.dx = length > .01 ? h.intent.x / length : -Math.sin(h.yaw);
    s.dz = length > .01 ? h.intent.z / length : -Math.cos(h.yaw);
    begin(s, "dodge"); s.chain = 0; s.link = 0; cue(f, "dodge", h.pos); return true;
  }
  if (!ready && !((intoCut || rising) && (press === "light" || press === "heavy"))) return false;
  if (press === "draw" && s.kind === 1) { begin(s, "draw"); cue(f, "draw", h.pos); return true; }
  if (f.mode !== "active") return true;
  const locked = living(w, f.lock) ? w.guards[f.lock] : undefined;
  if (press === "takedown" && s.kind === 1 && s.drawn && f.turn < 0 && locked?.fight.move === "broken" && distance(h.pos, locked.pos) < 1.7 && visible(w, h, locked)) {
    f.finisher = f.lock; begin(s, "takedown"); face(h, bearing(h.pos, locked.pos), Math.PI);
    face(locked, bearing(locked.pos, h.pos), Math.PI);
    const yaw = h.yaw;
    set(s.contact, locked.pos.x - Math.sin(yaw) * .18, locked.pos.y + 1.04, locked.pos.z - Math.cos(yaw) * .18);
    return true;
  }
  if (press === "takedown") return crabFinish(w, h);
  // A click with the sword still in its scabbard means "fight": draw it instead of explaining the key.
  if (s.kind === 1 && !s.drawn) { begin(s, "draw"); cue(f, "draw", h.pos); return true; }
  const target = s.kind === 1 ? cutTarget(w, h, locked) : locked;
  if (press === "heavy" && s.kind === 1) {
    if (s.charge < 1) { say(w, "Land four light hits or dodge at the last moment to charge"); return true; }
    s.charge--; s.chain = -1; attack(w, h, "heavy", target); return true;
  }
  if (press !== "light" && !(press === "heavy" && s.kind === 0)) return true;
  if (s.kind === 0) { attack(w, h, "tool", target); return true; }
  if (rising) { s.chain = -1; attack(w, h, "rising", target); return true; }
  if (intoCut || s.link > 0) s.chain = (s.chain + 1) % LIGHTS.length;
  else {
    const forward = h.intent.x * Math.sin(h.yaw) + h.intent.z * Math.cos(h.yaw);
    if (forward > .55) {
      s.chain = -1;
      attack(w, h, h.intent.run ? "running" : "thrust", target);
      return true;
    }
    s.chain = 0;
  }
  attack(w, h, LIGHTS[s.chain], target);
  return true;
}

function visible(w: World, a: Hero, b: Hero) {
  const x = b.pos.x - a.pos.x, y = b.pos.y - a.pos.y, z = b.pos.z - a.pos.z, n = Math.hypot(x, y, z);
  return n < .01 || w.physics.ray(a.pos.x, a.pos.y + 1.1, a.pos.z, x / n, y / n, z / n, n) >= n - .03;
}

function cutTarget(w: World, h: Hero, lock: Hero | undefined) {
  if (lock) return distance(h.pos, lock.pos) <= 2.7 && visible(w, h, lock) ? lock : undefined;
  let nearest = 2.7, picked: Hero | undefined;
  for (let i = 0; i < w.fight.round; i++) {
    const g = w.guards[i], gap = distance(h.pos, g.pos);
    if (living(w, i) && gap < nearest && Math.abs(angle(h.yaw, bearing(h.pos, g.pos))) < .72 && visible(w, h, g)) {
      nearest = gap; picked = g;
    }
  }
  return picked;
}

function approach(h: Hero, x: number, z: number, walking = true) {
  h.intent.x = x - h.pos.x; h.intent.z = z - h.pos.z;
  if (Math.hypot(h.intent.x, h.intent.z) < .15) h.intent.x = h.intent.z = 0;
  h.intent.walk = walking; h.intent.run = false;
}

function guards(w: World, h: Hero) {
  const f = w.fight, target = nearest(w, h.pos), other = w.heroes[1 - w.active];
  f.heldGuard = -1;
  let remaining = 0;
  for (let i = 0; i < f.round; i++) if (living(w, i)) remaining++;
  // A companion draws one guard away only while another can still challenge the player.
  if (remaining > 1) {
    for (let i = f.round - 1; i >= 0; i--) if (i !== target && i !== f.turn && living(w, i)) { f.heldGuard = i; break; }
  }
  if (f.heldGuard < 0 && other.fight.move === "guard") begin(other.fight, "idle");
  if (f.turn >= 0 && !attackOf(w.guards[f.turn].fight.move)) { f.turn = -1; f.gap = cfg.turnGap; }
  for (let i = 0; i < f.round; i++) {
    const g = w.guards[i], s = g.fight;
    g.intent.x = g.intent.z = 0;
    if (!living(w, i) || (s.move !== "idle" && s.move !== "guard")) continue;
    const held = i === f.heldGuard, victim = held ? other : h;
    const d = distance(g.pos, victim.pos), yaw = bearing(g.pos, victim.pos);
    if (held) {
      if (distance(other.pos, g.pos) > 1.6) {
        if (other.fight.move === "guard") begin(other.fight, "idle");
        approach(other, g.pos.x + Math.sin(yaw) * 1.45, g.pos.z + Math.cos(yaw) * 1.45);
      } else {
        face(other, yaw + Math.PI);
        if (other.fight.move === "idle" && other.name === "halvar") begin(other.fight, other.fight.drawn ? "guard" : "draw");
        if (other.fight.move === "idle" && other.name === "kade" && (f.step + i * 19) % 131 < 3) begin(other.fight, "tool");
      }
    }
    if (!held && f.turn < 0 && f.gap <= 0 && f.switchSafe <= 0 && f.finisher < 0 && d < 1.47 &&
        Math.abs(g.pos.y - h.pos.y) < .6 && Math.abs(angle(w.camera.yaw, yaw + Math.PI)) < 1.25 && visible(w, g, h)) {
      face(g, yaw, .7); f.turn = i;
      attack(w, g, (f.step + i) % 4 === 0 ? "guardHeavy" : "guardCut", h);
      continue;
    }
    if ((!held && i === target) || held) {
      if (d > (held ? 1.55 : 1.24)) approach(g, victim.pos.x, victim.pos.z, false);
      else if (s.move === "idle" && s.time > .55 && (held || (f.step + i * 31) % 137 < 26)) begin(s, "guard");
    } else {
      const orbit = yaw + (i % 2 ? .85 : -.85), r = 2.4;
      approach(g, h.pos.x - Math.sin(orbit) * r, h.pos.z - Math.cos(orbit) * r);
    }
    if (s.move === "guard" && s.time >= .62) begin(s, "idle");
    if (g.intent.x === 0 && g.intent.z === 0) face(g, yaw);
  }
}

export function fightDecide(w: World) {
  const f = w.fight, c = w.commands, h = active(w), s = h.fight;
  const wet = !!h.water.mode;
  if (wet) { s.buffer = null; if (s.move !== "idle") begin(s, "idle"); }
  if (!wet && c.use) { ringCrab(w); startRound(w); }
  if (w.area.name !== "terrace") return;
  s.buffered -= STEP;
  const leap = s.kind === 1 && c.jump && c.run && f.mode === "active";
  const press = leap ? "jump" : c.dodge || (f.mode === "active" && c.jump) ? "dodge" :
    c.draw ? "draw" : c.takedown && (!c.heavy || crabOn(w.crab) || w.guards[f.lock]?.fight.move === "broken") ? "takedown" :
    c.heavy ? "heavy" : c.light ? "light" : null;
  if (!wet && press) { s.buffer = press; s.buffered = cfg.buffer; }
  if (s.buffered < -1e-8) s.buffer = null;
  if (f.freeze > 0) {
    for (const hero of w.heroes) hero.fight.previous = hero.fight.time;
    for (let i = 0; i < f.round; i++) w.guards[i].fight.previous = w.guards[i].fight.time;
    return;
  }
  const dt = STEP * (f.slow > 0 ? .48 : 1);
  f.slow = Math.max(0, f.slow - STEP); f.switchSafe = Math.max(0, f.switchSafe - STEP); f.gap = Math.max(0, f.gap - dt);
  for (const hero of w.heroes) advance(w, hero, STEP);
  for (let i = 0; i < f.round; i++) advance(w, w.guards[i], dt);
  if (f.mode === "lost") return;
  if (f.mode === "active") {
    if (f.lock >= 0 && !living(w, f.lock)) f.lock = nearest(w, h.pos);
    if (c.target) f.lock = f.lock < 0 ? nearest(w, h.pos) : -1;
    if (f.lock >= 0 && f.step >= f.flickAt && (c.cycleTarget || Math.abs(c.lookX) > .11)) {
      f.lock = nearest(w, h.pos, f.lock); f.flickAt = f.step + 15;
    }
    if (f.round) guards(w, h);
  }
  if (f.mode === "active") h.intent.jump = false;
  if (!wet && h.grounded && !h.move.kind && f.switchSafe <= 0) {
    if (s.buffer && action(w, h, s.buffer)) s.buffer = null;
    const a = attackOf(s.move), path = s.kind === 1 && cutOf(s.move);
    const intoGuard = s.move === "idle" || a && path && cutFlows(a, s.time, "guard");
    if (s.kind === 1 && s.drawn && c.guard && !s.guardHeld && intoGuard) begin(s, "guard");
    if (!c.guard && s.move === "guard") begin(s, "idle");
    if (a && path && cutFlows(a, s.time, "travel") && h.intent.run && Math.hypot(h.intent.x, h.intent.z) > .3) {
      s.link = .20; begin(s, "idle");
    }
    // A guard pressed during a cut is held until the guard window opens.
    s.guardHeld = c.guard && (!path || !!intoGuard);
  } else s.guardHeld = c.guard;
  if (f.mode === "active" && c.guard && s.kind === 1) h.intent.walk = true;
}

function cutStep(w: World, h: Hero, a: NonNullable<ReturnType<typeof attackOf>>) {
  const s = h.fight, lunge = s.lunge;
  const gap = lunge.left;
  if (s.time < a.startup - .06 && living(w, lunge.target)) {
    const g = w.guards[lunge.target];
    if (visible(w, h, g) && Math.abs(h.pos.y - g.pos.y) < .42) {
      face(h, bearing(h.pos, g.pos), .10);
      lunge.left = Math.max(0, Math.min(1.6, distance(h.pos, g.pos) - 1.10));
    } else lunge.left = Math.min(gap, .14);
  }
  const seconds = Math.max(STEP, a.startup + a.active * .42 - s.time);
  const desired = Math.min(lunge.left / STEP, lunge.left / seconds, 7.5, 1.35 + 33 * s.time);
  const dx = Math.sin(h.yaw), dz = Math.cos(h.yaw);
  const x = h.pos.x + dx * (desired * STEP + h.radius * .52);
  const z = h.pos.z + dz * (desired * STEP + h.radius * .52);
  if (!h.grounded || desired <= 0 || w.physics.ray(x, h.pos.y + .38, z, 0, -1, 0, .64) >= .64) {
    lunge.vx = lunge.vz = 0; return;
  }
  const vx = dx * desired, vz = dz * desired;
  const change = Math.hypot(vx - lunge.vx, vz - lunge.vz), blend = change > 0 ? Math.min(1, 46 * STEP / change) : 1;
  lunge.vx += (vx - lunge.vx) * blend; lunge.vz += (vz - lunge.vz) * blend;
  const step = Math.hypot(lunge.vx, lunge.vz) * STEP;
  const use = step > 0 ? Math.min(1, lunge.left / step) : 0;
  h.vel.x = lunge.vx * use; h.vel.z = lunge.vz * use;
  lunge.left = Math.max(0, lunge.left - step * use);
}

export function combatMotion(w: World, h: Hero) {
  const f = w.fight, s = h.fight, a = attackOf(s.move);
  if (f.mode === "lost" || f.freeze > 0 || s.move === "fall" || s.move === "broken" || s.move === "stagger" || s.move === "draw" ||
      s.move === "takedown" || s.move === "guard" || a || s.move === "dodge") {
    if (h.move.kind) return false;
    h.vel.x = h.vel.z = 0;
    if (f.freeze > 0) { h.vel.y = 0; return true; }
    if (a && s.kind === 1 && cutOf(s.move)) {
      if (!s.stopped && s.time < a.startup + a.active * .50) cutStep(w, h, a);
    } else if (a && !s.stopped && s.time >= a.startup * .62 && s.time < a.startup + a.active) {
      const speed = a.step / (a.active + a.startup * .38) * (f.slow > 0 && s.kind === 2 ? .48 : 1);
      h.vel.x = Math.sin(h.yaw) * speed; h.vel.z = Math.cos(h.yaw) * speed;
    }
    if (s.move === "takedown" && f.finisher >= 0 && s.time < .49) {
      const g = w.guards[f.finisher], gap = distance(h.pos, g.pos);
      const speed = Math.max(0, Math.min(2.4, (gap - .82) / STEP));
      h.vel.x = Math.sin(h.yaw) * speed; h.vel.z = Math.cos(h.yaw) * speed;
    }
    if (s.move === "dodge") {
      const speed = 5.4 * Math.max(.1, 1 - s.time / cfg.dodge);
      h.vel.x = s.dx * speed; h.vel.z = s.dz * speed;
    }
    if (s.move === "stagger" && s.time < .15) {
      h.vel.x = s.recoil.x * 1.55; h.vel.z = s.recoil.z * 1.55;
    }
    return true;
  }
  if (f.mode === "active" && h === active(w) && living(w, f.lock) && !h.intent.run) h.intent.walk = true;
  return false;
}

export function combatFacing(w: World, h: Hero) {
  if (crabOn(w.crab) && h === active(w) && h.fight.move === "idle") face(h, bearing(h.pos, w.crab.pos));
  if (w.fight.mode === "active" && h === active(w) && living(w, w.fight.lock) && h.fight.move === "idle")
    face(h, bearing(h.pos, w.guards[w.fight.lock].pos));
}

/** Reserve room for the off-camera fighter and guards waiting for their turn. */
export function spaceFighters(w: World) {
  if (w.fight.mode !== "active" || w.fight.freeze > 0) return;
  const other = w.heroes[1 - w.active];
  separate(other, active(w), false);
  for (let i = 0; i < w.fight.round; i++) {
    if (!living(w, i)) continue;
    separate(other, w.guards[i], w.guards[i].fight.move === "idle");
    for (let j = i + 1; j < w.fight.round; j++) if (living(w, j)) separate(w.guards[j], w.guards[i], w.guards[i].fight.move === "idle");
  }
}

function separate(a: Hero, b: Hero, mobile: boolean) {
  if (Math.abs(a.pos.y - b.pos.y) > .7) return;
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, gap = Math.hypot(dx, dz);
  if (gap > 1.35) return;
  const nx = gap > .001 ? dx / gap : 1, nz = gap > .001 ? dz / gap : 0;
  const closing = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
  const correction = Math.max(0, closing - Math.max(-1.4, (gap - 1.1) / STEP));
  const share = mobile ? .5 : 1;
  a.vel.x -= nx * correction * share; a.vel.z -= nz * correction * share;
  if (mobile) { b.vel.x += nx * correction * .5; b.vel.z += nz * correction * .5; }
}
