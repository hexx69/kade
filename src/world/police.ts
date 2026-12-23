export const POLICE = {
  threshold: [0, 1, 3, 6, 10, 15],
  severity: { vandalism: 1, theft: 2, assault: 2, discharge: 2, injury: 4, officerHit: 6 },
  witnessReach: 28, officerReach: 48, sample: .14, reportGap: .9,
  chaseUnits: [0, 1, 2, 3, 4, 6], lostAfter: 3.5, searchSeconds: 12, extraSearch: 4,
  arrivalRange: 24, dismountRange: 20, responseLimit: 14, callGrace: 2,
  startRadius: 52, endRadius: 7, arrestDistance: 1.23, grabSeconds: .55, cuffSeconds: 1.25, arrestSeconds: 2.15, arrestSpeed: .75,
  shootingLevel: 2, shotRange: 25, shotGap: 1.15, shotDamage: 15,
  footSpeed: 4.6, carSpeed: 14.5, fine: 85, hospitalCost: 130, spawnRetry: .8,
} as const;

export type PoliceWeapon = "pistol" | "shotgun" | "launcher";
export function policeWeapon(level:number, slot:number, distance:number, driving:boolean): PoliceWeapon {
  if (level >= 5 && driving && slot === 4 && distance >= 12) return "launcher";
  return level >= 3 && distance <= 10 ? "shotgun" : "pistol";
}
export type Crime = keyof typeof POLICE.severity;
export type PoliceMode = "patrol" | "chase" | "block" | "search" | "arrest" | "engage";
export interface PoliceWitness {
  x: number; y: number; z: number;
  fx: number; fz: number;
  active: boolean;
  officer?: boolean;
}
export interface Suspect {
  killer?: Officer;
  x: number; y: number; z: number; speed: number; inCar: boolean; health: number; resisting?: boolean;
}
export interface Officer extends PoliceWitness { inCar: boolean; stagger?: number }
export interface PolicePorts {
  aerialSight?: (player: Suspect) => boolean;
  witnesses: readonly PoliceWitness[];
  lineOfSight: (ox: number, oy: number, oz: number, x: number, y: number, z: number, witness?: PoliceWitness) => boolean;
  spawn: (slot: number, inCar: boolean, x: number, z: number) => Officer | null;
  release: (officer: Officer) => void;
  move: (officer: Officer, mode: PoliceMode, x: number, z: number, speed: number) => void;
  exit: (officer: Officer) => void;
  aim?: (officer: Officer, weapon: PoliceWeapon) => void;
  shoot: (officer: Officer, x: number, y: number, z: number, damage: number, weapon: PoliceWeapon) => void;
  canReport?: (witness: PoliceWitness) => boolean;
  report?: (witness: PoliceWitness, crime: Crime) => void;
  charge: (cost: number) => void;
  restraint?: (officer: Officer | null, seconds: number) => boolean;
  respawn: (at: "station" | "hospital", result: "busted" | "wasted") => void;
}
const fresh = () => ({
  time: 0, heat: 0, level: 0, phase: "clear" as "clear" | "dispatch" | "chase" | "search",
  lastX: 0, lastY: 0, lastZ: 0, unseen: 0, radius: 0, arrest: 0, lastReport: -10,
  arrived: false, escapedUntil: 0,
  result: null as null | "busted" | "wasted",
});

export class Police {
  readonly state = fresh();
  private readonly units = Array.from({ length: 6 }, () => ({ actor: null as Officer | null, shotAt: 0, spawnAt: 0, aiming: 0, gun: "" }));
  private readonly calls = Array.from({length:4}, () => ({ witness: undefined as PoliceWitness | undefined, at: 0, observedAt: 0, kind: "assault" as Crime, x: 0, y: 0, z: 0 }));
  private detainedBy: Officer | null = null;
  private captor: Officer | null = null;
  private nextSense = 0;
  private visible = false;
  private sightAt = -Infinity;
  private leadAt = -Infinity;
  private dispatchAt = 0;
  private lastInCar = false;
  private restoreRoster = false;
  private readonly port: PolicePorts;
  constructor(port: PolicePorts) { this.port = port; }

