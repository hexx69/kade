// @ts-nocheck
// Traffic: drivers who keep right, follow the lane, stop at red, wait for whoever is in front, and turn at crossings.
// They steer the same physical cars the player drives.
import { roadsFor } from "./roads.ts";
import { crossingGap } from "./crossing.ts";
import { followingSpeed } from "./spacing.ts";
import { harborStops, lay, plan, signal } from "./city.ts";
const H = plan.road / 2, LANE = 1.72, NEAR = H + 4.9;
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export class Traffic {
  roads = roadsFor(lay);
  constructor(garage, physics, seed = 3) { this.garage = garage; this.physics = physics; this.drivers = []; this.t = 0; let s = seed; this.rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; physics.before.push((dt) => this.step(dt)); }
  at(i, j) { return [lay.X[i], lay.Z[j]]; }
  open(i, j) { return this.roads.open(i,j); }
  connected(i, j, u, w) { return this.roads.links(this.roads.index(i, j), this.roads.index(u, w)); }
  passable(lane) { return this.connected(lane.a[0], lane.a[1], lane.b[0], lane.b[1]); }
  /** the lane from crossing a to its neighbour in direction d */
  lane(a, d) { const [x, z] = this.at(...a), b = [a[0] + d[0], a[1] + d[1]], [u, w] = this.at(...b), rx = -d[1] * LANE, rz = d[0] * LANE; return { a, b, d, from: [x + d[0] * NEAR + rx, z + d[1] * NEAR + rz], to: [u - d[0] * NEAR + rx, w - d[1] * NEAR + rz] }; }
  /** Straight on or right. Left only where the road leaves no other way: a left turn across oncoming cars locks a crossing. */
  next(l) {
    const [i, j] = l.b, k = directions.findIndex(d => d[0] === l.d[0] && d[1] === l.d[1]);
    const ahead = directions[k], right = directions[(k + 1) % 4], left = directions[(k + 3) % 4];
    const back = directions[(k + 2) % 4];
    const straight = this.connected(i, j, i + ahead[0], j + ahead[1]);
    const turn = this.connected(i, j, i + right[0], j + right[1]);
    if (turn && (!straight || this.rnd() < .38)) return this.lane(l.b, right);
    if (straight) return this.lane(l.b, ahead);
    if (this.connected(i, j, i + left[0], j + left[1])) return this.lane(l.b, left);
    if (this.connected(i, j, i + back[0], j + back[1])) return this.lane(l.b, back);
    return null;
  }
  put(path, lane, transit) {
    const { from, to } = lane, count = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 2.5);
    for (let i = 0; i <= count; i++) {
      const x = from[0] + (to[0] - from[0]) * i / count, z = from[1] + (to[1] - from[1]) * i / count;
      path.push([x, transit ? transit.curb(lane, x, z) : z, 0, i === count ? lane : null]);
    }
  }
  bend(p, l, m) { const same = l.d[0] === m.d[0] && l.d[1] === m.d[1], A = l.to, C = m.from, B = same ? [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2] : l.d[0] ? [C[0], A[1]] : [A[0], C[1]]; for (let k = 1; k < 9; k++) { const t = k / 9, u = 1 - t; p.push([A[0] * u * u + B[0] * 2 * u * t + C[0] * t * t, A[1] * u * u + B[1] * 2 * u * t + C[1] * t * t, same ? 0 : 5.2, null]); } }

  async add(kind, i, j, d, along = .5) { if (!this.connected(i, j, i + d[0], j + d[1])) return; const l = this.lane([i, j], d), x = l.from[0] + (l.to[0] - l.from[0]) * along, z = l.from[1] + (l.to[1] - l.from[1]) * along, car = await this.garage.add(kind, x, z, Math.atan2(d[0], d[1])); if (!car) return; const path = []; this.put(path, l); const D = car.ai = { car, path, last: l, k: 0, cruise: 8.5 + this.rnd() * 3.5, stuck: 0 }; while (D.k < path.length - 1 && (path[D.k][0] - x) * d[0] + (path[D.k][1] - z) * d[1] < 2) D.k++; car.driven = true; car.body.wakeUp(); this.drivers.push(D); }

  // Sample once per physics step, shared by all drivers. Discard teleports
  // when a walker is recycled or first enters simulation range.
  sampleWalkers(dt) {
    if (!this.crowd) return;
    for (const w of this.crowd.list) {
      const p = w.p;
      const vx = (p.x - w.roadX) / dt, vz = (p.z - w.roadZ) / dt;
      const active = !p.hidden && !p.off && !w.p.aboard && !(w.down > 0);
      const moving = active && w.roadActive && vx*vx + vz*vz <= 100;
      w.roadVX = moving ? vx : 0;
      w.roadVZ = moving ? vz : 0;
      w.roadX = p.x;
      w.roadZ = p.z;
      w.roadActive = active;
    }
  }
  step(dt) { this.sampleWalkers(dt); this.t += dt; let n = 0; for (const D of this.drivers) { const c = D.car; if (c.ai !== D) continue; const off = !D.transit && n++ >= (this.limit ?? 1e9); if (off !== !!c.off) { c.off = off; c.body.setEnabled(!off); if (!off) this.again(D); } if (off) continue; const r = c.body.rotation(), p = c.body.translation(), yaw = Math.atan2(2 * (r.x * r.z + r.w * r.y), 1 - 2 * (r.x * r.x + r.y * r.y)), fx = Math.sin(yaw), fz = Math.cos(yaw), v = Math.max(0, c.v), P = D.path;
      if (D.revision !== this.roads.revision) {
        D.revision = this.roads.revision;
        // The first lane end belongs to the current/committed lane. Replace
        // subsequent choices using the live graph before taking another turn.
        for (let k = D.k; k < P.length; k++) {
          if (!P[k][3]) continue;
          D.last = P[k][3];
          P.length = k + 1;
          break;
        }
      }
      let deadEnd = false;
      while (P.length - D.k < 26) {
        const next = D.transit ? D.transit.next(D.last) : this.next(D.last);
        if (!next) { deadEnd = true; break; }
        this.bend(P, D.last, next);
        this.put(P, next, D.transit);
        D.last = next;
      }
      if (D.k > 60) { P.splice(0, 50); D.k -= 50; }
      while (D.k < P.length - 2 && (P[D.k][0] - p.x) * fx + (P[D.k][1] - p.z) * fz < .5 + v * .1 && Math.hypot(P[D.k][0] - p.x, P[D.k][1] - p.z) < 14) D.k++;
      // aim at a point ahead on the path
      let q = D.k, ahead = Math.hypot(P[q][0] - p.x, P[q][1] - p.z); const reach = 3.2 + c.length * .35 + v * .42; while (q < P.length - 1 && ahead < reach) { ahead += Math.hypot(P[q + 1][0] - P[q][0], P[q + 1][1] - P[q][1]); q++; } const tx = P[q][0] - p.x, tz = P[q][1] - p.z, far = Math.hypot(tx, tz) || 1, side = (tx * fz - tz * fx) / far, want = Math.atan(2 * c.base * side / far * 1.05), wide = Math.min(.62, Math.atan(c.base * c.n.grip * 9.81 * .95 / Math.max(9, v * v)) + .035); c.turn = Math.max(-1, Math.min(1, want / wide));
      // how fast: slower into bends, stop at red, keep a gap
      let goal = D.cruise, d = 0; for (let k = D.k; k < Math.min(P.length - 1, D.k + 16); k++) { d += k === D.k ? Math.hypot(P[k][0] - p.x, P[k][1] - p.z) : Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (P[k][2]) goal = Math.min(goal, Math.sqrt(P[k][2] ** 2 + 2 * 2.2 * Math.max(0, d - 2))); if (P[k][3]) { const s = signal(this.t, P[k][3].d[0] !== 0), room = d - c.length / 2 - .4; const full = room < 24 && room > -.5 && this.full(P, k, c); if (s === 0 || full || (s === 1 && room > v * v / 7)) goal = Math.min(goal, room < .5 ? 0 : Math.sqrt(2 * 2.4 * Math.max(0, room - .3))); } }
      if (deadEnd) {
        const end = P[P.length - 1], room = (end[0] - p.x) * fx + (end[1] - p.z) * fz - c.length / 2;
        goal = Math.min(goal, Math.sqrt(4.8 * Math.max(0, room - .3)));
      }
      const look = 6 + v * 1.25 + v * v / 6.4;
      let free = this.free(D, p, look);
      if (this.crowd) for (const w of this.crowd.list) {
        if (!w.roadVX && !w.roadVZ) continue;
        if (Math.abs(w.p.x-p.x) > look + 12 || Math.abs(w.p.z-p.z) > look + 12) continue;
        free = Math.min(free, crossingGap(w.p.x-p.x,w.p.z-p.z,w.roadVX,w.roadVZ,
          fx,fz,Math.max(v,1.5),c.width*.5+.65,c.length*.5));
      }
      if (free < look) goal = Math.min(goal, Math.sqrt(6.4 * Math.max(0, free - 2)));
      goal = this.followSpeed(D, p, q, fx, fz, v, goal);
      if (D.transit) goal = D.transit.limit(dt, p, fx, fz, goal);
      // A queued driver never creeps through another vehicle. Retire a
      // deadlock only after both the old and new positions are out of view.
      D.held = v < .4 && goal < 1 ? (D.held ?? 0) + dt : 0;
      if (!D.transit && D.held > 45) { this.again(D); D.held = 0; continue; }
      const e = goal - v; c.gas = e > .15 ? Math.min(.75, .18 + e * .22) : 0; c.stop = e < -.4 ? Math.min(1, -e * .28) : goal < .3 && v < 1.4 ? .5 : 0; if (goal < .2) c.gas = 0;
      // turned over or stuck for long: start again somewhere the player cannot see
      const up = 1 - 2 * (r.x * r.x + r.z * r.z); D.stuck = (v < .4 && goal > 1) || up < .4 || p.y < -2 ? D.stuck + dt : 0; if (!D.transit && D.stuck > 9) { this.again(D); } } }
  followSpeed(driver, position, lookAhead, fx, fz, speed, goal) {
    // Through a scheduled turn, the body still points across the opposing
    // parking strip. Measure headway along the lane we are actually joining.
    // The swept path test above continues to check obstacles in the bend.
    if (driver.transit && lookAhead > 0) {
      const a = driver.path[lookAhead - 1], b = driver.path[lookAhead];
      const x = b[0] - a[0], z = b[1] - a[1], d = Math.hypot(x, z);
      if (d > .05) { fx = x / d; fz = z / d; }
    }
    return followingSpeed(driver.car, this.garage.cars, position.x, position.z, fx, fz, speed, goal);
  }
  /** Free metres along the path this driver is about to take: cars, people on the road and heavy things, each only if it stands in the strip the car will cover. */
  free(D, p, look) { const c = D.car, P = D.path, half = c.width / 2, nose = c.length / 2, reach = look + nose + 4, L = this.near ??= []; L.length = 0; const add = (x, z, r, own) => { if (Math.abs(x - p.x) < reach && Math.abs(z - p.z) < reach) L.push(x, z, r, own); };
    for (const o of this.garage.cars) { if (o === c || o.off) continue; const q = o.body.translation(); if (Math.abs(q.x - p.x) > reach + 6 || Math.abs(q.z - p.z) > reach + 6) continue; const e = o.length / 2 - o.width * .42, r = o.width / 2, f = o.fwd; add(q.x, q.z, r, 0); add(q.x + f.x * e, q.z + f.z * e, r, 0); add(q.x - f.x * e, q.z - f.z * e, r, 0); if (o.length > 7) { add(q.x + f.x * e / 2, q.z + f.z * e / 2, r, 0); add(q.x - f.x * e / 2, q.z - f.z * e / 2, r, 0); } }
    if (this.crowd) for (const w of this.crowd.list) if (!w.p.hidden && !w.p.off && !w.p.aboard && (w.p.y < .1 || w.down > 0)) add(w.p.x, w.p.z, .45, 1); if (this.walker && !this.walker.car && this.walker.me) add(this.walker.me.x, this.walker.me.z, .5, 1); if (this.things) for (const h of this.things) { if (h.piece.body < 15) continue; const t = h.body.translation(); if (Math.abs(t.x - p.x) < reach && Math.abs(t.z - p.z) < reach) add(t.x, t.z, Math.max(h.piece.size.x, h.piece.size.z) * h.scale * .45, 0); }
    let best = look, x = p.x, z = p.z, s = 0; const fx = c.fwd.x, fz = c.fwd.z; for (let k = D.k; k < P.length && s < look + nose; k++) { const dx = P[k][0] - x, dz = P[k][1] - z, l = Math.hypot(dx, dz); if (l < .05) continue; const ux = dx / l, uz = dz / l; for (let i = 0; i < L.length; i += 4) { const rx = L[i] - x, rz = L[i + 1] - z, t = rx * ux + rz * uz; if (t < 0 || t > l + .2) continue; if ((L[i] - p.x) * fx + (L[i + 1] - p.z) * fz < nose * .5) continue; const side = Math.abs(rx * uz - rz * ux); if (side > half + L[i + 2] + (L[i + 3] ? .5 : .12)) continue; const gap = s + t - nose - L[i + 2]; if (gap < best) best = Math.max(0, gap); } x = P[k][0]; z = P[k][1]; s += l; } return best; }
  /** is there a car standing just behind the crossing, in the lane we want? */
  full(P, k, me) {
    const exit = P[k + 9], next = P[k + 10];
    if (!next) return true;
    const fx = Math.sign(next[0] - exit[0]), fz = Math.sign(next[1] - exit[1]);
    for (const c of this.garage.cars) {
      if (c === me || c.off) continue;
      const dx = c.pos.x - exit[0], dz = c.pos.z - exit[1];
      if (Math.abs(dx * fz - dz * fx) > (me.width + c.width) / 2 + .12) continue;
      const t = dx * fx + dz * fz;
      if (t > -c.length / 2 && t < me.length + c.length / 2 + 2) return true;
    }
    return false;
  }
  again(D) { const me = this.garage.eye; if (me && Math.hypot(me.x - D.car.pos.x, me.z - D.car.pos.z) < 70) return; for (let n = 0; n < 12; n++) { const i = Math.floor(this.rnd() * lay.X.length), j = Math.floor(this.rnd() * lay.Z.length), o = directions.filter(([x, z]) => this.connected(i, j, i + x, j + z)); if (!o.length) continue; const d = o[Math.floor(this.rnd() * o.length)], l = this.lane([i, j], d), x = (l.from[0] + l.to[0]) / 2, z = (l.from[1] + l.to[1]) / 2; if (me && Math.hypot(me.x - x, me.z - z) < 70) continue; if (this.garage.cars.some((c) => c !== D.car && Math.hypot(c.pos.x - x, c.pos.z - z) < (c.driven ? 13 : 2.4))) continue; D.path = []; this.put(D.path, l); D.last = l; D.k = 0; while (D.k < D.path.length - 1 && (D.path[D.k][0] - x) * d[0] + (D.path[D.k][1] - z) * d[1] < 2) D.k++; D.car.move(x, .05, z, Math.atan2(d[0], d[1])); D.stuck = 0; return; } D.stuck = 0; }
}

