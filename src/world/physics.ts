// @ts-nocheck
// One physics world for everything: ground, walls, loose things, cars, the walker. Steps at a fixed 60 per second;
// what is drawn lies between the last two steps, so movement stays smooth at any frame rate.
import RAPIER from "@dimforge/rapier3d-compat";
export { RAPIER };

export const HZ = 60, STEP = 1 / HZ;
export class Physics {
  static async make() { await RAPIER.init(); return new Physics(); }
  constructor() { this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = STEP; this.left = 0; this.blend = 0; this.before = []; this.after = []; this.moving = new Set(); this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()); }

  /** A thing that never moves: middle, half sizes, turn about y. */
  box(x, y, z, hx, hy, hz, ry = 0, grip = 1) { return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }).setFriction(grip), this.fixed); }
  /** Wheel-radius chamfer around a raised slab. The visible kerbstone stays square. */
  pavement(x, z, width, depth, height, outline) {
    // Rapier's hull simplification can flatten a city-block-sized shape this thin.
    const points = outline.filter((p, i) => {
      const previous = outline[(i + outline.length - 1) % outline.length];
      return Math.hypot(p.x - previous.x, p.y - previous.y) > .0001;
    });
    // Keep a short vertical toe so both front tyres can gain a little height before loading the bevel.
    const bevel = height * 4 / 3, toe = height * 7 / 15;
    const vertices = new Float32Array(points.length * 9), faces = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i], px = p.x - width / 2, pz = depth / 2 - p.y;
      const fx = px * (1 + bevel / width), fz = pz * (1 + bevel / depth);
      vertices.set([fx, 0, fz, fx, toe, fz,
        px * (1 - bevel / width), height, pz * (1 - bevel / depth)], i * 9);
      const a = i * 3, b = (i + 1) % points.length * 3;
      faces.push(a, b, b + 1, a, b + 1, a + 1, a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
      if (i > 0 && i < points.length - 1) faces.push(2, a + 2, b + 2);
    }
    return this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, new Uint32Array(faces), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setTranslation(x, 0, z).setFriction(1), this.fixed);
  }
  /** A thing that can be knocked over. It sleeps until something touches it. */
  loose(x, y, z, ry, hx, hy, hz, kg, round = false) {
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + hy, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }).setSleeping(true).setAngularDamping(.6).setLinearDamping(.1).setCcdEnabled(kg < 20));
    this.world.createCollider((round ? RAPIER.ColliderDesc.cylinder(hy, Math.max(hx, hz)) : RAPIER.ColliderDesc.cuboid(hx, hy, hz)).setMass(kg).setFriction(.7).setRestitution(.12), b); return b; }
  /** Remember where a body was, so that drawing can blend. */
  track(body) { const s = { body, a: { p: { ...body.translation() }, q: { ...body.rotation() } }, b: { p: { ...body.translation() }, q: { ...body.rotation() } } }; this.moving.add(s); return s; }
  step(dt) {
    this.left = Math.min(this.left + dt, STEP * 4); let n = 0;
    while (this.left >= STEP) { this.left -= STEP; n++; for (const f of this.before) f(STEP); this.world.step(this.events); for (const s of this.moving) { if (s.body.isSleeping() && s.still) continue; s.still = s.body.isSleeping(); const p = s.a.p, q = s.a.q; s.a.p = s.b.p; s.a.q = s.b.q; const t = s.body.translation(), r = s.body.rotation(); p.x = t.x; p.y = t.y; p.z = t.z; q.x = r.x; q.y = r.y; q.z = r.z; q.w = r.w; s.b.p = p; s.b.q = q; } for (const f of this.after) f(STEP); }
    this.blend = this.left / STEP; return n;
  }
  /** Where to draw a tracked body now. */
  pose(s, pos, quat) { const k = this.blend, a = s.a, b = s.b; pos.set(a.p.x + (b.p.x - a.p.x) * k, a.p.y + (b.p.y - a.p.y) * k, a.p.z + (b.p.z - a.p.z) * k); const d = a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z + a.q.w * b.q.w < 0 ? -1 : 1; quat.set(a.q.x + (b.q.x * d - a.q.x) * k, a.q.y + (b.q.y * d - a.q.y) * k, a.q.z + (b.q.z * d - a.q.z) * k, a.q.w + (b.q.w * d - a.q.w) * k).normalize(); }
  ray(x, y, z, dx, dy, dz, far, not, soft = false) { this.r ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }); const r = this.r; r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz; const h = this.world.castRay(r, far, true, soft === 2 ? RAPIER.QueryFilterFlags.EXCLUDE_FIXED : soft ? undefined : RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, not); return h ? h.timeOfImpact ?? h.toi : far; }

  cameraSweep(origin, direction, distance, ignore, stopAtPenetration = true) {
    this.lensShape ??= new RAPIER.Ball(.30);
    this.lensRotation ??= { x: 0, y: 0, z: 0, w: 1 };
    const hit = this.world.castShape(origin, this.lensRotation, direction, this.lensShape, .04, distance, stopAtPenetration,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, ignore);
    return hit?.time_of_impact ?? distance;
  }
}