  private sees(w: PoliceWitness, x: number, y: number, z: number, reach: number, requireFacing: boolean, officer?: Officer) {
    if (!w.active || (officer?.stagger ?? 0) > 0 || this.port.canReport?.(w) === false) return false;
    const dx = x - w.x, dz = z - w.z, d = Math.hypot(dx, dz);
    return d <= reach && (!requireFacing || d < 2 || dx * w.fx + dz * w.fz >= d * .22) &&
      this.port.lineOfSight(w.x, w.y + 1.5, w.z, x, y, z, officer ?? w);
  }

  crime(kind: Crime, x: number, y: number, z: number, delay = 0) {
    const s = this.state;
    if (s.result || s.time - s.lastReport < POLICE.reportGap) return false;
    let witness: PoliceWitness | undefined;
    for (const unit of this.units) {
      const o = unit.actor;
      if (o && this.sees(o, x, y, z, POLICE.officerReach, true, o)) { witness = o; break; }
    }
    if (!witness) for (const w of this.port.witnesses) {
      if (w.officer && this.sees(w,x,y,z,POLICE.officerReach,true)) { witness = w; break; }
    }
    const immediate = !!witness || delay <= 0;
    let slot;
    for (const call of this.calls) {
      if (call.at && call.kind === kind && Math.hypot(call.x-x, call.z-z) < 4) {
        if (!immediate) return false;
        call.at = 0;
      }
      if (!call.at) slot = call;
    }
    if (!immediate && !slot) return false;
    if (!witness) for (const w of this.port.witnesses) {
      if (w.officer || !this.sees(w,x,y,z,POLICE.witnessReach,true)) continue;
      let busy = false;
      for (const pending of this.calls) if (pending.at && pending.witness === w) busy = true;
      if (!busy) { witness = w; break; }
    }
    if (!witness) return false;
    this.port.report?.(witness, kind);
    if (!immediate && slot) {
      slot.witness = witness;
      slot.observedAt = s.time;
      slot.at = s.time + delay; slot.kind = kind; slot.x = x; slot.y = y; slot.z = z;
    } else this.confirm(kind, x, y, z, s.time);
    return true;
  }

  private confirm(kind: Crime, x: number, y: number, z: number, observedAt: number) {
    const s = this.state;
    if (!s.level) {
      this.dispatchAt = s.time;
      s.phase = "dispatch";
      s.escapedUntil = 0;
    }
    s.heat = Math.min(POLICE.threshold[5], s.heat + POLICE.severity[kind]);
    while (s.level < 5 && s.heat >= POLICE.threshold[s.level + 1]) s.level++;
    s.lastReport = s.time;
    if (observedAt >= Math.max(this.sightAt, this.leadAt)) {
      this.leadAt = observedAt;
      s.lastX = x; s.lastY = y; s.lastZ = z;
      if (s.phase !== "dispatch") s.phase = "chase";
      s.unseen = s.radius = 0;
    }
  }

