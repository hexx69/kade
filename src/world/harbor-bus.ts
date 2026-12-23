// @ts-nocheck
// The line runs clockwise around the shop block. Stops are in the parking strip.
export function harborLine({ X, Z }, road) {
  const half = road / 2;
  return [
    { name: "Waterfront Drive", i: 3, j: 2, dx: -1, dz: 0,
      x: X[2] + 33.4, shelterX: X[2] + 30, z: Z[2] - half - 1.5, laneZ: Z[2] - half + 1.71 },
    { name: "Orchard Grocery", i: 2, j: 1, dx: 1, dz: 0,
      x: X[2] + 64.5, shelterX: X[2] + 69, z: Z[1] + half + 1.5, laneZ: Z[1] + half - 1.71 },
  ];
}

const doorway = 4.55;
const stopOffset = stop => stop.x - stop.dx * doorway;

export class HarborBus {
  static async create(traffic, stops) {
    const stop = stops[0];
    const lane = traffic.lane([stop.i, stop.j], [stop.dx, stop.dz]);
    const x = stopOffset(stop), z = stop.laneZ;
    const car = await traffic.garage.add("bus", x, z, -Math.PI / 2);
    if (!car) return null;
    const line = new HarborBus(traffic, stops, car);
    const path = [];
    traffic.put(path, lane, line);
    let k = 0;
    while (k < path.length - 1 && path[k][0] > x) k++;
    const driver = car.ai = { car, path, last: lane, k, cruise: 7, stuck: 0, transit: line };
    car.driven = true;
    traffic.drivers.push(driver);
    return line;
  }

  dock = -1;
  destination = 0;
  dwell = 0;
  first = true;
  clear = false;
  constructor(traffic, stops, car) {
    Object.assign(this, { traffic, stops, car });
    // Precompute the loop where the city road graph has the matching links.
    const { i, j } = stops[0];
    this.loop = [
      traffic.lane([i, j], [-1, 0]), traffic.lane([i - 1, j], [0, -1]),
      traffic.lane([i - 1, j - 1], [1, 0]), traffic.lane([i, j - 1], [0, 1]),
    ];
  }

  next(lane) {
    const index = this.loop.findIndex(l => l.a[0] === lane.a[0] && l.a[1] === lane.a[1]);
    if (index < 0) return null;
    const next = this.loop[(index + 1) % this.loop.length];
    return this.traffic.passable(next) ? next : null;
  }

  // Join and leave the curb gradually, using the same look-ahead as other drivers.
  curb(lane, x, z) {
    const stop = this.stops[lane.d[0] === -1 ? 0 : 1];
    if (!lane.d[0]) return z;
    const offset = (x - stopOffset(stop)) * stop.dx;
    const t = Math.min(1, Math.max(0, (17 - Math.abs(offset - 3)) / 9));
    return z + (stop.laneZ - z) * t * t * (3 - 2 * t);
  }

  get available() {
    const { car } = this;
    return car.ai?.transit === this && car.driven && !car.off && (!car.damage || car.damage.driver === "drive") && !car.damage?.exploded;
  }

  platform(stop) { return this.available && this.dock === stop && this.clear && this.car.door >= .65; }
  running(hour) { return hour >= 6 && hour < 23 && this.available; }

  // Compare the actual bus entrance against the platform, after the vehicle
  // has braked. A traffic queue or a red signal is never a boarding event.
  limit(dt, p, fx, fz, goal) {
    const c = this.car;
    if (!this.available) {
      this.dock = -1;
      c.door = 0;
      return 0;
    }
    const stop = this.stops[this.destination];
    const gap = (stopOffset(stop) - p.x) * stop.dx;
    const aligned = fx * stop.dx > .97 && Math.abs(fz) < .20 && Math.abs(p.z - stop.laneZ) < .78;
    const stopped = Math.abs(c.v) < .23;
    const docked = aligned && stopped && Math.abs(gap) < 1.3 && p.y > -.35 && p.y < .5;
    c.doorSide = -1;
    if (this.dock >= 0 && !docked) {
      this.dock = -1;
      this.dwell = 0;
    }
    if (this.dock < 0 && docked) {
      this.dock = this.destination;
      this.dwell = this.first ? 40 : 9;
      this.first = false;
    }
    if (this.dock >= 0) {
      // The player or another vehicle may be standing in the door swing.
      this.clear = this.traffic.physics.ray(
        p.x + fx * doorway, p.y + 1.1, p.z + fz * doorway,
        -fz, 0, fx, 3.5, c.body,
      ) > 3.48;
      this.dwell -= dt;
      const open = this.clear && this.dwell > .8;
      c.door = Math.max(0, Math.min(1, (c.door || 0) + (open ? 1 : -1) * dt * 1.6));
      if (this.dwell > 0 || c.door > 0) return 0;
      this.dock = -1;
      this.destination = 1 - this.destination;
    } else {
      this.clear = false;
      c.door = 0;
      if (fx * stop.dx > .9 && Math.abs(stop.laneZ - p.z) < 3.4 && gap < 27 && gap > -2) {
        // Target low rolling speed until the handbrake can hold the dwell.
        return Math.min(goal, gap < .7 && aligned ? 0 : Math.max(.85, Math.sqrt(3.5 * Math.max(0, gap - 1.2))));
      }
      if (aligned && gap <= -2 && gap > -13) this.destination = 1 - this.destination;
    }
    return goal;
  }

  // Front right opening in the existing bus shell. Use the physical pose
  // for contact and the car's interpolated matrix for the seated draw.
  entrance(out) {
    const c = this.car, p = c.body.translation(), r = c.body.rotation();
    const yaw = Math.atan2(2 * (r.x * r.z + r.w * r.y), 1 - 2 * (r.x * r.x + r.y * r.y));
    const fx = Math.sin(yaw), fz = Math.cos(yaw), side = c.width / 2 + .05;
    out.x = p.x + fx * doorway - fz * side;
    out.z = p.z + fz * doorway + fx * side;
    out.y = p.y + .53;
  }

  seated(p) {
    const c = this.car, m = c.matrix.elements, x = -.86, z = c.length * .32 - 2 * 1.26;
    const y = Math.min(.96, c.height - .19 - (p.clip?.crown ?? 1.55));
    p.x = m[12] + m[0] * x + m[4] * y + m[8] * z;
    p.y = m[13] + m[1] * x + m[5] * y + m[9] * z;
    p.z = m[14] + m[2] * x + m[6] * y + m[10] * z;
    p.yaw = c.yaw;
  }
}