/** Cars at the kerb, facing the way their lane goes, with gaps. */
export async function park(garage, kinds, seed = 5, share = .42, bus = false) { let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, off = H - 1.22, jobs = []; const line = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, rx = -uz * off, rz = ux * off; for (let d = NEAR + 5; d < L - NEAR - 5; d += 6.1) if (rnd() < share) { const k = kinds[Math.floor(rnd() * kinds.length)]; const x = x0 + ux * d + rx, z = z0 + uz * d + rz, yaw = Math.atan2(ux, uz) + (rnd() - .5) * .03;
      let reserved = false;
      if (bus) {
        const [home, work] = harborStops;
        // The long bus needs the inside curb clear between its stops, including
        // the space it sweeps while straightening after each right turn.
        const side = ((uz < 0 && x0 === lay.X[work.i]) || (uz > 0 && x0 === lay.X[home.i])) &&
          z > lay.Z[work.j] && z < lay.Z[home.j];
        const frontage = ((ux < 0 && z0 === lay.Z[home.j]) || (ux > 0 && z0 === lay.Z[work.j])) &&
          x > lay.X[work.i] && x < lay.X[home.i];
        reserved = frontage || side;
      }
      const job = garage.add(k, x, z, yaw);
      jobs.push(reserved ? job.then(car => { if (car) car.harborBay = true; return car; }) : job); } };
  const { X, Z } = lay; for (const z of Z) for (let i = 0; i < X.length - 1; i++) { if (!(z === Z[1] && i === 1)) line(X[i], z, X[i + 1], z); line(X[i + 1], z, X[i], z); } for (const x of X) for (let j = 0; j < Z.length - 1; j++) { line(x, Z[j], x, Z[j + 1]); line(x, Z[j + 1], x, Z[j]); } await Promise.all(jobs); }