  step(dt: number, player: Suspect) {
    const s = this.state;
    s.time += dt;
    if (s.result) return;
    if (player.health <= 0) { this.detainedBy = player.killer ?? null; this.finish("wasted"); return; }
    let next;
    for (const call of this.calls) {
      if (!call.at) continue;
      if (!call.witness?.active || this.port.canReport?.(call.witness) === false || s.time > call.at + POLICE.callGrace) call.at = 0;
      else if (s.time >= call.at && (!next || call.at < next.at)) next = call;
    }
    if (next && s.time - s.lastReport >= POLICE.reportGap) {
      next.at = 0;
      this.confirm(next.kind, next.x, next.y, next.z, next.observedAt);
    }
    if (!s.level) return;
    const restoreRoster = this.restoreRoster;
    this.restoreRoster = false;
    const sense = s.time >= this.nextSense;
    if (sense) {
      this.nextSense = s.time + POLICE.sample;
      this.visible = s.level>=4 && !!this.port.aerialSight?.(player);
    }
    let arrestNear = false;
    for (let i = 0; i < POLICE.chaseUnits[s.level]; i++) {
      const unit = this.units[i];
      if (unit.actor && !unit.actor.active) {
        unit.aiming = 0;
        this.port.release(unit.actor);
        unit.actor = null;
      }
      if (!unit.actor && (s.phase !== "search" || restoreRoster) && s.time >= unit.spawnAt) {
        unit.actor = this.port.spawn(i, i < 4, s.lastX, s.lastZ);
        unit.spawnAt = s.time + POLICE.spawnRetry;
      }
      const o = unit.actor;
      if (!o) continue;
      const distance = Math.hypot(o.x - player.x, o.z - player.z);
      const leadDistance = Math.hypot(o.x - s.lastX, o.z - s.lastZ);
      const contact = sense && this.sees(o, player.x, player.y + .85, player.z, o.inCar ? 36 : 30, true, o);
      if (contact) this.visible = true;
      if (!o.inCar || leadDistance <= POLICE.arrivalRange) s.arrived = true;
      // One officer checks the last sighting on foot while the remaining cars sweep the streets.
      const searchingOnFoot = s.phase === "search" && (!this.lastInCar || i === 0);
      const pursuingOnFoot = s.phase !== "search" && i < 2 && !this.lastInCar;
      const dismount = contact ? !player.inCar && (i < 2 || s.phase === "search") : searchingOnFoot || pursuingOnFoot;
      if (o.inCar && dismount && (contact ? distance : leadDistance) < POLICE.dismountRange) {
        this.port.move(o, contact ? "chase" : s.phase === "search" ? "search" : "chase",
          contact ? player.x : s.lastX, contact ? player.z : s.lastZ, 0);
        this.port.exit(o);
        continue;
      }
      if (s.phase === "search" && !contact) {
        unit.aiming = 0;
        const angle = i * 2.4 + s.unseen * .21;
        const sweep = Math.min(s.radius, Math.max(0, (s.unseen - POLICE.lostAfter - 2) * 1.65));
        this.port.move(o, "search", s.lastX + sweep * Math.cos(angle), s.lastZ + sweep * Math.sin(angle), o.inCar ? 6 : 2);
        continue;
      }
      const close = distance <= POLICE.arrestDistance;
      const engage = s.level >= POLICE.shootingLevel && !o.inCar && !(o.stagger && o.stagger > 0) &&
        this.sees(o, player.x, player.y + .85, player.z, POLICE.shotRange, true, o);
      if (!engage) unit.aiming = 0;
      if (!arrestNear && (!this.captor || this.captor === o) && !player.resisting && !(o.stagger && o.stagger > 0) &&
          s.level < POLICE.shootingLevel && close && !o.inCar && !player.inCar &&
          Math.abs(player.speed) <= POLICE.arrestSpeed && this.sees(o, player.x, player.y + .85, player.z, POLICE.arrestDistance, false, o)) {
        this.captor = o; arrestNear = true;
        this.port.move(o, "arrest", player.x, player.z, 0);
      } else if (engage) {
        const gun = policeWeapon(s.level,i,distance,player.inCar);
        if (unit.gun !== gun) { unit.gun = gun; unit.aiming = 0; }
        unit.aiming += dt;
        this.port.move(o, "engage", player.x, player.z, 0);
        this.port.aim?.(o,gun);
        const windup = gun === "launcher" ? 1.45 : s.level===2 ? 1.25 : .62 + .06*i;
        if (unit.aiming >= windup && s.time >= unit.shotAt) {
          unit.shotAt = s.time + (gun === "launcher" ? 5 : gun === "shotgun" ? 2 : POLICE.shotGap);
          this.port.shoot(o,player.x,player.y+.85,player.z,gun === "shotgun" ? 26 : s.level===2 ? 9 : POLICE.shotDamage,gun);
        }
      } else if (o.inCar && i > 1 && s.level >= 3) {
        this.port.move(o, "block", s.lastX, s.lastZ, POLICE.carSpeed * .7);
      } else {
        this.port.move(o, "chase", s.lastX, s.lastZ, o.inCar ? POLICE.carSpeed : POLICE.footSpeed);
      }
    }
    if (sense && this.visible) {
      this.sightAt = s.time;
      this.lastInCar = player.inCar;
      s.lastX = player.x; s.lastY = player.y; s.lastZ = player.z;
      s.phase = "chase";
      s.unseen = s.radius = 0;
    } else if (!this.visible && (s.phase !== "dispatch" || s.arrived || s.time >= this.dispatchAt + POLICE.responseLimit)) s.unseen += dt;
    if (!arrestNear && this.captor) {
      this.captor = null;
      this.port.restraint?.(null,0);
    }
    s.arrest = arrestNear ? s.arrest + dt : 0;
    const cuffed = arrestNear && (this.port.restraint
      ? this.port.restraint(this.captor, s.arrest)
      : s.arrest >= POLICE.grabSeconds + POLICE.cuffSeconds);
    if (cuffed && s.arrest >= POLICE.arrestSeconds) { this.finish("busted"); return; }
    if (s.unseen < POLICE.lostAfter) return;
    s.phase = "search";
    const duration = POLICE.searchSeconds + s.level * POLICE.extraSearch, fraction = Math.min(1, (s.unseen - POLICE.lostAfter) / duration);
    s.radius = POLICE.startRadius + (POLICE.endRadius - POLICE.startRadius) * fraction;
    if (fraction === 1) {
      this.clear();
      s.escapedUntil = s.time + 3;
    }
  }

