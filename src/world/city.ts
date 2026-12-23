// @ts-nocheck
// The city as a plan plus rules. Change the plan and the rules fill it: buildings, yards, fences, trees, street things, signals.
// x runs east, z runs south. South of the last street lies the promenade, then the river.
import * as THREE from "three/webgpu";
import { float, vec3, mix, smoothstep, positionLocal, uniform, instanceIndex, attribute, uv, step } from "three/tsl";
import { RAPIER } from "./physics.ts";
import { roadSurface, pavementSurface, kerbSurface } from "./street-ground.ts";
import { shopFittings } from "./shop-fittings.ts";
import { harborLine } from "./harbor-bus.ts";

export const plan = {
  seed: 11, road: 11.4, walk: 4.4, kerb: .15, corner: 4.2,
  columns: [92, 104, 92], rows: [66, 66],
  // one letter per block: S shops and homes, P park, D downtown, G shops with the garage yard on its south-west corner
  blocks: ["SPD", "GSS"],
};
export const lay = (() => { // turn sizes into places; the middle of the map is 0, 0
  const { columns, rows, road } = plan, W = columns.reduce((a, b) => a + b, 0) + road * (columns.length + 1), D = rows.reduce((a, b) => a + b, 0) + road * (rows.length + 1), X = [], Z = [], blocks = []; let x = -W / 2; for (let i = 0; i <= columns.length; i++) { X.push(x + road / 2); x += road + (columns[i] ?? 0); } let z = -D / 2; for (let j = 0; j <= rows.length; j++) { Z.push(z + road / 2); z += road + (rows[j] ?? 0); }
  rows.forEach((_, j) => columns.forEach((_, i) => blocks.push({ i, j, kind: plan.blocks[j][i], x0: X[i] + road / 2, x1: X[i + 1] - road / 2, z0: Z[j] + road / 2, z1: Z[j + 1] - road / 2 }))); return { X, Z, W, D, blocks }; })();

export const harborStops = harborLine(lay, plan.road);

// Downtown's south-facing civic building shares its frontage with the release point.
const civic = lay.blocks.find(b => b.kind === "D");
export const station = { x:civic.x0 + plan.walk + 18, z:civic.z1 - plan.walk - 1.5 };
/** Where the ground ends and the river begins, and the lake in the park. */
export const QUAY = lay.D / 2 + 13.2, RIVER = -1.9, lakes = lay.blocks.filter((b) => b.kind === "P").map((b) => ({ x: (b.x0 + b.x1) / 2 + 4, z: (b.z0 + b.z1) / 2 + 1, rx: 25, rz: 13.5 })), shore = (t) => 1 + .16 * Math.sin(t * 2 + 1) + .09 * Math.sin(t * 3 + 4) + .05 * Math.sin(t * 5);
const dry = { depth: 0, level: 0, river: false }, wet = { depth: 0, level: 0, river: false };
/** Water at this place: depth in metres (0 on land), height of its surface. The result is reused. */
export function waterAt(x, z) { if (z > QUAY + .1) { wet.river = true; wet.level = RIVER; wet.depth = 8; return wet; } for (const l of lakes) { const dx = (x - l.x) / l.rx, dz = (z - l.z) / l.rz, d = .985 - Math.hypot(dx, dz) / shore(Math.atan2(dz, dx)); if (d > 0) { wet.river = false; wet.level = plan.kerb; wet.depth = Math.min(2, d * 9); return wet; } } return dry; }

export function footSurface(x, y, z) {
  if (waterAt(x, z).depth > 0) return "wet";
  if (z >= lay.D / 2) return "pavement";
  if (y < plan.kerb * .5) return "asphalt";
  for (const b of lay.blocks) {
    const w = plan.walk;
    if (b.kind !== "P" || x <= b.x0 + w || x >= b.x1 - w || z <= b.z0 + w || z >= b.z1 - w) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const dx = (x - cx - 4) / 25, dz = (z - cz - 1) / 13.5;
    const radius = Math.hypot(dx, dz) / shore(Math.atan2(dz, dx));
    if ((radius >= 1.13 && radius <= 1.26) || (Math.abs(x - cx) < 1.6 && (z < cz - 14.85 || z > cz + 16.2))) return "gravel";
    return radius > 1.03 ? "grass" : "pavement";
  }
  return "pavement";
}

