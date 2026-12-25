// Vault and climb, chosen by the height of the ledge in front. Trimmed from the city's player.ts.
import movement from "./data/movement.json" with { type: "json" };
import { v } from "./physics.ts";
import { STEP } from "./loop.ts";
import type { Hero, World } from "./world.ts";

const HEIGHTS = [.35, .7, 1.1, 1.6, 2.2, 3], at = v();
const ease = (k: number) => k * k * (3 - 2 * k), mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Is the whole body free while it moves from (d0, y0) to (d1, y1) along the facing line? */
function clear(w: World, h: Hero, d0: number, y0: number, d1: number, y1: number) {
  const m = h.move, steps = Math.max(1, Math.ceil(Math.hypot(d1 - d0, y1 - y0) / .12));
  for (let i = 0; i <= steps; i++) {
    const d = mix(d0, d1, i / steps);
    at.x = m.x + m.dx * d; at.z = m.z + m.dz * d; at.y = mix(y0, y1, i / steps) + h.height / 2 + .03;
    if (w.physics.blocked(at, h.walker.capsule, h.walker.shape)) return false;
  }
  return true;
}
/** Starts a vault or climb if there is a ledge in reach of the right height; says whether it did. */
export function traverse(w: World, h: Hero, dx: number, dz: number, waterline?: number) {
  const P = w.physics, m = h.move, { x, y, z } = h.pos, far = h.radius + movement.reach;
  let near = far + 1;
  for (const height of HEIGHTS) near = Math.min(near, P.ray(x, y + height, z, dx, 0, dz, far + 1));
  if (near > far) return false;
  const from = y + movement.climbMax + .35;
  const top = (d: number) => from - P.ray(x + dx * d, from, z + dz * d, 0, -1, 0, from - y + 3);
  const high = top(near + .05), rise = high - y;
  if ((waterline !== undefined && (high < waterline || high > waterline + 1.65)) || rise < movement.vaultMin || rise > movement.climbMax) return false;
  const vault = waterline === undefined && rise <= movement.vaultMax;
  let land = near + h.radius + .12, landY = high;
  // A thin low obstacle is cleared; anything deep or tall is stood on.
  if (vault) for (let depth = .2; depth <= 1.01; depth += .2) {
    if (top(near + depth) > high - .4) continue;
    const beyond = near + depth + h.radius + .15, ground = top(beyond);
    if (ground < high - .4 && ground > y - 2.5) { land = beyond; landY = ground; }
    break;
  }
  m.x = x; m.y = y; m.z = z; m.dx = dx; m.dz = dz;
  m.hang = Math.max(0, near - h.radius - .04); m.crest = high + .1; m.land = land; m.landY = landY + .02;
  if (!clear(w, h, 0, y, m.hang, y) || !clear(w, h, m.hang, y, m.hang, m.crest) ||
      !clear(w, h, m.hang, m.crest, land, m.crest) || !clear(w, h, land, m.crest, land, m.landY)) return false;
  m.kind = vault ? "vault" : "climb"; m.t = 0; m.seconds = vault ? movement.vaultSeconds : movement.climbSeconds;
  h.yaw = Math.atan2(dx, dz); h.vel.x = h.vel.y = h.vel.z = 0; h.action = m.kind;
  return true;
}
/** One step along the path: up to the edge, over it, down. */
export function follow(h: Hero) {
  const m = h.move;
  m.t = Math.min(1, m.t + STEP / m.seconds);
  // The short move clears the wall early enough to give the descent its own beat.
  const over = m.kind === "vault" ? .49 : .55, down = m.kind === "vault" ? .72 : .85;
  let d: number, y: number;
  if (m.t < over) { const k = ease(m.t / over); d = m.hang * k; y = mix(m.y, m.crest, k); }
  else if (m.t < down) { d = mix(m.hang, m.land, ease((m.t - over) / (down - over))); y = m.crest; }
  else { const k = (m.t - down) / (1 - down); d = m.land; y = mix(m.crest, m.landY, (m.kind === "vault" ? k ** 1.5 : k * k)); }
  h.pos.x = m.x + m.dx * d; h.pos.y = y; h.pos.z = m.z + m.dz * d;
  const centre = h.walker.body.translation(at);
  centre.x = h.pos.x; centre.y = y + h.height / 2; centre.z = h.pos.z;
  h.walker.body.setTranslation(centre, true); h.walker.body.setNextKinematicTranslation(centre);
  if (m.t >= 1) { m.kind = ""; h.grounded = true; h.action = "idle"; }
}