  clear() {
    const s = this.state;
    s.heat = s.level = s.radius = s.unseen = s.arrest = 0;
    s.phase = "clear";
    s.arrived = false;
    s.escapedUntil = 0;
    if (this.captor && !s.result) this.port.restraint?.(null,0);
    this.captor = null;
    this.visible = false;
    for (const call of this.calls) { call.at = 0; call.witness = undefined; }
    this.nextSense = 0;
    this.sightAt = this.leadAt = -Infinity;
    this.lastInCar = false;
    this.restoreRoster = false;
    for (const unit of this.units) {
      if (unit.actor && unit.actor !== this.detainedBy) this.port.release(unit.actor);
      unit.actor = null;
      unit.shotAt = unit.spawnAt = unit.aiming = 0;
    }
  }
  private finish(result: "busted" | "wasted") {
    this.state.result = result;
    this.port.charge(result === "busted" ? POLICE.fine * Math.max(1, this.state.level) : POLICE.hospitalCost);
    if (result === "busted") this.detainedBy = this.captor;
    this.clear();
    this.port.respawn(result === "busted" ? "station" : "hospital", result);
  }
  resume() {
    if (this.detainedBy) this.port.release(this.detainedBy);
    this.detainedBy = null;
    this.state.result = null;
  }
  save() {
    const {heat,lastX,lastY,lastZ,unseen} = this.state;
    return {heat,lastX,lastY,lastZ,unseen,lastInCar:this.lastInCar};
  }
  restore(saved?: ReturnType<Police["save"]>) {
    if (!saved || !Number.isInteger(saved.heat) || saved.heat < 1 || saved.heat > POLICE.threshold[5]) return;
    const {heat,lastX,lastY,lastZ,unseen} = saved;
    if (![lastX,lastY,lastZ,unseen].every(Number.isFinite) || unseen < 0) return;
    this.clear();
    // Respawn units from the last sighting. Hands, aim and pending calls belong
    // to actors in the old scene and must never carry over through a reload.
    const s = this.state;
    Object.assign(s, fresh(), {heat,lastX,lastY,lastZ,unseen});
    this.lastInCar = saved.lastInCar === true;
    while (s.level < 5 && heat >= POLICE.threshold[s.level+1]) s.level++;
    s.phase = unseen >= POLICE.lostAfter ? "search" : "chase";
    this.restoreRoster = true;
  }
}
