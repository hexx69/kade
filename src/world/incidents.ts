export const strikeWind = .24, strikeContact = .38, strikeReturn = .46, strikeEnd = .77;
export function swingFrame(time: number) {
  return Math.min(2, time < strikeWind ? time / strikeWind
    : time < strikeContact ? 1 + (time - strikeWind) / (strikeContact - strikeWind)
    : 2 * Math.max(0, 1 - (time - strikeReturn) / (strikeEnd - strikeReturn)));
}

type Point = { x: number; y: number; z: number };
type Person = Point & { yaw: number; off?: boolean; hidden?: boolean; aboard?: boolean };
type Group = { all: Civilian[]; t: number };
type Nature = "weary" | "wary" | "hothead" | "wisecrack";
type Outcome = "walked away" | "mediated" | "interrupted" | "struck";
type Memory = { incident: number; outcome: Outcome; aggressor?: string };
export type Civilian = {
  id: string; p: Person; group?: Group; down: number;
  scared: number; reaction?: number; fight?: number; wait: number;
  drive: { assertiveness: number; urgency: number; caution: number; nature: Nature };
};
type Incident = {
  id: number; a: Civilian; b: Civilian; speaker: Civilian;
  x: number; y: number; z: number; phase: "argument" | "approach" | "swing" | "aftermath";
  next: number; settledAt: number; recoverAt: number; tension: number; turn: number; mediated: boolean;
  attention: Civilian[]; eyewitnesses: Civilian[];
  aggressor?: Civilian; victim?: Civilian; outcome?: Outcome;
  caller?: Civilian; callAt: number; reported: boolean; contacted: boolean;
};

const natures: Nature[] = ["weary", "wary", "hothead", "wisecrack"];
const outcomes: Outcome[] = ["walked away", "mediated", "interrupted", "struck"];
export function civilianDrive(id: string): Civilian["drive"] {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return { assertiveness: (hash & 255) / 255, urgency: (hash >>> 8 & 255) / 255,
    caution: (hash >>> 16 & 255) / 255, nature: natures[hash >>> 24 & 3] };
}

export function available(w: Civilian) {
  return !w.p.off && !w.p.hidden && !w.p.aboard && w.down <= 0 && !(w.scared > 0 || (w.fight ?? 0) > 0 || (w.reaction ?? 0) > 0);
}

interface Ports {
  civilians: readonly Civilian[];
  random: () => number;
  clear: (from: Point, to: Point) => boolean;
  cue: (actor: Civilian, kind: "ANGRY" | "CALM_DOWN" | "WARN_OTHERS") => void;
  finish: (incident: Incident) => void;
  approach: (aggressor: Civilian, victim: Civilian, dt: number) => "ready" | "walking" | "blocked";
  strike: (aggressor: Civilian, victim: Civilian) => boolean;
  officerSaw: (aggressor: Civilian, victim: Civilian) => boolean;
}

export class StreetIncidents {
  active: Incident | null = null;
  time = 0;
  readonly memory = new Map<string, Memory>();
  private readonly cooldown = new Map<string, number>();
  private nextScan = 3;
  private serial = 0;
  private readonly ports: Ports;

  constructor(ports: Ports) { this.ports = ports; }

