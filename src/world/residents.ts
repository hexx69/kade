// @ts-nocheck
import { available } from "./incidents.ts";
import { gaitRate } from "./gait.ts";
import { CLERK_MODELS } from "./looks.ts";

export const HARBOR_RESIDENTS = [
  { id: "resident/nora-vale", name: "Nora Vale", model: CLERK_MODELS.grocery, role: "grocery",
    job: "orchard-deli/3/0", start: 8, end: 16, family: "resident/eli-vale",
    history: "My brother and I grew up over the barber. I stock the grocery before the lunch rush." },
  { id: "resident/eli-vale", name: "Eli Vale", model: CLERK_MODELS.arms, role: "arms",
    job: "loom-hardware/3/0", start: 22, end: 6, family: "resident/nora-vale",
    history: "Nora has the early shift. I watch the hardware deliveries overnight." },
];

const phases = ["home", "outbound", "waiting", "boarding", "riding", "alighting", "arrival",
  "work", "return", "detour", "dead"];
export const onShift = ({ start, end }, h) => start < end ? h >= start && h < end : h >= start || h < end;
export const nightStreet = h => h < 5 || h >= 23 ? .24 : h < 7 || h >= 21 ? .58 : 1;
export function residentMemory(profile, memory) {
  const own = memory?.get(profile.id), family = memory?.get(profile.family);
  return family && family.incident > (own?.incident ?? 0) ? family : own;
}

