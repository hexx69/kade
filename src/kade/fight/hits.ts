import cfg from "../data/fight.json" with { type: "json" };
import { copy, set, v, type V } from "../physics.ts";
import { active, type Hero, type World } from "../world.ts";
import { clearLine, inCapsule, sweepBlade } from "./blade.ts";
import { distance, living } from "./round.ts";
import { attackOf, begin, cue, type Blade } from "./state.ts";
import { cutBlade, cutOf } from "./cuts.ts";

const centre = v(), wall = v(), floor = v();
const storeBlade = (a: Blade, b: Blade) => { copy(a.base, b.base); copy(a.tip, b.tip); };
const faces = (h: Hero, p: V) => (p.x - h.pos.x) * Math.sin(h.yaw) + (p.z - h.pos.z) * Math.cos(h.yaw) >= -.04;

function balance(h: Hero, loss: number) {
  const s = h.fight;
  s.unhurt = 0; s.balance = Math.max(0, s.balance - loss);
  if (s.balance <= 0) { begin(s, "broken"); return true; }
  return false;
}

function mark(w: World, at: V, h: Hero) {
  const f = w.fight, ray = w.physics.ray;
  // One large drop and two small ones read like ink on the paving.
  for (let i = 0; i < 3; i++) {
    const m = f.marks[f.markIndex++ % f.marks.length], turn = f.markIndex * 2.39996;
    const r = i === 0 ? .14 : .26 + i * .13;
    const x = at.x + Math.cos(turn) * r, z = at.z + Math.sin(turn) * r;
    const drop = ray(x, h.pos.y + .6, z, 0, -1, 0, 1.7);
    if (drop >= 1.7) continue;
    set(m.at, x, h.pos.y + .611 - drop, z); m.age = 0; m.size = i === 0 ? .23 : .09 / i; m.angle = turn;
  }
}

function impact(w: World, attacker: Hero, target: Hero, at: V, a: NonNullable<ReturnType<typeof attackOf>>) {
  const f = w.fight, s = target.fight, enemy = attacker.fight.kind === 2;
  if (!enemy && s.kind !== 2 || enemy && f.switchSafe > 0) return;
  if (s.move === "dodge" && s.time <= cfg.invulnerable) {
    if (s.time <= cfg.nearMiss && !s.dodged) {
      s.dodged = true; s.charge = Math.min(3, s.charge + 1); f.slow = cfg.slow;
    }
    return;
  }
  const x = target.pos.x - attacker.pos.x, z = target.pos.z - attacker.pos.z, n = Math.hypot(x, z) || 1;
  set(s.recoil, x / n, 0, z / n); s.zone = (at.y - target.pos.y) / target.height;
  if (s.move === "guard" && faces(target, attacker.pos)) {
    if (s.kind === 1 && s.time <= cfg.parry + 1e-8) {
      const t = attacker.fight; set(t.recoil, -x / n, 0, -z / n); t.zone = .68;
      if (!balance(attacker, 35)) begin(t, "stagger");
      f.freeze = .09; cue(f, "parry", at);
    } else {
      balance(target, a.balance);
      attacker.fight.stopped = true; attacker.fight.stoppedAt = attacker.fight.time;
      f.freeze = .06; cue(f, "guard", at);
    }
    f.shake = .17;
    return;
  }
  s.hp = Math.max(0, s.hp - a.damage);
  if (s.hp === 0) { begin(s, "fall"); if (s.kind === 2) target.walker.shape.setEnabled(false); }
  else if (!balance(target, a.balance) && s.move !== "broken") begin(s, "stagger");
  if (!enemy && a.damage <= 18) attacker.fight.charge = Math.min(3, attacker.fight.charge + .25);
  f.freeze = a.stop; f.shake = .17; mark(w, at, target);
  cue(f, a.stop >= .14 ? "heavy" : "body", at);
}

function trace(w: World, attacker: Hero, index: number, enemy: boolean) {
  const f = w.fight, s = attacker.fight, a = attackOf(s.move);
  if (!a || s.stopped || s.time < a.startup) return;
  const end = a.startup + a.active, cut = s.kind === 1 && cutOf(s.move);
  if (cut) {
    if (s.previous >= end) return;
    const now = Math.min(s.time, end), interval = Math.max(1e-8, s.time - s.previous);
    cutBlade(cut, a, now, attacker, (now - s.previous) / interval, s.blade);
    if (s.previous < a.startup) cutBlade(cut, a, a.startup, attacker, (a.startup - s.previous) / interval, s.oldBlade);
  } else {
    if (!f.sampler || s.time > end) return;
    f.sampler(index, s.blade);
    if (s.previous < a.startup) storeBlade(s.oldBlade, s.blade);
  }
  const move = s.move;
  const count = enemy ? 1 : f.round, origin = attacker.pos;
  const blocked = sweepBlade(s.oldBlade, s.blade, w.physics.ray, wall, (at) => {
    if (s.stopped || s.move !== move || !faces(attacker, at)) return;
    for (let i = 0; i < count; i++) {
      if (s.struck & (1 << i) || (!enemy && !living(w, i))) continue;
      const h = enemy ? active(w) : w.guards[i];
      if (!faces(attacker, h.pos) || !inCapsule(at, h.pos, h.height, h.radius + .075)) continue;
      set(centre, origin.x, origin.y + attacker.height * .58, origin.z);
      if (!clearLine(w.physics.ray, centre, at)) continue;
      s.struck |= 1 << i; impact(w, attacker, h, at, a);
    }
  });
  const trace = f.strokes[f.strokeIndex++ % f.strokes.length];
  storeBlade(trace.a, s.oldBlade); storeBlade(trace.b, s.blade); trace.age = 0;
  storeBlade(s.oldBlade, s.blade);
  if (blocked && s.move === move) {
    copy(trace.b.tip, wall);
    const spark = f.sparks[f.sparkIndex++ % f.sparks.length]; copy(spark.at, wall); spark.age = 0;
    s.stopped = true; s.stoppedAt = s.time; s.time = s.previous = a.startup + a.active + .001;
    f.freeze = Math.max(f.freeze, .05); f.shake = .17; cue(f, "stone", wall);
  }
}

export function fightHits(w: World) {
  const f = w.fight, h = active(w);
  if (h.water.mode || f.mode !== "active" || f.freeze > 0) return;
  if (f.finisher >= 0) {
    const g = w.guards[f.finisher];
    if (g.fight.hp > 0 && h.fight.time >= .57) {
      g.fight.hp = 0; begin(g.fight, "fall"); g.walker.shape.setEnabled(false);
      set(floor, g.pos.x, g.pos.y + .85, g.pos.z);
      mark(w, floor, g); cue(f, "heavy", floor); f.freeze = .14; f.shake = .17;
    }
    return;
  }
  if (f.turn >= 0) {
    const g = w.guards[f.turn], s = g.fight, a = attackOf(s.move);
    // Recognise a last-moment evasion even when the dodge moved the capsule clear of the cut.
    if (a && h.fight.move === "dodge" && s.previous < a.startup && s.time >= a.startup &&
        h.fight.time <= cfg.nearMiss && !h.fight.dodged && distance(h.pos, g.pos) < 2 && faces(g, h.pos)) {
      h.fight.dodged = true; h.fight.charge = Math.min(3, h.fight.charge + 1); f.slow = cfg.slow;
    }
  }
  trace(w, h, w.active, false);
  if (f.turn >= 0 && f.freeze === 0) trace(w, w.guards[f.turn], f.turn + 2, true);
}