  step(dt: number, near: Point) {
    this.time += dt;
    const i = this.active;
    if (!i) {
      if (this.time >= this.nextScan) {
        this.nextScan = this.time + 1.25;
        this.scan(near);
      }
      return;
    }
    if (Math.hypot(near.x - i.x, near.z - i.z) > 55) {
      if (!i.outcome) this.resolve(i, "interrupted");
      this.close();
      return;
    }
    if (i.phase === "aftermath") {
      this.call(i);
      if (this.time >= i.next) this.close();
      return;
    }
    if (!available(i.a) || !available(i.b) || !this.pairVisible(i.a, i.b)) {
      this.resolve(i, "interrupted");
      return;
    }
    if (i.phase === "approach") {
      const result = this.ports.approach(i.aggressor!, i.victim!, dt);
      if (result === "ready") { i.phase = "swing"; i.next = this.time + strikeEnd; }
      else if (result === "blocked" || this.time >= i.next) this.resolve(i, "walked away");
      return;
    }
    if (i.phase === "swing" && !i.contacted && this.time >= i.next - (strikeEnd - strikeContact)) {
      i.contacted = true;
      const aggressor = i.aggressor!, victim = i.victim!;
      if (this.ports.strike(aggressor, victim)) {
        this.observe(i, aggressor, i.eyewitnesses, 18, victim);
        i.reported = this.ports.officerSaw(aggressor, victim);
        this.resolve(i, "struck");
        this.call(i);
      }
      return;
    }
    if (this.time < i.next) return;
    if (i.phase === "swing") {
      this.resolve(i, "walked away");
      return;
    }

    const speaker = i.speaker === i.a ? i.b : i.a;
    const drive = speaker.drive;
    const onlookers = Math.min(3, i.attention.length);
    const leave = drive.urgency * .50 + drive.caution * .45 + onlookers * .045
      + i.turn * .07 + (i.mediated ? .54 : 0) + this.ports.random() * .20;
    const argue = drive.assertiveness * .38 + i.tension * .44 + .26;
    const strike = drive.assertiveness * .66 + i.tension * .78 - drive.caution * .40
      - onlookers * .075 - (i.mediated ? .38 : 0) + this.ports.random() * .26 - .22;
    if (leave >= Math.max(argue, strike) || i.turn >= 6) {
      if (i.mediated) this.ports.cue(speaker, "CALM_DOWN");
      this.resolve(i, i.mediated ? "mediated" : "walked away");
    } else if (i.turn >= 2 && strike > argue) {
      i.phase = "approach";
      i.aggressor = speaker;
      i.victim = speaker === i.a ? i.b : i.a;
      i.next = this.time + .85;
    } else {
      i.speaker = speaker;
      i.turn++;
      i.tension = Math.min(1, i.tension + .12 + drive.assertiveness * .11);
      i.next = this.time + 2.7 + this.ports.random() * .7;
      this.ports.cue(speaker, "ANGRY");
    }
  }

  canMediate(at: Point, fx: number, fz: number) {
    const i = this.active;
    if (!i || i.outcome || i.contacted || i.mediated) return false;
    for (let k = 0; k < 2; k++) {
      const w = k ? i.b : i.a, p = w.p;
      const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
      if (available(w) && d < 2.85 && Math.abs(p.y - at.y) < .95 &&
          (d < 1 || dx * fx + dz * fz > d * .25) &&
          this.ports.clear(at, p)) return true;
    }
    return false;
  }

  mediate(at: Point, fx: number, fz: number) {
    const i = this.active;
    if (!i || !this.canMediate(at, fx, fz)) return false;
    i.mediated = true;
    i.tension *= .50;
    i.phase = "argument";
    i.aggressor = i.victim = undefined;
    i.next = this.time + .65;
    return true;
  }

  private scan(near: Point) {
    let a: Civilian | undefined, b: Civilian | undefined, best = .67;
    const people = this.ports.civilians;
    for (const first of people) {
      if (!first.group || !available(first) || first.wait > 0 ||
          (this.cooldown.get(first.id) ?? 0) > this.time ||
          Math.hypot(first.p.x - near.x, first.p.z - near.z) > 28) continue;
      const group = first.group.all;
      for (let k = group.indexOf(first) + 1; k < group.length; k++) {
        const other = group[k];
        if (!available(other) || other.wait > 0 || (this.cooldown.get(other.id) ?? 0) > this.time ||
            !this.pairVisible(first, other, true)) continue;
        const x = first.drive, y = other.drive;
        const remembered = this.memory.get(first.id)?.outcome;
        const score = Math.abs(x.urgency - y.urgency) * .3 + Math.max(x.assertiveness, y.assertiveness) * .36
          - (x.caution + y.caution) * .08 - (remembered === "mediated" || remembered === "struck" ? .13 : 0)
          + this.ports.random() * .56;
        if (score > best) { best = score; a = first; b = other; }
      }
    }
    if (!a || !b) return;
    if (b.drive.assertiveness > a.drive.assertiveness) [a, b] = [b, a];
    const i: Incident = {
      id: ++this.serial, a, b, speaker: a, x: (a.p.x + b.p.x) * .5, y: a.p.y, z: (a.p.z + b.p.z) * .5,
      phase: "argument", tension: .25 + a.drive.assertiveness * .27, next: this.time + 3.6,
      settledAt: 0, recoverAt: 0, turn: 0, mediated: false, attention: [], eyewitnesses: [], reported: false, callAt: 0, contacted: false,
    };
    this.active = i;
    this.observe(i, a, i.attention, 11, b);
    this.ports.cue(a, "ANGRY");
  }

