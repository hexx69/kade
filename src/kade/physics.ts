// The Rapier world, copied and trimmed from the city's src/world/physics.ts and player.ts.
import RAPIER from "@dimforge/rapier3d-compat";
import movement from "./data/movement.json" with { type: "json" };
import { wedge, type Solid } from "./area.ts";
import { STEP } from "./loop.ts";
export { RAPIER };
export type Collider = RAPIER.Collider;
export type V = { x: number; y: number; z: number };
export const v = (x = 0, y = 0, z = 0): V => ({ x, y, z });
export const set = (a: V, x: number, y: number, z: number) => { a.x = x; a.y = y; a.z = z; return a; };
export const copy = (a: V, b: V) => set(a, b.x, b.y, b.z);
/** Camera and ledge rays ask only about the level, never about the heroes. */
export const LEVEL = RAPIER.QueryFilterFlags.ONLY_FIXED;
/** What stops a body: the level and the other hero, who is a kinematic capsule. */
export const BODIES = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export async function makePhysics(list: Solid[]) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -movement.gravity, z: 0 });
  world.timestep = STEP;
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const material = new Map<number, string>();
  for (const s of list) {
    if (!s.solid) continue;
    if (s.material === "beach") {
      const surface = beachSurface(s.x, s.y - s.hy, s.z - s.hz, s.hx * 2, s.hy * 2, s.hz * 2);
      const collider = world.createCollider(RAPIER.ColliderDesc.trimesh(surface.vertices, surface.indices), fixed);
      material.set(collider.handle, s.material);
      continue;
    }
    const desc = s.shape === "wedge" ? RAPIER.ColliderDesc.convexHull(new Float32Array(wedge(s)))! : RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz);
    const collider = world.createCollider(desc.setTranslation(s.x, s.y, s.z).setRotation({ x: 0, y: Math.sin(s.turn / 2), z: 0, w: Math.cos(s.turn / 2) }), fixed);
    material.set(collider.handle, s.material);
  }
  const ray = new RAPIER.Ray(v(), v()), still = { x: 0, y: 0, z: 0, w: 1 };
  let ball: RAPIER.Ball | undefined;
  return {
    world,
    /** A kinematic capsule and the controller that walks it over steps and slopes. */
    walker(height: number, radius: number, at: V) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + height / 2, at.z));
      const shape = world.createCollider(RAPIER.ColliderDesc.capsule(height / 2 - radius, radius), body);
      const walk = world.createCharacterController(.02);
      walk.enableAutostep(movement.autostep, .15, false);
      walk.enableSnapToGround(movement.snap);
      walk.setMaxSlopeClimbAngle(movement.slope);
      walk.setMinSlopeSlideAngle(movement.slope);
      return { body, shape, walk, capsule: new RAPIER.Capsule(height / 2 - radius, radius) };
    },
    /** Distance to the level along a unit direction, or `far`. A ray that starts inside a wall returns 0. */
    ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) {
      set(ray.origin as V, x, y, z); set(ray.dir as V, dx, dy, dz);
      const hit = world.castRay(ray, far, true, LEVEL);
      return hit ? hit.timeOfImpact : far;
    },
    groundMaterial(x: number, y: number, z: number) {
      set(ray.origin as V, x, y + .35, z); set(ray.dir as V, 0, -1, 0);
      const hit = world.castRay(ray, .85, true, LEVEL);
      return hit ? material.get(hit.collider.handle) : undefined;
    },
    /** How far a ball gets before touching the level. */
    sweep(from: V, dir: V, far: number, ball: InstanceType<typeof RAPIER.Ball>) {
      const hit = world.castShape(from, still, dir, ball, 0, far, true, LEVEL);
      return hit ? hit.time_of_impact : far;
    },
    /** Is the straight line between two points clear of the level and of everyone but `ignore`? */
    sight(from: V, to: V, ignore: Collider) {
      const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, far = Math.hypot(x, y, z);
      if (far < .001) return true;
      copy(ray.origin as V, from); set(ray.dir as V, x / far, y / far, z / far);
      return !world.castRay(ray, far, true, BODIES, undefined, ignore);
    },
    /** Is there room for a ball of this radius, clear of the level? */
    free(at: V, radius: number) {
      ball ??= new RAPIER.Ball(radius);
      ball.radius = radius;
      return !world.intersectionWithShape(at, still, ball, LEVEL);
    },
    /** Is anything where this capsule would stand, apart from its own collider? */
    blocked(at: V, capsule: InstanceType<typeof RAPIER.Capsule>, self: InstanceType<typeof RAPIER.Collider>) {
      return !!world.intersectionWithShape(at, still, capsule, BODIES, undefined, self);
    },
  };
}
export type Physics = Awaited<ReturnType<typeof makePhysics>>;

const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** The beach loses height at its two rocky ends. The plain shoulder still joins the quay flush. */
export function beachHeight(left: number, right: number, foot: number, top: number, low: number, high: number, x: number, z: number) {
  const height = low + (z - foot) / (top - foot) * (high - low);
  const ends = 1 - smooth(Math.min((x - left) / 5.6, (right - x) / 6.6));
  return Math.max(low, height - ends * smooth((top - z) / 2.3) * 1.39);
}

/** Same indexed triangles for the sand people see and for the sand they stand on. */
export function beachSurface(x: number, y: number, z: number, w: number, h: number, d: number) {
  const columns = 42, rows = 26;
  const vertices = new Float32Array((columns + 1) * (rows + 1) * 3);
  const indices = new Uint32Array(columns * rows * 6);
  const left = x - w / 2, right = x + w / 2;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const a = j * (columns + 1) + i, px = left + i * w / columns, pz = z + j * d / rows;
    vertices.set([px, beachHeight(left, right, z, z + d, y, y + h, px, pz), pz], a * 3);
    if (i === columns || j === rows) continue;
    const b = a + columns + 1;
    indices.set([a, b, a + 1, a + 1, b, b + 1], (j * columns + i) * 6);
  }
  return { vertices, indices };
}