const point = (x, z) => ({ x, z });
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Residents {
  static async create(crowd, play, bus, kit, hour) {
    const homeDoor = kit.houses["reed-barber"]?.doors.find(d => d.kind === "residence");
    const homeSite = kit.placed.get("reed-barber")?.find(h => h.i === 4);
    if (!homeDoor || !homeSite || !bus) return null;
    const residents = new Residents(crowd, play, bus, hour);
    const [u, , v] = homeDoor.position, c = Math.cos(homeSite.ry), s = Math.sin(homeSite.ry);
    // The residence is a closed facade. Start outside its stepped collision.
    const frontage = Math.max(v + 1.45, homeSite.piece.box.max.z + .36);
    const home = point(homeSite.x + c * u + s * frontage, homeSite.z - s * u + c * frontage);
    for (const profile of HARBOR_RESIDENTS) {
      const job = play.economy.doors.find(d => d.id === profile.job);
      if (!job) continue;
      const ride = profile.role === "grocery", [a, b] = bus.stops;
      const homeWalk = point(home.x, a.z - 1);
      const nearHome = [home, homeWalk, point(a.x + 2.5, homeWalk.z), point(a.x + 2.5, a.z + .42)];
      const nearWork = [
        point(job.x, job.z + .7), point(job.x, job.z - 2.25),
        point(b.x + 2.5, job.z - 2.25), point(b.x + 2.5, b.z - .42),
      ];
      const post = point(job.x, homeWalk.z);
      const round = [post, point(post.x + 8, post.z), post, point(post.x - 6, post.z)];
      const w = await crowd.still(home.x, homeSite.y, home.z, homeSite.ry, "idle_1",
        profile.model, null, profile.id, profile.role);
      if (!w) continue;
      const local = [home, homeWalk, post];
      const r = {
        profile, w, job, ride, home: ride ? nearHome : local, work: ride ? nearWork : local.toReversed(),
        round, phase: "home", workbound: true, step: 0, wait: 0, pause: 0, elapsed: 0,
        // If service is missed, stay on this block's sidewalks the whole way.
        bypass: [point(a.x + 2.5, a.z + .95), point(a.shelterX - 18, a.z + .95),
          point(a.shelterX - 22, homeWalk.z - 3), point(a.shelterX - 22, nearWork[1].z + 3),
          point(a.shelterX - 18, nearWork[1].z), nearWork[1], nearWork[2], nearWork[3]],
        door: { x: 0, y: 0, z: 0 }, exit: point(0, 0), detourSign: w.drive.caution > .5 ? 1 : -1,
      };
      r.bypassBack = r.bypass.toReversed().slice(1).concat(nearHome[3]);
      w.resident = r;
      residents.list.push(r);
      w.p.off = true;
      w.body.setEnabled(false);
      w.residentBody = false;
      play.addCivilian(w);
      // Beginning a new Story mid-shift places workers on duty. An active
      // commute always reaches work through the door, even offscreen.
      if (residents.working(r) && (!ride || hour() >= profile.start + .45)) {
        Object.assign(w.p, r.work[0]);
        r.phase = "work";
        w.p.off = false;
      }
    }
    return residents;
  }

  list = [];
  constructor(crowd, play, bus, hour) { Object.assign(this, { crowd, play, bus, hour }); }

  working(r) { const h = this.hour(); return onShift(r.profile, h) && this.play.economy.open(r.job.shop, h); }

  // Called before incident selection and by the crowd before attempting motion.
  active(r) {
    if (r.phase === "home" && this.working(r)) this.start(r, true);
    return r.phase !== "home" && r.phase !== "riding" && r.phase !== "dead";
  }

  start(r, workbound) {
    r.workbound = workbound;
    r.step = 1;
    r.wait = 0;
    r.phase = "outbound";
    r.pause = residentMemory(r.profile, this.play.incidents?.memory)?.outcome === "struck" ? 2 : 0;
  }

  enter(r, phase) {
    r.phase = phase;
    r.step = 0;
    r.wait = 0;
  }

  // Traffic and threats take precedence; the crowd returns here from the
  // actor's actual displaced position once its reactive pose ends.
  walk(r, target, dt, ignore = r.w.body, transfer = false) {
    const { w } = r, p = w.p;
    const d = gap(p, target);
    if (d < .07) return true;
    const physics = this.crowd.physics, speed = (transfer ? 1.75 : 1.08 + w.drive.urgency * .29) * (1 - .34 * w.pain);
    const step = Math.min(d, dt * speed);
    let dx = (target.x - p.x) / d, dz = (target.z - p.z) / d;
    const ray = step + .29;
    const y = p.y + .76;
    if (physics.ray(p.x, y, p.z, dx, 0, dz, ray, ignore) < ray - .02) {
      if (transfer) { p.play("idle_watch"); return false; }
      // Slip past small sidewalk obstacles without cutting across the street.
      let found = false;
      for (let k = 0; k < 2; k++) {
        const sign = k ? -r.detourSign : r.detourSign;
        const sx = dx * .64 - dz * .768 * sign, sz = dz * .64 + dx * .768 * sign;
        if (physics.ray(p.x, y, p.z, sx, 0, sz, ray + .16, ignore) < ray + .14) continue;
        if (physics.ray(p.x + sx * .55, p.y + .4, p.z + sz * .55, 0, -1, 0, .46, ignore) >= .46) continue;
        dx = sx; dz = sz; found = true; break;
      }
      if (!found) { p.play("idle_watch"); return false; }
    }
    const x = p.x + dx * step, z = p.z + dz * step;
    const probe = physics.ray(x, p.y + .33, z, 0, -1, 0, .57, ignore);
    if (probe >= .57) { p.play("idle_watch"); return false; }
    p.x = x; p.z = z; p.y += .33 - probe;
    p.yaw = this.crowd.toward(p.yaw, Math.atan2(dx, dz), dt * 9);
    p.play(p.walk, gaitRate(speed, p.kind.clips[p.walk].speed), true);
    return false;
  }

  follow(r, path, dt) {
    if (r.step < path.length && this.walk(r, path[r.step], dt)) r.step++;
    return r.step >= path.length;
  }

  onFoot(r, dt, near) {
    const { w, phase } = r, p = w.p;
    const which = r.workbound ? 0 : 1, from = r.workbound ? r.home : r.work, to = r.workbound ? r.work : r.home;
    if (phase === "dead" || phase === "home") return;
    if (w === this.play.incidents?.active?.caller) return;
    if (r.pause > 0) {
      r.pause -= dt;
      if (p.gaze !== this.play.player.at) p.play("idle_watch");
      return;
    }
    if (p.gaze === this.play.player.at) p.gaze = null;
    // Coarse steps consume elapsed time but still probe the same route.
    r.elapsed += dt;
    if (!near && r.elapsed < .24 && phase !== "boarding" && phase !== "alighting") return;
    dt = Math.min(r.elapsed, .28);
    r.elapsed = 0;
    if (phase === "work") {
      if (!this.working(r)) {
        this.start(r, false);
        if (!r.ride && gap(p, r.work[0]) > .1) r.step = 0;
      } else if (r.ride) p.play("idle_shift_weight");
      else if (this.walk(r, r.round[r.step], dt)) {
        p.play("idle_watch");
        r.step = (r.step + 1) % r.round.length;
        r.pause = 4 + w.drive.caution * 5;
      }
    } else if (phase === "outbound") {
      if (r.workbound && !this.working(r)) {
        r.phase = "return";
        r.step = Math.max(0, r.step - 1);
      } else if (this.follow(r, from, dt)) this.enter(r, r.ride ? "waiting" : r.workbound ? "work" : "home");
    } else if (phase === "return" || phase === "arrival") {
      const path = phase === "return" ? from : to;
      if (this.walk(r, path[r.step], dt) && --r.step < 0) this.enter(r, !r.workbound || phase === "return" ? "home" : "work");
    } else if (phase === "waiting") {
      p.play("idle_watch");
      const queue = from[from.length - 1];
      if (gap(p, queue) > .17) { this.walk(r, queue, dt); return; }
      r.wait += dt;
      if (r.workbound && !this.working(r)) {
        this.enter(r, "return");
        r.step = from.length - 1;
      } else if (this.bus.running(this.hour()) && this.bus.platform(which)) this.enter(r, "boarding");
      else if (r.wait > 86 || !this.bus.running(this.hour())) this.enter(r, "detour");
    } else if (phase === "detour") {
      if (this.follow(r, r.workbound ? r.bypass : r.bypassBack, dt)) {
        this.arrive(r, to);
      }
    } else if (phase === "boarding" || phase === "alighting") {
      if (phase === "boarding" && (!this.bus.platform(which) || (r.workbound && !this.working(r)))) {
        this.enter(r, "waiting");
        return;
      }
      if (phase === "boarding") this.bus.entrance(r.door);
      const target = phase === "boarding" ? r.door : r.exit;
      if (this.walk(r, target, dt, this.bus.car.body, true)) {
        if (phase === "boarding") {
          this.enter(r, "riding");
          p.play("sit_relaxed", .76);
          p.aboard = true;
          w.body.setEnabled(false);
          w.residentBody = false;
        } else {
          this.arrive(r, to, to.length - 2);
        }
      }
    }
  }

  arrive(r, to, step = to.length - 1) {
    if (r.workbound && !this.working(r)) {
      r.workbound = false;
      this.enter(r, "waiting");
    } else {
      this.enter(r, "arrival");
      r.step = step;
    }
  }

  passengers() {
    for (const r of this.list) {
      if (r.phase !== "riding") continue;
      const p = r.w.p, c = this.bus.car;
      if (c.damage?.exploded) {
        this.enter(r, "dead");
        p.off = true;
        p.aboard = false;
      } else if (this.bus.platform(r.workbound ? 1 : 0)) {
        this.bus.entrance(r.door);
        p.x = r.door.x; p.z = r.door.z;
        p.y = r.door.y - .37;
        // Step straight through the checked door clearance before turning
        // onto the sidewalk. The waiting point may be across street furniture.
        const stop = this.bus.stops[r.workbound ? 1 : 0];
        r.exit.x = r.door.x;
        r.exit.z = stop.z - stop.dx * .22;
        p.aboard = false;
        this.enter(r, "alighting");
      } else if (!this.bus.available && Math.abs(c.v) < .24) {
        // A disabled or stolen bus does not deliver its passenger. Leave on
        // the curb side only if there is ground and actual escape clearance.
        this.bus.entrance(r.door);
        const { x, z, y } = r.door, dx = -c.fwd.z, dz = c.fwd.x;
        const d = this.crowd.physics.ray(x, y + .35, z, dx, 0, dz, 1.4, c.body);
        const gx = x + dx * 1.3, gz = z + dz * 1.3;
        const ground = this.crowd.physics.ray(gx, y + .35, gz, 0, -1, 0, 1.4, c.body);
        if (d < 1.38 || ground >= 1.4) continue;
        p.x = gx; p.z = gz; p.y = y + .35 - ground; p.aboard = false;
        this.enter(r, "detour");
        // Rejoin the parcel's sidewalk at the nearest point on the fallback.
        const path = r.workbound ? r.bypass : r.bypassBack;
        for (let i = 1; i < path.length; i++) if (gap(p, path[i]) < gap(p, path[r.step])) r.step = i;
      }
    }
  }

  draw() {
    for (const r of this.list) if (r.w.p.aboard) this.bus.seated(r.w.p);
  }

  talkable(player) {
    if (player.car || player.air || player.pinned || player.room || player.frozen || player.action ||
        player.weaponAim || player.health <= 0) return null;
    const x = -Math.sin(player.yaw), z = -Math.cos(player.yaw);
    for (const r of this.list) {
      const p = r.w.p, d = gap(p, player.at);
      if (d < 2.55 && Math.abs(p.y - player.at.y) < .7 &&
          (d < 1 || (p.x - player.at.x) * x + (p.z - player.at.z) * z > d * .4) &&
          available(r.w) && !p.aboard && r.phase !== "boarding" && r.phase !== "alighting" &&
          this.play.sight(player.at.x, player.at.y + 1.4, player.at.z, p.x, p.y + 1.4, p.z)) return r;
    }
    return null;
  }

  talk(r) {
    const memory = this.play.incidents?.memory, m = residentMemory(r.profile, memory);
    const saw = memory?.get(r.profile.id) === m;
    const line = m?.outcome === "struck"
      ? saw ? "I saw the fight. I’m keeping clear of trouble today." : "My sibling saw a fight nearby. I’m keeping an eye out."
      : r.phase === "waiting" ? "I’m waiting for the Harbor bus." : r.profile.history;
    r.pause = 2;
    r.w.p.gaze = this.play.player.at;
    r.w.p.play("talk_1");
    this.play.voices.caption(r.profile.name + " · " + line, "resident", 0, 3);
  }

  save() {
    return this.list.map(r => {
      const { p, down } = r.w;
      return { id: r.profile.id, phase: down === Infinity ? "dead" : r.phase, step: r.step,
        workbound: r.workbound, x: p.x, y: p.y, z: p.z, yaw: p.yaw, wait: r.wait };
    });
  }

  restore(saved) {
    if (!Array.isArray(saved)) return;
    for (const r of this.list) {
      const s = saved.find(s => s?.id === r.profile.id);
      if (!s || !phases.includes(s.phase) || typeof s.workbound !== "boolean" ||
          ![s.x, s.y, s.z, s.yaw, s.wait].every(Number.isFinite) || Math.abs(s.x) > 175 ||
          Math.abs(s.z) > 84 || s.y < -.4 || s.y > 2 || !Number.isInteger(s.step) || s.step < 0 || s.step > 8) continue;
      const from = s.workbound ? r.home : r.work, to = s.workbound ? r.work : r.home;
      const replay = s.phase === "boarding" || s.phase === "riding";
      const landed = s.phase === "alighting";
      const length = s.phase === "arrival" ? to.length : s.phase === "detour"
        ? (s.workbound ? r.bypass : r.bypassBack).length : s.phase === "work" ? r.round.length : from.length;
      r.phase = replay ? "waiting" : landed ? "arrival" : s.phase;
      r.step = landed ? to.length - 2 : Math.min(s.step, length - 1);
      r.workbound = s.workbound;
      r.wait = replay ? 0 : Math.max(0, Math.min(86, s.wait));
      r.w.p.aboard = false;
      const anchor = replay ? from[from.length - 1] : s;
      r.w.p.x = anchor.x;
      r.w.p.z = anchor.z;
      r.w.p.y = replay ? .15 : s.y;
      r.w.p.yaw = s.yaw;
    }
  }
}
