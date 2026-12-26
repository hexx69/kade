// The Rapier world, copied and trimmed from the city's src/world/physics.ts and player.ts.
import RAPIER from "@dimforge/rapier3d-compat";
import movement from "./data/movement.json" with { type: "json" };
import { wedge, type Solid } from "./area.ts";
import town from "./data/town.json" with { type: "json" };
import { hullSection, hullVolume } from "./town/hull.ts";
import type { P } from "./town/shape.ts";
import { SEA, floatClearance, floatOn } from "./swell.ts";
import { STEP } from "./loop.ts";
export { RAPIER };
export type Collider = RAPIER.Collider;
export type V = { x: number; y: number; z: number };
export const v = (x = 0, y = 0, z = 0): V => ({ x, y, z });
export const set = (a: V, x: number, y: number, z: number) => { a.x = x; a.y = y; a.z = z; return a; };
export const copy = (a: V, b: V) => set(a, b.x, b.y, b.z);
/** Camera and ledge rays ask only about the level, never about the heroes. */
const CAMERA = RAPIER.QueryFilterFlags.ONLY_FIXED;
export const LEVEL = CAMERA | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
/** What stops a body: the level and the other hero, who is a kinematic capsule. */
export const BODIES = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export async function makePhysics(list: Solid[], harbour = false) {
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
  const decks: {
    at: number[]; body: RAPIER.RigidBody; width: number; length: number; sine: number; cosine: number;
    rim: number; hullWidth: number; hullLength: number;
  }[] = [];
  const deckHandles = new Set<number>();
  if (harbour) {
    for (const boat of town.boats) {
      // An open gunwale must block the lens even when a swimmer passes inside the boat's outline.
      // A stationary envelope protects the segment between two eye positions while the hull rocks.
      const clearance = boat.at[1] <= SEA + .3 ? floatClearance(boat.length) : 0;
      const hull = RAPIER.ColliderDesc.convexHull(hullVolume({ ...boat, at: boat.at as P }, clearance));
      if (hull) world.createCollider(hull.setSensor(true), fixed);
      if (boat.deck) {
        const deck = hullSection(0, boat.length, .5), halfYaw = boat.yaw / 2;
        const width = deck.wide * .78, length = boat.length * .29;
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        const boards = world.createCollider(RAPIER.ColliderDesc.cuboid(width, .065, length)
          .setTranslation(0, deck.up - .065, 0)
          .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }), body);
        material.set(boards.handle, "wood");
        deckHandles.add(boards.handle);
        const rim = boat.at[1] + hullSection(1, boat.length, 1).up + .09 + clearance;
        const hullWidth = hullSection(0, boat.length, 1).wide + .06 + Math.min(.09, clearance);
        decks.push({
          at: boat.at, body, width, length, sine: Math.sin(boat.yaw), cosine: Math.cos(boat.yaw),
          rim, hullWidth, hullLength: boat.length / 2,
        });
      }
    }
    for (const { from, to } of town.breakwater) {
      const dx = to[0] - from[0], dz = to[2] - from[2], halfYaw = Math.atan2(dx, dz) / 2;
      world.createCollider(RAPIER.ColliderDesc.cuboid(.92, 1.25, Math.hypot(dx, dz) / 2 + .04)
        .setTranslation((from[0] + to[0]) / 2, -.775, (from[2] + to[2]) / 2)
        .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }).setSensor(true), fixed);
    }
  }
  const ray = new RAPIER.Ray(v(), v()), still = { x: 0, y: 0, z: 0, w: 1 };
  let ball: RAPIER.Ball | undefined;
  const floatAt = v(), rotation = { x: 0, y: 0, z: 0, w: 1 };
  const tide = (seconds: number) => {
    for (const { at, body } of decks) {
      floatOn(floatAt, rotation, at[0], at[1], at[2], seconds);
      body.setTranslation(floatAt, false); body.setRotation(rotation, false);
    }
  };
  const sandOnly = (collider: RAPIER.Collider) => material.get(collider.handle) === "beach";
  const waterbed = (collider: RAPIER.Collider) => !deckHandles.has(collider.handle);
  tide(0);
  return {
    world, tide,
    /** Direction to the nearest open water if there are planks above the swimmer. */
    deckEdge(out: V, x: number, z: number, radius: number) {
      for (const deck of decks) {
        const dx = x - deck.at[0], dz = z - deck.at[2];
        const side = dx * deck.cosine - dz * deck.sine, along = dx * deck.sine + dz * deck.cosine;
        const sideRoom = deck.width + radius + .06 - Math.abs(side);
        const endRoom = deck.length + radius + .06 - Math.abs(along);
        if (sideRoom <= 0 || endRoom <= 0) continue;
        if (sideRoom < endRoom) {
          const sign = side >= 0 ? 1 : -1;
          set(out, sign * deck.cosine, 0, -sign * deck.sine);
        } else {
          const sign = along >= 0 ? 1 : -1;
          set(out, sign * deck.sine, 0, sign * deck.cosine);
        }
        return true;
      }
      return false;
    },
    seabed(x: number, y: number, z: number, far: number) {
      set(ray.origin as V, x, y, z); set(ray.dir as V, 0, -1, 0);
      return world.castRay(ray, far, true, LEVEL, undefined, undefined, undefined, sandOnly)?.timeOfImpact ?? far;
    },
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
    waterDepth(x: number, y: number, z: number, far: number) {
      set(ray.origin as V, x, y, z); set(ray.dir as V, 0, -1, 0);
      return world.castRay(ray, far, true, LEVEL, undefined, undefined, undefined, waterbed)?.timeOfImpact ?? far;
    },
    groundMaterial(x: number, y: number, z: number) {
      set(ray.origin as V, x, y + .35, z); set(ray.dir as V, 0, -1, 0);
      const hit = world.castRay(ray, .85, true, LEVEL);
      return hit ? material.get(hit.collider.handle) : undefined;
    },
    /** The camera pivot must stand clear of the swept hull when following someone on deck. */
    deckRim(x: number, y: number, z: number) {
      for (const deck of decks) {
        if (Math.abs(y - deck.at[1]) > 1) continue;
        const dx = x - deck.at[0], dz = z - deck.at[2];
        const side = dx * deck.cosine - dz * deck.sine, along = dx * deck.sine + dz * deck.cosine;
        if (Math.abs(side) <= deck.width + .3 && Math.abs(along) <= deck.length + .3) return deck.rim;
      }
      return -Infinity;
    },
    /** At the eye's current height, find the nearest open side of the hull's footprint. */
    skirtDeck(out: V, at: V, radius: number) {
      for (const deck of decks) {
        if (Math.abs(at.y - deck.at[1]) > 2) continue;
        const dx = at.x - deck.at[0], dz = at.z - deck.at[2];
        const side = dx * deck.cosine - dz * deck.sine, along = dx * deck.sine + dz * deck.cosine;
        const sideRoom = deck.hullWidth + radius + .08 - Math.abs(side);
        const endRoom = deck.hullLength + radius + .08 - Math.abs(along);
        if (sideRoom <= 0 || endRoom <= 0) continue;
        if (sideRoom < endRoom) {
          const move = sideRoom * (side >= 0 ? 1 : -1);
          set(out, at.x + move * deck.cosine, at.y, at.z - move * deck.sine);
        } else {
          const move = endRoom * (along >= 0 ? 1 : -1);
          set(out, at.x + move * deck.sine, at.y, at.z + move * deck.cosine);
        }
        return true;
      }
      return false;
    },
    /** How far a ball gets before touching the level. */
    sweep(from: V, dir: V, far: number, ball: InstanceType<typeof RAPIER.Ball>) {
      const hit = world.castShape(from, still, dir, ball, 0, far, true, CAMERA);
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
    free(at: V, radius: number, camera = false) {
      ball ??= new RAPIER.Ball(radius);
      ball.radius = radius;
      return !world.intersectionWithShape(at, still, ball, camera ? CAMERA : LEVEL);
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

export const SEABED = -8.2;
const shelf = [.35, .7, 1, 2, 3.2, 4.6, 6.3, 8.2, 10.5, 13.5, 17.5, 24, 34, 52, 85, 145];
function across(start: number, end: number, segments: number) {
  return [...shelf.map(n => start - n).reverse(),
    ...Array.from({ length: segments + 1 }, (_, i) => start + (end - start) * i / segments),
    ...shelf.map(n => end + n)];
}

/** Extend the beach into the shelf with the same indexed triangles in the camera and in the physics world. */
export function beachSurface(x: number, y: number, z: number, w: number, h: number, d: number) {
  const left = x - w / 2, right = x + w / 2, top = z + d;
  const xs = across(left, right, 42), zs = across(z, top, 26);
  const columns = xs.length, rows = zs.length;
  const vertices = new Float32Array(columns * rows * 3);
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let k = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const a = j * columns + i, px = xs[i], pz = zs[j];
    const bx = Math.max(left, Math.min(right, px)), bz = Math.max(z, Math.min(top, pz));
    const beach = beachHeight(left, right, z, top, y, y + h, bx, bz);
    const away = Math.hypot(px - bx, pz - bz);
    const seaward = Math.max(0, z - pz) / Math.max(.001, away);
    const margin = 10 - 6.8 * seaward + Math.sin(px * .39 + pz * .26) * 1.1;
    const blend = smooth(away / margin);
    // Low ripples on the transitional shelf; the landing lies on an even stone bed.
    const relief = .19 * Math.sin(px * .91 + pz * .47) * Math.cos(pz * .73) * blend * (1 - blend) * 4;
    vertices.set([px, beach + (SEABED - beach) * blend + relief, pz], a * 3);
    if (i === columns - 1 || j === rows - 1) continue;
    const b = a + columns;
    indices.set([a, b, a + 1, b, b + 1, a + 1], k); k += 6;
  }
  return { vertices, indices };
}