export async function build({ scene, kit, S, physics }) {
  let seed = plan.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)], ran = (a, b) => a + (b - a) * rnd(), { road, walk, kerb, corner } = plan, { X, Z, W, D, blocks } = lay, H = road / 2, x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, OUT = 26;
  const flat = (a, b, c, d, y, m, cast) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(b - a, d - c).rotateX(-Math.PI / 2), m); o.position.set((a + b) / 2, y, (c + d) / 2); o.receiveShadow = true; scene.add(o); return o; };
  const mats = { road: roadSurface(S, X, Z, H), walk: pavementSurface(S, X, Z, H), kerb: kerbSurface(S, X, Z, H), yard: S.floor("concrete_floor_damaged_01", 5, { gain: .7, stain: .4 }), grass: S.floor("leafy_grass", 3, { gain: .8, patchy: .5, tint: [.62, .95, .42] }), path: S.floor("gravel_floor_02", 2.4, { gain: 1 }), quay: S.floor("concrete_pavement_03", 2.2, { gain: 1 }) };

  // ---- ground: one road bed, raised blocks with round corners on top
  flat(x0 - OUT, x1 + OUT, z0 - OUT, z1, 0, mats.road); physics.box(0, -.5, (z0 - 80 + QUAY) / 2, W / 2 + 80, .5, (QUAY - z0 + 80) / 2); physics.box(0, -4, QUAY - .5, W / 2 + 80, 4, .5); // ground, and the quay wall down into the river
  const slab = (a, b, c, d, r, top, inner) => { const s = new THREE.Shape(), w = b - a, h = d - c; s.moveTo(r, 0); s.lineTo(w - r, 0); s.absarc(w - r, r, r, -Math.PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2); s.lineTo(r, h); s.absarc(r, h - r, r, Math.PI / 2, Math.PI); s.lineTo(0, r); s.absarc(r, r, r, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: kerb - .02, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(a, 0, d), o = new THREE.Mesh(g, mats.kerb); o.receiveShadow = true; scene.add(o);
    const e = .17, outline = s.getPoints(8), q = new THREE.Shape(outline.map((p) => new THREE.Vector2((p.x - w / 2) * (1 - 2 * e / w) + w / 2, (p.y - h / 2) * (1 - 2 * e / h) + h / 2))), t = new THREE.Mesh(new THREE.ShapeGeometry(q).rotateX(-Math.PI / 2).translate(a, kerb + .004, d), top);
    t.receiveShadow = true; scene.add(t); physics.pavement((a + b) / 2, (c + d) / 2, w, h, kerb, outline); };
  for (const b of blocks) slab(b.x0, b.x1, b.z0, b.z1, corner, mats.walk);
  slab(x0 - OUT, x1 + OUT, z0 - OUT, z0, .1, mats.walk); slab(x0 - OUT, x0, z0 + .0, z1, .1, mats.walk); slab(x1, x1 + OUT, z0, z1, .1, mats.walk);

  // ---- buildings along one line: from a to b on a wall that faces dir
  const { pieces } = await import("./kit.ts"), tagged = (t) => Object.keys(pieces).filter((n) => pieces[n].tags?.split(" ").includes(t)), used = [], jobs = []; await Promise.all(["shop", "home", "corner", "big", "tower", "ruin"].flatMap(tagged).map((n) => kit.load(n)));
  const face = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }, stand = (n, at, line, dir, y = kerb) => { const alongX = dir === "s" || dir === "n"; jobs.push(kit.place(n, alongX ? at : line, alongX ? line : at, face[dir], y)); used.push([n, at, line, dir]); };
  const holes = []; // gaps between houses, each becomes an alley: [from, to, line, dir]
  function row(a, b, line, dir, pool, deep = 24) { let at = a, last = ""; const fits = (n, left) => { const s = kit.ready.get(n).size; return s.x <= left + .05 && s.z <= deep + 8; }; while (b - at > 6.1) { const c = pool.filter((n) => n !== last && fits(n, b - at)); if (!c.length) break; const fresh = c.filter((n) => !used.slice(-6).some((u) => u[0] === n)), n = pick(fresh.length ? fresh : c), w = kit.ready.get(n).size.x; if (rnd() < .22 && b - at - w > 4 && b - at - w < 22 && last) { holes.push([at, at + 4, line, dir]); at += 4; continue; } stand(n, at + w / 2, line, dir); last = n; at += w + .03; } if (b - at > 1.2) holes.push([at, b, line, dir]); }
  const street = [...tagged("shop"), ...tagged("home")];

  // ---- blocks
  const lamps = [], trees = [], loose = [], P = (n, x, z, ry = 0, y = kerb, s = 1) => jobs.push(kit.place(n, x, z, ry, y, s)), solid = (x, z, hx, hz, h = 1.5, ry = 0) => physics.box(x, kerb + h / 2, z, hx, h / 2, hz, ry);
  const fence = (ax, az, bx, bz, kind = "fence_metal") => { const L = Math.hypot(bx - ax, bz - az), w = kind.startsWith("fence_wood") ? 2.72 : 4, n = Math.max(1, Math.round(L / w)), ry = Math.atan2(-(bz - az), bx - ax); for (let i = 0; i < n; i++) { const t = (i + .5) / n; P(kind === "fence_wood" && rnd() < .15 ? "fence_wood_broken" : kind, ax + (bx - ax) * t, az + (bz - az) * t, ry, kerb, 1); } };
  const alley = ([a, b, line, dir]) => { const w = b - a, m = (a + b) / 2, k = dir === "s" ? -1 : 1; if (dir === "e" || dir === "w") return; if (w > 2.4) { fence(a + .1, line + k * 6, b - .1, line + k * 6, "fence_metal"); if (w > 3.4) P(pick(["dumpster_1", "dumpster_2"]), m - w * .15, line + k * 4.4, ran(-.1, .1)); for (let i = 0; i < 4; i++) P(pick(["bag_1", "bag_2", "carton"]), ran(a + .5, b - .5), line + k * ran(1.4, 3.4), ran(0, 6)); } };
  for (const b of blocks) { const a = b.x0 + walk, c = b.x1 - walk, n = b.z0 + walk, s = b.z1 - walk, mid = (b.z0 + b.z1) / 2;
    if (b.kind === "P") { park(b); continue; }
    flat(a, c, n + 4, s - 4, kerb + .008, mats.yard);
    if (b.kind === "D") { stand("ModernOffice_5_B", station.x, station.z, "s"); stand("Residential_3", c - 18.6, s - 1.5, "s"); stand("ArtDeco_1", a + 40.5, n + 31.5 - 31.3 + .5, "n"); for (const [x, z] of [[a + 40, s - 5], [a + 44, s - 10]]) P("bush", x, z, ran(0, 6)); }
    else if (b.kind === "G") { row(a, c, n, "n", street); row(a + 34, c, s, "s", street); b.yard = { x0: a, x1: a + 34, z0: mid + 1, z1: s }; garage(b.yard); }
    else { row(a, c, n, "n", street); row(a, c, s, "s", street); }
    // back yards, closed towards the side streets
    if (b.kind !== "D") { for (const x of [a + .3, c - .3]) fence(x, n + 16, x, s - 16, rnd() < .5 ? "fence_metal" : "fence_boards"); for (let x = a + 12; x < c - 6; x += ran(11, 17)) fence(x, mid - 9, x, mid + 9, "fence_wood"); for (let i = 0; i < 9; i++) P(pick(["bag_1", "bag_2", "carton", "bin", "barrel"]), ran(a + 3, c - 3), mid + ran(-4, 4), ran(0, 6)); } }
  // the far sides of the outer streets
  row(x0 - 4, x1 + 4, z0 - walk, "s", street); for (const [line, dir] of [[x0 - walk, "e"], [x1 + walk, "w"]]) row(z0 + 1, z1 - 2, line, dir, street);

  // ---- a park with a lake
  function park(b) { const e = walk, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; flat(b.x0 + e, b.x1 - e, b.z0 + e, b.z1 - e, kerb + .012, mats.grass); const R = (t) => 1 + .16 * Math.sin(t * 2 + 1) + .09 * Math.sin(t * 3 + 4) + .05 * Math.sin(t * 5), rx = 25, rz = 13.5, ring = (k) => Array.from({ length: 72 }, (_, i) => { const t = i / 72 * Math.PI * 2, r = R(t) * k; return [cx + 4 + Math.cos(t) * rx * r, cz + 1 + Math.sin(t) * rz * r]; });
    const disc = (k, y, m, k2) => { const s = new THREE.Shape(ring(k).map(([x, z]) => new THREE.Vector2(x, -z))); if (k2) s.holes.push(new THREE.Path(ring(k2).map(([x, z]) => new THREE.Vector2(x, -z)))); const o = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), m); o.position.y = y; o.receiveShadow = true; scene.add(o); return o; }; disc(1.26, kerb + .018, mats.path, 1.13); disc(1.03, kerb + .02, mats.kerb, .985); const w = disc(.99, kerb + .016, S.water([.018, .040, .030], .5)); w.name = "lake"; 
    for (const [ax, az, bx, bz] of [[b.x0 + e, b.z0 + e, b.x1 - e, b.z0 + e], [b.x0 + e, b.z1 - e, b.x1 - e, b.z1 - e]]) for (const [p, q] of [[0, .44], [.56, 1]]) rail(ax + (bx - ax) * p, az, ax + (bx - ax) * q, bz);
    for (const x of [b.x0 + e, b.x1 - e]) rail(x, b.z0 + e, x, b.z1 - e);
    for (const x of [cx]) flat(x - 1.6, x + 1.6, b.z0 + 1, cz - rz * 1.1, kerb + .016, mats.path), flat(x - 1.6, x + 1.6, cz + rz * 1.2, b.z1 - 1, kerb + .016, mats.path); let n = 0; for (let i = 0; i < 700 && n < 30; i++) { const x = ran(b.x0 + 7, b.x1 - 7), z = ran(b.z0 + 7, b.z1 - 7), dx = (x - cx - 4) / rx, dz = (z - cz - 1) / rz, d = Math.hypot(dx, dz) / R(Math.atan2(dz, dx)); if (d < 1.36 || Math.abs(x - cx) < 3 || trees.some(([a, c]) => Math.hypot(a - x, c - z) < 5.4)) continue; trees.push([x, z]); n++; P(pick(["tree_a", "tree_b", "tree_c", "tree_d"]), x, z, ran(0, 6.3), kerb, ran(.85, 1.2)); if (rnd() < .5) P("bush", x + ran(-2, 2), z + ran(-2, 2), ran(0, 6), kerb, ran(.6, 1)); }
    for (let i = 0; i < 8; i++) { const t = i / 8 * Math.PI * 2 + .3, k = R(t) * 1.32; bench(cx + 4 + Math.cos(t) * rx * k, cz + 1 + Math.sin(t) * rz * k, Math.atan2(-Math.cos(t), -Math.sin(t))); } b.lake = { ring: ring(1.2) }; }
  /** Iron railing, as around parks and along the river. */
  function rail(ax, az, bx, bz, y = kerb) { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.4)), ry = Math.atan2(-(bz - az), bx - ax), w = L / n; for (let i = 0; i < n; i++) { const t = (i + .5) / n; (rail.l ??= []).push([ax + (bx - ax) * t, y, az + (bz - az) * t, ry, w / 2.4]); } physics.box((ax + bx) / 2, y + .7, (az + bz) / 2, L / 2, .7, .06, ry); }
  function bench(x, z, ry, y = kerb) { (bench.l ??= []).push([x, y, z, ry]); physics.box(x, y + .4, z, .85, .4, .3, ry); }
  // ---- the garage lot: walls and fence now; the old shed moves in here
  function garage(y) { fence(y.x0, y.z1, y.x0 + 9, y.z1, "fence_boards"); fence(y.x1 - 12, y.z1, y.x1 - .2, y.z1, "fence_boards"); fence(y.x0, y.z0 + 14, y.x0, y.z1, "fence_metal"); }

  // ---- what stands along every kerb
  const kerbs = []; for (const b of blocks) { kerbs.push([b.x0 + 7, b.z1 - .75, b.x1 - 7, b.z1 - .75, 0, b.kind], [b.x1 - 7, b.z0 + .75, b.x0 + 7, b.z0 + .75, Math.PI, b.kind], [b.x1 - .75, b.z1 - 7, b.x1 - .75, b.z0 + 7, Math.PI / 2, b.kind], [b.x0 + .75, b.z0 + 7, b.x0 + .75, b.z1 - 7, -Math.PI / 2, b.kind]); } kerbs.push([x0 + 8, z0 - .75, x1 - 8, z0 - .75, 0, "S"], [x0 - .75, z1 - 8, x0 - .75, z0 + 8, Math.PI / 2, "S"], [x1 + .75, z0 + 8, x1 + .75, z1 - 8, -Math.PI / 2, "S"]);
  // Keep the placement stream independent so changing a planting doesn't move the rest of town.
  function plant(x, z, ux, uz, species, yaw, size) {
    const seed = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    const age = seed - Math.floor(seed);
    const drift = .81 * Math.sin(seed * .27);
    x += drift * ux;
    z += drift * uz;
    if (age < .08) return;
    pit(x, z);
    if (age < .14) return; // empty soil after removal
    const scale = age < .32 ? .62 + age * .6 : size * (.86 + .2 * age);
    P(species, x, z, yaw, kerb, scale);
    trees.push([x, z]);
  }
  for (const [ax, az, bx, bz, ry, kind] of kerbs) { const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; let k = 0; for (let d = 3; d < L - 2; d += 7.2, k++) { const x = ax + ux * d, z = az + uz * d; if (d < L - 7) between(x + ux * 3.6, z + uz * 3.6, ry, kind); if (k % 4 === 1) lamp(x, z, ry - Math.PI / 2); else if (k % 4 === 3 || (k % 4 === 0 && kind !== "D")) { plant(x, z, ux, uz, pick(["tree_b", "tree_e", "tree_b", "tree_c"]), ran(0, 6.3), ran(.95, 1.2)); } else { const what = rnd(); if (what < .2) P("hydrant", x, z, ry); else if (what < .36) P("bin", x, z, ry); else if (what < .46) P("utility", x, z, ry + Math.PI); else if (what < .56) P("letterbox", x, z, ry); else if (what < .64) P("sign_nowaiting", x, z, ry); else if (what < .70) P("alarm", x, z, ry); else if (what < .80) P("heap", x, z, ran(0, 6)); else for (let i = 0; i < 3 + rnd() * 5; i++) P(pick(["bag_1", "bag_2", "bag_3", "bag_real", "carton"]), x + ran(-1.1, 1.1) * Math.abs(ux) + ran(-.3, .3), z + ran(-1.1, 1.1) * Math.abs(uz) + ran(-.3, .3), ran(0, 6)); } } }
  function lamp(x, z, ry) { P("streetlight", x, z, ry); lamps.push([x, z, x + Math.cos(ry) * 3.75, z - Math.sin(ry) * 3.75]); }
  function between(x, z, ry, kind) { const q = rnd(); if (q < .42) P("meter", x, z, ry); else if (q < .58) { for (let i = 0, k = 1 + Math.floor(rnd() * 3); i < k; i++) P("news_" + (1 + (i + Math.floor(q * 100)) % 3), x + Math.cos(ry) * i * .62, z - Math.sin(ry) * i * .62, ry + Math.PI); } else if (q < .72) P("bicycle", x, z, ry); else if (q < .82) P("planter", x, z, ry); }
  function pit(x, z) { (pit.l ??= []).push([x, z]); }
  // roadworks: something to drive through
  { const x = X[1] + 24, z = Z[1] + H - 1.15; // in the parking strip, never in the lane
    for (let i = 0; i < 9; i++) P("cone", x + i * 2.3, z - 1.0, ran(0, 6), 0); for (let i = 0; i < 4; i++) P("barrier_red", x + 2 + i * 1.7, z + .35, 0, 0); P("sign_warning", x - 3, z, -Math.PI / 2, 0); for (let i = 0; i < 3; i++) P("barrel", x + 9 + i * 1.6, z + .2, 0, 0); P("barrier_metal", x + 15, z - .4, .5, 0); P("barrier_bent", x + 17.4, z, -.2, 0); }
  for (const stop of harborStops) P("busstop", stop.shelterX, stop.z, -stop.dx * Math.PI / 2); X.forEach((x, i) => Z.forEach((z, j) => { if ((i + j) % 2) P("manhole", x + 2.2, z - 1.6, i, .004); }));

  // ---- the promenade and the river
  { const q = 13, w = 420; flat(x0 - 200, x1 + 200, z1, z1 + .001, 0, mats.road); slab(x0 - OUT - 150, x1 + OUT + 150, z1, z1 + q, .05, mats.quay); const wall = new THREE.Mesh(new THREE.BoxGeometry(W + OUT * 2 + 300, 5, .6), mats.kerb); wall.position.set(0, -2.35, z1 + q); scene.add(wall); const river = new THREE.Mesh(new THREE.PlaneGeometry(2400, w).rotateX(-Math.PI / 2), S.water([.012, .032, .038], 1.6)); river.position.set(0, RIVER, z1 + q + w / 2); scene.add(river);
    rail(x0 - OUT, z1 + q - .5, x1 + OUT, z1 + q - .5); if (false) { const iron = new THREE.MeshStandardNodeMaterial({ color: 0x1b2422, roughness: .5, metalness: .5 }), L = W + OUT * 2, n = Math.floor(L / 2.4), post = new THREE.InstancedMesh(new THREE.BoxGeometry(.09, 1.1, .09).translate(0, .55, 0), iron, n), rod = new THREE.InstancedMesh(new THREE.CylinderGeometry(.011, .011, .95, 6).translate(0, .55, 0), iron, n * 14), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { o.position.set(-L / 2 + i * 2.4, kerb, z1 + q - .5); o.updateMatrix(); post.setMatrixAt(i, o.matrix); for (let k = 0; k < 14; k++) { o.position.x = -L / 2 + i * 2.4 + (k + 1) * .16; o.updateMatrix(); rod.setMatrixAt(i * 14 + k, o.matrix); } } post.castShadow = rod.castShadow = true; post.frustumCulled = rod.frustumCulled = false; scene.add(post, rod); for (const y of [1.1, .1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(L, .05, .1), iron); r.position.set(0, kerb + y, z1 + q - .5); r.castShadow = true; scene.add(r); } physics.box(0, kerb + .8, z1 + q - .4, L / 2 + 60, .8, .15); }
    for (let x = x0 + 6; x < x1; x += 13) { bench(x, z1 + q - 3.2, 0); if ((x | 0) % 2) { plant(x + 6, z1 + 5.4, 1, 0, "tree_e", ran(0, 6), .91); } } for (let x = x0 + 12; x < x1; x += 26) lamp(x, z1 + 1.1, Math.PI / 2); }
  physics.box(x0 - 14, 5, 0, .5, 5, D); physics.box(x1 + 14, 5, 0, .5, 5, D);
  { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, .02, 1.3), S.floor("brown_mud_leaves_01", 1.6, { gain: .7 }), pit.l.length), o = new THREE.Object3D(); pit.l.forEach(([x, z], i) => { o.position.set(x, kerb + .006, z); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

  // ---- far away: towers behind the houses and a skyline across the water; seen, never reached
  { const T = [...tagged("tower"), "Residential_2", "Residential_4"]; const far = (x, z, dir) => jobs.push(kit.place(pick(T), x, z, face[dir], -.5, ran(1, 1.5))); for (let x = x0 - 60; x < x1 + 80; x += ran(44, 62)) far(x, z0 - ran(75, 120), "s"); for (let z = z0; z < z1 - 20; z += 58) { far(x0 - ran(85, 120), z, "e"); far(x1 + ran(85, 120), z, "w"); } for (let x = -420; x < 440; x += ran(34, 50)) far(x, z1 + 13 + 420 + ran(0, 60), "n"); }

  await Promise.all(jobs); for (const h of holes) alley(h); await Promise.all(jobs);

  { // benches: slats of wood on an iron frame
    const { join } = await import("./kit.ts"), wood = new THREE.MeshStandardNodeMaterial({ color: 0x5a3d24, roughness: .7 }), iron = new THREE.MeshStandardNodeMaterial({ color: 0x121412, roughness: .5, metalness: .4 }), bits = [], add = (w, h, d, a, b, c, m, rx = 0) => bits.push([new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(a, b, c), m]); for (let i = 0; i < 4; i++) add(1.7, .035, .09, 0, .44, -.16 + i * .11, wood); for (let i = 0; i < 3; i++) add(1.7, .09, .03, 0, .58 + i * .125, -.24 - i * .025, wood, -.2); for (const s of [-.72, .72]) { add(.05, .44, .05, s, .22, .16, iron); add(.05, .86, .05, s, .43, -.24, iron, -.12); add(.05, .04, .44, s, .42, 0, iron); }
    const o = new THREE.Object3D(); for (const [g, m] of join(bits)) { const im = new THREE.InstancedMesh(g, m, bench.l.length); bench.l.forEach(([x, y, z, ry], i) => { o.position.set(x, y, z); o.rotation.y = ry; o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; im.name = "bench"; scene.add(im); } }
  { // railings: one panel, many copies
    const iron = new THREE.MeshStandardNodeMaterial({ color: 0x141a18, roughness: .5, metalness: .5 }), bits = [new THREE.BoxGeometry(.07, 1.2, .07).translate(-1.2, .6, 0), new THREE.BoxGeometry(2.4, .045, .06).translate(0, 1.1, 0), new THREE.BoxGeometry(2.4, .04, .04).translate(0, .14, 0), ...Array.from({ length: 14 }, (_, k) => new THREE.CylinderGeometry(.011, .011, .96, 5, 1, true).translate(-1.2 + (k + 1) * .16, .62, 0))], { mergeGeometries } = await import("three/addons/utils/BufferGeometryUtils.js"), g = mergeGeometries(bits), cells = new Map(), o = new THREE.Object3D(); for (const r of rail.l) { const k = Math.floor(r[0] / 50) + "," + Math.floor(r[2] / 50); (cells.get(k) ?? cells.set(k, []).get(k)).push(r); } for (const l of cells.values()) { const im = new THREE.InstancedMesh(g, iron, l.length); l.forEach(([x, y, z, ry, s], i) => { o.position.set(x, y, z); o.rotation.y = ry; o.scale.set(s, 1, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; scene.add(im); } }
  { // grass that moves, only near the eye
    const v = [], tip = [], ix = []; for (let b = 0; b < 11; b++) { const a = rnd() * 6.283, r = rnd() * .13, h = .09 + rnd() * .12, l = h * (.2 + rnd() * .6), w = .0045 + rnd() * .003, bx = Math.cos(a) * r, bz = Math.sin(a) * r, d = a + rnd(), dx = Math.cos(d), dz = Math.sin(d), o = v.length / 3; for (let k = 0; k < 3; k++) { const t = k / 2, q = w * (1 - t * .92), cx = bx + dx * l * t * t, cz = bz + dz * l * t * t; v.push(cx - dz * q, h * t, cz + dx * q, cx + dz * q, h * t, cz - dx * q); tip.push(t, t); if (k < 2) ix.push(o + k * 2, o + k * 2 + 1, o + k * 2 + 2, o + k * 2 + 1, o + k * 2 + 3, o + k * 2 + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("tip", new THREE.Float32BufferAttribute(tip, 1)); g.setAttribute("normal", new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix); const T = await import("three/tsl"), m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1 }), t = T.attribute("tip"), h = T.hash(T.instanceIndex); m.colorNode = T.mix(T.vec3(.025, .045, .010), T.mix(T.vec3(.085, .17, .028), T.vec3(.17, .21, .055), h), t); m.normalNode = T.transformNormalToView(T.vec3(0, 1, 0)); m.positionNode = T.positionLocal.add(T.vec3(T.sin(T.time.mul(1.7).add(T.positionLocal.x.mul(.6)).add(T.positionLocal.z.mul(.4))).mul(t.mul(t)).mul(.025), 0, 0));
    for (const b of blocks) if (b.lake) { const cells = new Map(), o = new THREE.Object3D(), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; for (let i = 0; i < 26000; i++) { const x = ran(b.x0 + walk + .2, b.x1 - walk - .2), z = ran(b.z0 + walk + .2, b.z1 - walk - .2), dx = (x - cx - 4) / 25, dz = (z - cz - 1) / 13.5, a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) / (1 + .16 * Math.sin(a * 2 + 1) + .09 * Math.sin(a * 3 + 4) + .05 * Math.sin(a * 5)); if (d < 1.27 || Math.abs(x - cx) < 1.7) continue; const k = Math.floor(x / 14) + "," + Math.floor(z / 14); (cells.get(k) ?? cells.set(k, []).get(k)).push([x, z]); } for (const l of cells.values()) { const im = new THREE.InstancedMesh(g, m, l.length); l.forEach(([x, z], i) => { o.position.set(x, kerb + .01, z); o.rotation.y = rnd() * 6.28; o.scale.setScalar(.8 + rnd() * .8); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.computeBoundingSphere(); im.receiveShadow = true; im.userData.reach = 42; scene.add(im); kit.meshes.push(im); } } }
  // signs on the shops
  const boards = []; for (const [n, at, line, dir] of used) { if (!/shop|corner/.test(pieces[n].tags ?? "") || Math.abs(at) > W / 2 + 30 || rnd() < .3) continue; const w = kit.ready.get(n).size.x, k = Math.max(1, Math.round(w / 13)); for (let i = 0; i < k; i++) { const p = at - w / 2 + w * (i + .5) / k + ran(-2, 2), x = dir === "s" || dir === "n" ? p : line, z = dir === "s" || dir === "n" ? line : p; boards.push([x, 5.9 + rnd() * .6, z, face[dir]]); } }

  // on the roofs, along the walls
  for (const [n, at, line, dir] of used) { const h = kit.houses?.[n]; if (!h) continue; const back = (t, d) => { const r = face[dir], x = dir === "s" || dir === "n" ? at : line, z = dir === "s" || dir === "n" ? line : at; return [x + Math.cos(r) * t - Math.sin(r) * d, z - Math.sin(r) * t - Math.cos(r) * d]; }; if (h.floors > 4 && rnd() < .34) { const [x, z] = back(ran(-1.5, 1.5), 5.5); P("tank", x, z, ran(0, 6), kerb + h.height - 1.1); } if (h.floors > 1 && rnd() < .6) { const [x, z] = back(ran(-2, 2), 3.2); P("vent", x, z, ran(0, 6), kerb + h.height - 1.1); } if (h.shop && rnd() < .5) { const [x, z] = back(ran(-.3, .3) * h.width, -.85); P(rnd() < .6 ? "hatch" : "grate", x, z, face[dir]); } }
  for (const [i, j] of [[1, 1], [2, 2]]) P("hotdog", X[i] - H - 3.4, Z[j] - H - 2.2, Math.PI / 2 * j);
  { const u = used.find(([n, , , dir]) => dir === "s" && kit.houses?.[n]?.kind === "brick_loft" && !kit.houses[n].shop) ?? used.find(([n, , , dir]) => dir === "s" && kit.houses?.[n]); if (u) { const [n, at, line] = u, w = kit.houses[n].width, k = Math.max(2, Math.floor(w / 3)); for (let i = 0; i < k; i++) { const x = at + (i - (k - 1) / 2) * 3; P("shed_bay", x, line + 1.75, 0); for (const s of [-.95, .95]) physics.box(x - 1.45, 1.6, line + 1.75 + s, .05, 1.5, .05); } } }
  await Promise.all(jobs);
  // ---- bodies for everything placed
  const moving = [], counters = [], fittings = [], interiors = [];
  for (const list of kit.placed.values()) for (const h of list) { const p = h.piece, s = h.scale, b = p.body, c = Math.cos(h.ry), q = Math.sin(h.ry); if (b === "none" || Math.abs(h.x) > W / 2 + 40 || h.z < z0 - 45 || h.z > z1 + 30) continue;
    if (b === "pole") h.collider = physics.box(h.x, h.y + 1.5, h.z, .13 * Math.max(1, s), 1.5, .13 * Math.max(1, s)); else if (typeof b === "number") { h.body = physics.loose(h.x, h.y + .01, h.z, h.ry, p.size.x * s / 2 * .96, p.size.y * s / 2, p.size.z * s / 2 * .96, b, p.round); h.track = physics.track(h.body); h.track.still = true; moving.push(h); }
    else { const front = p.stand === "wall" && !p.steps ? Math.min(p.box.max.z, p.face + .12) : p.box.max.z, m = p.box.getCenter(new THREE.Vector3()); m.z = (front + p.box.min.z) / 2; m.multiplyScalar(s); if (p.hollow) { for (const [dx, dz, hx, hz] of [[-p.size.x / 2 + .08, 0, .08, p.size.z / 2], [0, p.size.z / 2 - .08, p.size.x / 2, .08], [0, -p.size.z / 2 + .08, p.size.x / 2, .08]]) physics.box(h.x + dx * c + dz * q, h.y + 1.2, h.z + dz * c - dx * q, hx, 1.2, hz, h.ry); continue; }
    if (p.store) {
      const room = h.store = p.store;
      interiors.push({ x: h.x, y: h.y, z: h.z, c, q, scale: s, room });
      const back = -room.depth, base = p.box.min.y, top = p.box.max.y;
      const box = (left, right, min, max, floor, ceiling) => {
        if (right <= left || max <= min || ceiling <= floor) return;
        const u = (left + right) * s / 2, v = (min + max) * s / 2;
        physics.box(h.x + u*c + v*q, h.y + (floor + ceiling)*s/2, h.z + v*c - u*q,
          (right-left)*s/2, (ceiling-floor)*s/2, (max-min)*s/2, h.ry);
      };
      box(p.box.min.x, p.box.max.x, p.box.min.z, back, base, top);
      box(p.box.min.x, room.left, back, front, base, top);
      box(room.right, p.box.max.x, back, front, base, top);
      box(room.left, room.right, back, front, room.height, top);
      box(room.left, room.entryX - .53, room.entryZ - .08, front, base, room.height);
      box(room.entryX + .53, room.right, room.entryZ - .08, front, base, room.height);
      // The sidewalk slab already reaches under the shop. A second raised
      // collider at the lip makes the character controller catch on entry.
      for (const [x, z, w, d, y] of room.fixtures) box(x-w/2, x+w/2, z-d/2, z+d/2, .066, y);
      if (room.display) fittings.push({ x:h.x, y:h.y, z:h.z, scale:s, ry:h.ry, shop:kit.houses[p.name].shop, store:room });
      if (room.buildCounter) {
        const [x,z,w,d,y] = room.counter;
        counters.push([h.x+s*(x*c+z*q), h.y, h.z+s*(z*c-x*q), h.ry,w*s,d*s,y*s]);
      }
      continue;
    }
    h.collider = physics.box(h.x + m.x * c + m.z * q, h.y + m.y, h.z + m.z * c - m.x * q, p.size.x * s / 2, p.size.y * s / 2, Math.max(.05, (front - p.box.min.z) * s / 2), h.ry); } }
  if (counters.length) {
    const shape = new THREE.BoxGeometry(1, 1, 1), at = new THREE.Object3D();
    for (const top of [false, true]) {
      const material = new THREE.MeshStandardNodeMaterial({color:top ? 0x977d64 : 0x514c45, roughness:.74, emissive:0x19120d});
      const mesh = new THREE.InstancedMesh(shape, material, counters.length);
      counters.forEach(([x,y,z,yaw,w,d,h], i) => {
        at.rotation.y = yaw;
        at.position.set(x, y + (top ? h - .035 : h / 2), z);
        at.scale.set(w - (top ? 0 : .08), top ? .07 : h - .07, d - (top ? 0 : .07));
        at.updateMatrix(); mesh.setMatrixAt(i, at.matrix);
      });
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
  shopFittings(scene, fittings);
  const fascia = [[station.x, 3.45, station.z+.28, 0, 7, .86, "station"]]; for (const [n, at, line, dir] of used) { const info = kit.houses?.[n]; if (!info) continue; for (const s of info.signs) { if (s.normal[2] < .5) continue; const r = face[dir], c = Math.cos(r), q = Math.sin(r), [x, y, z] = s.position, X_ = dir === "s" || dir === "n" ? at : line, Z_ = dir === "s" || dir === "n" ? line : at; fascia.push([X_ + x * c + (z + .02) * q, kerb + y, Z_ - x * q + (z + .02) * c, r, s.size[0], s.size[1], info.shop]); } }
  // ---- where dirt and paint go: side walls that look into a gap, doorsteps, open ground for pigeons
  const walls = []; for (const [n, at, line, dir] of used) { const h = kit.houses?.[n]; if (!h) continue; const r = face[dir], along = dir === "s" || dir === "n", put = (t, d) => { const x = along ? at : line, z = along ? line : at; return [x + Math.cos(r) * t - Math.sin(r) * d, z - Math.sin(r) * t - Math.cos(r) * d]; };
    for (const q of h.doors ?? []) { const [x, z] = put(q.position[0], -.9); walls.push({ kind: "door", at: [x, kerb + .004, z], yaw: r }); }
    for (const s of [-1, 1]) { const [x, z] = put(s * h.width / 2, 3.1), side = along ? x : z; if (holes.some(([a, b, l, d]) => d === dir && Math.abs(l - line) < .1 && b - a > 2.4 && side > a - .7 && side < b + .7)) walls.push({ kind: "party", at: [x, kerb + 1.9, z], yaw: r + s * Math.PI / 2, width: 4.6, height: 3.6 }); } }
  /* no steam ("grate") yet: it draws as a dark speckled patch */ for (const [x, z] of [[X[1] + 30, z1 + 8], [X[2] - 20, z1 + 9], [X[1] + 22, Z[0] + 14]]) walls.push({ kind: "flock", at: [x, kerb + .01, z] });
  const shops = [];
  for (const [house, at, line, dir] of used) {
    if (!kit.houses?.[house]?.shop) continue;
    const alongX = dir === "s" || dir === "n";
    shops.push({ house, x: alongX ? at : line, y: kerb, z: alongX ? line : at, angle: face[dir] });
  }
  function interiorAt(x, y, z) {
    for (const a of interiors) {
      if (y < a.y - .1 || y > a.y + a.room.height * a.scale) continue;
      const dx = x - a.x, dz = z - a.z;
      const u = (dx * a.c - dz * a.q) / a.scale, v = (dx * a.q + dz * a.c) / a.scale;
      if (u > a.room.left && u < a.room.right && v > -a.room.depth && v < a.room.entryZ - .08) return true;
    }
    return false;
  }
  return { walls, fascia, shops, benches: bench.l, lamps, boards, moving, holes, kerbs, trees, interiorAt };
}

/** Signals at every crossing: seconds since start decide who may go. 0 red, 1 amber, 2 green. */
export const CYCLE = 29, signal = (t, alongX) => { const c = (t % CYCLE) - (alongX ? 0 : CYCLE / 2); return c >= 0 && c < 9.5 ? 2 : c >= 9.5 && c < 12 ? 1 : 0; }; // then 2.5 s of red for everybody, to clear the crossing
export function signals(scene, physics) {
  const { X, Z } = lay, H = plan.road / 2, dark = new THREE.MeshStandardNodeMaterial({ color: 0x1c2a24, roughness: .55, metalness: .3 }), caseM = new THREE.MeshStandardNodeMaterial({ color: 0x8a6a10, roughness: .6 }), pole = [], heads = []; X.forEach((x, i) => Z.forEach((z, j) => { for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const hasX = X[i - dx] !== undefined, hasZ = Z[j - dz] !== undefined; if ((dx && !hasX) || (dz && !hasZ)) continue; /* for traffic heading dx, dz: far right corner, arm over the road */ const rx = -dz, rz = dx, px = x + dx * (H + .8) + rx * (H + .8), pz = z + dz * (H + .8) + rz * (H + .8); pole.push([px, pz, Math.atan2(-rx, -rz)]); heads.push([px - rx * 4.2, 5.2, pz - rz * 4.2, Math.atan2(-dx, -dz), dx !== 0], [px - rx * .35, 3.1, pz - rz * .35, Math.atan2(-dx, -dz), dx !== 0]); } }));
  const o = new THREE.Object3D(), inst = (g, m, l, f) => { const im = new THREE.InstancedMesh(g, m, l.length); l.forEach((v, i) => { f(v); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.castShadow = true; im.frustumCulled = false; scene.add(im); return im; }; inst(new THREE.CylinderGeometry(.08, .11, 6.2, 12).translate(0, 3.1, 0), dark, pole, ([x, z]) => { o.position.set(x, .15, z); o.rotation.set(0, 0, 0); physics.box(x, 1.6, z, .12, 1.6, .12); }); inst(new THREE.CylinderGeometry(.045, .06, 4.6, 8).rotateX(Math.PI / 2).translate(0, 5.75, 2.3), dark, pole, ([x, z, r]) => { o.position.set(x, .15, z); o.rotation.set(0, r, 0); }); inst(new THREE.BoxGeometry(.34, 1, .26), caseM, heads, ([x, y, z, r]) => { o.position.set(x, y, z); o.rotation.set(0, r, 0); });
  const lamps = []; for (let k = 0; k < 3; k++) { const m = new THREE.MeshBasicNodeMaterial(), on = [uniform(0), uniform(0)], c = [vec3(3, .10, .03), vec3(3, 1.2, .04), vec3(.06, 2.2, .8)][k]; m.colorNode = mix(c.mul(.012), c, mix(on[0], on[1], attribute("way"))); const g = new THREE.CircleGeometry(.115, 20).translate(0, .31 - k * .31, .135); g.setAttribute("way", new THREE.InstancedBufferAttribute(Float32Array.from(heads.map((h) => h[4] ? 1 : 0)), 1)); inst(g, m, heads, ([x, y, z, r]) => { o.position.set(x, y, z); o.rotation.set(0, r, 0); }).castShadow = false; lamps.push(on); }
  return (t) => { for (const w of [0, 1]) { const s = signal(t, w === 1); lamps.forEach((on, k) => { on[w].value = s === [0, 1, 2][k] ? 1 : 0; }); } }; }