  private pairVisible(a: Civilian, b: Civilian, facing = false) {
    return Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) <= 1.65 && Math.abs(a.p.y - b.p.y) < .4 &&
      (!facing || (this.facing(a, b.p) && this.facing(b, a.p))) && this.ports.clear(a.p, b.p);
  }

  private facing(w: Civilian, p: Point) {
    const dx = p.x - w.p.x, dz = p.z - w.p.z;
    return dx * Math.sin(w.p.yaw) + dz * Math.cos(w.p.yaw) > Math.hypot(dx, dz) * .15;
  }

  private observe(i: Incident, subject: Civilian, seen: Civilian[], range: number, other: Civilian) {
    for (const w of this.ports.civilians) {
      if (w === i.a || w === i.b || !available(w) || Math.hypot(w.p.x - subject.p.x, w.p.z - subject.p.z) > range ||
          !(this.facing(w, subject.p) || i.attention.includes(w)) ||
          !this.ports.clear(w.p, subject.p) || !this.ports.clear(w.p, other.p)) continue;
      seen.push(w);
    }
  }

  private call(i: Incident) {
    if (i.outcome !== "struck" || i.reported) return;
    if (i.caller && !this.canCall(i.caller, i)) i.caller = undefined;
    if (i.caller) {
      if (this.time >= i.callAt) { i.reported = true; i.caller = undefined; }
    } else {
      for (const w of i.eyewitnesses) if (this.canCall(w, i) && (!i.caller || w.drive.caution > i.caller.drive.caution)) i.caller = w;
      if (i.caller) {
        i.callAt = this.time + 1.85;
        this.ports.cue(i.caller, "WARN_OTHERS");
      }
    }
  }

  private canCall(w: Civilian, i: Incident) {
    return available(w) && w.drive.caution >= .22 && Math.hypot(w.p.x - i.x, w.p.z - i.z) < 21;
  }

  private resolve(i: Incident, outcome: Outcome) {
    i.recoverAt = this.time + (outcome === "struck" ? strikeEnd - strikeContact : 0);
    i.settledAt = this.time + 2.2;
    i.phase = "aftermath";
    i.outcome = outcome;
    i.next = this.time + (outcome === "struck" ? 26 : 2.2);
    const memory = { incident: i.id, outcome, aggressor: outcome === "struck" ? i.aggressor?.id : undefined };
    this.memory.set(i.a.id, memory);
    this.memory.set(i.b.id, memory);
    // Seeing the argument does not establish who made contact.
    for (const w of outcome === "struck" ? i.eyewitnesses : i.attention) this.memory.set(w.id, memory);
    this.cooldown.set(i.a.id, this.time + 180);
    this.cooldown.set(i.b.id, this.time + 180);
    this.ports.finish(i);
  }

  close() {
    if (this.active && !this.active.outcome) this.resolve(this.active, "interrupted");
    this.active = null;
    this.nextScan = this.time + 20;
  }

  save() { return { serial: this.serial, memory: [...this.memory] }; }

  restore(saved?: ReturnType<StreetIncidents["save"]>) {
    if (!saved || !Number.isSafeInteger(saved.serial) || saved.serial < 0 || !Array.isArray(saved.memory)) return;
    this.active = null;
    this.serial = saved.serial;
    this.memory.clear();
    const ids = new Set(this.ports.civilians.map(w => w.id));
    for (const entry of saved.memory.slice(0, ids.size)) {
      if (!Array.isArray(entry)) continue;
      const [id, m] = entry;
      if (!ids.has(id) || !m || !Number.isSafeInteger(m.incident) || m.incident < 1 || m.incident > this.serial ||
          !outcomes.includes(m.outcome) || (m.aggressor !== undefined && !ids.has(m.aggressor))) continue;
      this.memory.set(id, m);
      this.cooldown.set(id, this.time + 45);
    }
  }
}
