// @ts-nocheck
// Look test: can the printed ink style run live in a browser? One sun, one shadow map, one composite pass. No bloom, no reflections, no ambient occlusion.
// ?view=start|stairs|hero|cliff  ?res=1.25  ?still
import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, clamp, color, dot, float, floor, fract, hash, length, log2, max, min, mix, mrt, mx_noise_float, normalGeometry, normalView, normalWorld, normalize, output, pass, positionGeometry, positionWorld, pow, screenCoordinate, screenSize, screenUV, select, sin, smoothstep, step, texture, time, uv, vec2, vec3, vec4, renderOutput } from "three/tsl";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const Q = new URLSearchParams(location.search), label = document.querySelector("#fps");
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(+(Q.get("res") ?? 1.5), devicePixelRatio * (Q.has("res") ? 9 : 1))); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(renderer.domElement); await renderer.init();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, .1, 4000);
const PLACE = Q.get("place") ?? "coast", DESERT = PLACE === "desert";
const SUN = (DESERT ? new THREE.Vector3(-.78, .50, .42) : new THREE.Vector3(-.80, .56, .10)).normalize();
const sun = new THREE.DirectionalLight(0xffffff, Math.PI); sun.position.copy(SUN).multiplyScalar(160).add(new THREE.Vector3(0, 6, -12)); sun.target.position.set(0, 6, -12); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 20, far: 320 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0002; sun.shadow.normalBias = .03; scene.add(sun, sun.target);

// ---------------------------------------------------------------- the ink material
const load = new THREE.TextureLoader(), tone = async (n) => { const t = await load.loadAsync(`./${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
const [rockMap, stoneMap, floorMap] = await Promise.all(["rock", "stone", "floor"].map(tone));
/** The face of a box a point belongs to, so patterns lie flat on walls and floors without texture coordinates. */
const flat = (p, n) => { const a = abs(n); return select(a.y.greaterThan(.62), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)); };
/** Engraver's lines that belong to the surface. Spacing doubles with distance, so they stay the same width on screen and never swim. */
const hatch = Fn(([q, dist, width]) => {
  const l = log2(max(dist, .5).mul(width)), k = floor(l), f = fract(l), w = mx_noise_float(q.mul(1.7)).mul(.25);
  const lines = (s) => { const d = abs(fract(q.x.add(q.y.mul(.9)).div(s).add(w)).sub(.5)).mul(2); return smoothstep(.45, .75, d); };
  const gaps = smoothstep(-.25, .30, mx_noise_float(vec2(q.x.sub(q.y).mul(1.3).div(k.exp2()).mul(.05), q.x.add(q.y).div(k.exp2()).mul(.45))));
  return mix(lines(k.exp2()), lines(k.add(1).exp2()), smoothstep(.35, .85, f)).mul(gaps);
});
const UNLIT = vec4(0, 0, 0, 0);
function ink({ base, tone = float(1), space = positionWorld, facing = normalWorld, width = .0052, ...rest }) {
  const m = new THREE.MeshLambertNodeMaterial(rest), d = length(positionWorld.sub(cameraPosition));
  m.colorNode = vec3(1); m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), hatch(flat(space, facing), d, width)) });
  return m;
}
const unlit = (c, o = {}) => { const m = new THREE.MeshBasicNodeMaterial(o); m.colorNode = c; m.mrtNode = mrt({ albedo: vec4(c, 1), shape: UNLIT }); return m; };
const BONE = color(0xf0e4d8), WARM = color(0xd3c0ae);
/** Cut blocks: every row is shifted, every block has its own tone, joints are ink. */
const blocks = (w, h, map, scale) => Fn(() => {
  const q = flat(positionWorld, normalWorld), j = mx_noise_float(q.mul(3.1)).mul(.018), row = floor(q.y.div(h)), x = q.x.div(w).add(hash(row.add(311)).mul(.7)), id = floor(x).add(row.mul(57)).add(4000);
  const e = min(min(fract(x), fract(x).oneMinus()).mul(w), min(fract(q.y.div(h)), fract(q.y.div(h)).oneMinus()).mul(h)).add(j), t = texture(map, q.mul(scale).add(hash(id).mul(7))).r;
  return t.mul(mix(.80, 1.06, hash(id))).mul(smoothstep(.004, .020, e).mul(.88).add(.12));
})();
const plain = (map, scale) => texture(map, flat(positionWorld, normalWorld).mul(scale)).r;
const M = {
  wall: ink({ base: mix(WARM, BONE, plain(stoneMap, .11)), tone: blocks(1.15, .52, stoneMap, .42) }),
  paving: ink({ base: BONE, tone: blocks(1.5, .74, floorMap, .33) }),
  carved: ink({ base: BONE, tone: plain(stoneMap, .5).mul(.35).add(.68) }),
  rock: ink({ base: mix(WARM, BONE, plain(rockMap, .04)), tone: min(plain(rockMap, .16), plain(rockMap, .05).add(.25)) }),
  far: ink({ base: mix(color(0xa9a196), color(0xcfc3b4), plain(rockMap, .012)), tone: min(plain(rockMap, .034), plain(rockMap, .009).add(.2)), width: .0045 }),
  tile: ink({ base: color(0xc4492c), tone: plain(stoneMap, .6) }), wood: ink({ base: color(0x5b3a24), tone: plain(stoneMap, .5) }), sail: ink({ base: color(0xf4ece0), side: THREE.DoubleSide }),
  leaf: (a, b) => { const k = attribute("shade", "float"); return ink({ base: mix(color(a), color(b), k), tone: k.mul(.75).add(.35), side: THREE.DoubleSide }); },
};

// ---------------------------------------------------------------- shapes
const N = new ImprovedNoise(), ridge = (x, y, z, o = 4) => { let s = 0, a = .55, f = 1; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(N.noise(x * f, y * f, z * f)) * 2); a *= .5; f *= 2.1; } return s; };
let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
const bare = (g) => { const p = g.index ? g : mergeVertices(g); for (const k of Object.keys(p.attributes)) if (k !== "position" && k !== "normal") p.deleteAttribute(k); return p; };
const add = (list, m, shadow = true) => { const o = new THREE.Mesh(mergeGeometries(list.map((g) => { const b = bare(g).toNonIndexed(); return b; })), m); o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o; };
/** A stone block with worn edges: long sides are cut into pieces and nudged. */
function slab(w, h, d, x, y, z, wear = .018) {
  const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / .35)), Math.max(1, Math.round(h / .4)), Math.max(1, Math.round(d / .35))), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i) + x, b = p.getY(i) + y, c = p.getZ(i) + z, k = wear * N.noise(a * 2.3, b * 2.3, c * 2.3); const top = p.getY(i) > h / 2 - .001 ? Math.min(0, k) : k; p.setXYZ(i, a + k, b + top, c + k); }
  g.computeVertexNormals(); return g;
}
function column(x, y, z, h, r) {
  const seg = 96, rows = 7, P = [], I = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const t = j / rows, a = i / seg * Math.PI * 2, fl = Math.abs(Math.sin(a * 10)), rr = r * (1 - .15 * t * t) * (.915 + .085 * Math.pow(1 - fl, .7) * 1.0); P.push(x + Math.cos(a) * rr, y + .35 + t * (h - .85), z + Math.sin(a) * rr); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const ring = (rr, hh, yy, s = 40) => new THREE.CylinderGeometry(rr, rr, hh, s).translate(x, yy, z);
  return [g, ring(r * 1.32, .12, y + .06), ring(r * 1.18, .12, y + .19), ring(r * 1.08, .10, y + .30), ring(r * 1.0, .08, y + h - .46), ring(r * 1.16, .14, y + h - .35), new THREE.BoxGeometry(r * 2.7, .28, r * 2.7).translate(x, y + h - .14, z)];
}
/** Wall with a round arch cut out, extruded. Runs along x, faces z. */
function arch(w, h, d, open, spring, x, y, z, ry = 0) {
  const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map((q) => new THREE.Vector2(...q))), c = new THREE.Path(); c.moveTo(-open / 2, -.01); c.lineTo(open / 2, -.01); c.lineTo(open / 2, spring); c.absarc(0, spring, open / 2, 0, Math.PI, false); c.lineTo(-open / 2, -.01); s.holes.push(c);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -d / 2).rotateY(ry).translate(x, y, z);
}
function boulder(x, y, z, sx, sy, sz, detail = 24, rough = .34) {
  const g = mergeVertices(bare(new THREE.IcosahedronGeometry(1, detail))), p = g.attributes.position, k = rnd(0, 90);
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), r = 1 + rough * (ridge(a * 1.1 + k, b * .8, c * 1.1, 5) - .45); p.setXYZ(i, a * r * sx + x, b * r * sy + y, c * r * sz + z); }
  g.computeVertexNormals(); return g;
}
/** Leaves as small bent cards. Each keeps the normal of the whole crown, so the bush reads as one mass with a lit and a dark side. */
function leaves(spots, size, m) {
  const P = [], NN = [], S = [], v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (const [x, y, z, nx, ny, nz] of spots) {
    n.set(nx, ny, nz).normalize(); a.set(rnd(-1, 1), rnd(-.4, 1), rnd(-1, 1)).normalize(); b.crossVectors(a, n).normalize(); const s = size * rnd(.6, 1.3), k = rnd() < .33 ? rnd(.55, 1) : rnd(0, .35), nn = n.clone().add(new THREE.Vector3(rnd(-.6, .6), rnd(-.4, .8), rnd(-.6, .6))).normalize(), c = v.set(x, y, z);
    const q = [c.clone().addScaledVector(a, -s), c.clone().addScaledVector(b, s * .38), c.clone().addScaledVector(a, s), c.clone().addScaledVector(b, -s * .38)];
    for (const i of [0, 1, 2, 0, 2, 3]) { P.push(q[i].x, q[i].y, q[i].z); NN.push(nn.x, nn.y, nn.z); S.push(k); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(NN, 3)); g.setAttribute("shade", new THREE.Float32BufferAttribute(S, 1));
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; scene.add(o); return o;
}
const crown = (x, y, z, rx, ry, rz, n) => Array.from({ length: n }, () => { const d = new THREE.Vector3(rnd(-1, 1), rnd(-.7, 1), rnd(-1, 1)).normalize(), r = rnd(.72, 1.02) * (1 + .28 * N.noise(d.x * 2 + x, d.y * 2, d.z * 2 + z)); return [x + d.x * rx * r, y + d.y * ry * r, z + d.z * rz * r, d.x, d.y + .15, d.z]; });
const cypress = (x, y, z, h, r, n) => Array.from({ length: n }, () => { const t = Math.pow(rnd(), .8), a = rnd(0, 6.283), prof = Math.sin(Math.min(1, t * 3.2 + .12) * 1.571) * Math.pow(1 - t, .62), rr = r * prof * (1 + .22 * N.noise(Math.cos(a) * 2, t * 9, Math.sin(a) * 2 + x)) * rnd(.86, 1.04); return [x + Math.cos(a) * rr, y + .6 + t * h, z + Math.sin(a) * rr, Math.cos(a), .35, Math.sin(a)]; });

// ---------------------------------------------------------------- place one, the coast: a terrace, stairs to the harbour, a gate, a hall, a bay
const fleet = []; let T = 12, water = null, dragon = null;
if (!DESERT) {
const wall = [], paving = [], carved = [], rock = [], tile = [];
paving.push(slab(13, .5, 15, .5, T - .25, 5.5), slab(9, .4, 12, -1.5, 5.8, -20)); wall.push(slab(13, 6, 15, .5, T - 3.5, 5.5, .05), slab(9, 6, 12, -1.5, 2.6, -20, .05));
for (let i = 0; i < 20; i++) paving.push(slab(6.4, .31, .72, -1.2 + N.noise(i * 1.7, 0, 0) * .03, T - .155 - i * .30, -2.3 - i * .60, .026));
for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { wall.push(slab(.55, 7, 2.02, -1.2 + s * 3.5, T - 4.5 - i * 1.02 + .55 + .9, -3 - i * 2.0, .03)); carved.push(slab(.75, .16, 2.06, -1.2 + s * 3.5, T - .4 - i * 1.02 + .8, -3 - i * 2.0, .02)); }
for (let i = 0; i < 11; i++) if (i > 1) { const x = -5.7, z = 12 - i * 1.25; carved.push(new THREE.LatheGeometry([[.12, 0], [.12, .08], [.06, .16], [.115, .34], [.06, .58], [.10, .66], [.10, .74]].map((q) => new THREE.Vector2(...q)), 18).translate(x, T, z)); } carved.push(slab(.42, .16, 13.6, -5.7, T + .82, 5.4), slab(.5, 1.05, .5, -5.7, T + .5, -1.6), slab(.62, .14, .62, -5.7, T + 1.08, -1.6));
// the hall on the right
for (let i = 0; i < 7; i++) carved.push(...column(5.2, T - (i > 3 ? 3 : 0), 8 - i * 3.3, 6.4 + (i > 3 ? 3 : 0), .46));
wall.push(slab(1.6, 1.0, 26, 5.4, T + 6.9, -2.2), slab(1, 13, 26, 10.6, T + 1, -2.2, .05)); carved.push(slab(2.3, .24, 26.6, 5.3, T + 7.5, -2.2), slab(2.7, .20, 27, 5.2, T + 7.75, -2.2)); for (let i = 0; i < 52; i++) carved.push(slab(.26, .22, .24, 4.25, T + 7.28, 10.4 - i * .5, 0)); wall.push(slab(7, 1.6, 27, 8.6, T + 8.6, -2.2)); paving.push(slab(7, 3.2, 14, 7.6, T - 4.4, -11));
// the gate at the bottom
wall.push(arch(4.4, 5.6, 1.3, 2.2, 2.9, -1.4, 6, -25.4)); carved.push(slab(5.0, .26, 1.8, -1.4, 11.7, -25.4), slab(4.6, .16, 1.55, -1.4, 9.0, -25.4)); for (let i = 0; i < 17; i++) for (const s of [-1, 1]) tile.push(new THREE.CylinderGeometry(.16, .18, 1.35, 10).rotateX(s * 1.12).translate(-3.78 + i * .297, 12.2, -25.4 + s * .56));
// rock under everything, islands, the bay
for (const [x, y, z, a, b, c] of [[-6, 4, 6, 6, 8, 9], [-8.5, 0, -4, 5, 6, 8], [-7, -1, -18, 5, 7, 9], [3, 0, -28, 8, 8, 7], [12, 4, -30, 9, 16, 9], [16, 10, -46, 12, 24, 14], [-1, 1, -30, 7, 4.4, 5]]) rock.push(boulder(x, y, z, a, b, c, 40));
for (const [x, z, s] of [[-34, -78, 5], [-41, -84, 3], [-14, -120, 5], [22, -150, 9]]) rock.push(boulder(x, 0, z, s * 1.5, s, s, 26, .5));
add(wall, M.wall); add(paving, M.paving); add(carved, M.carved); add(rock, M.rock); add(tile, M.tile);
const green = M.leaf(0x0d1a10, 0x35552a), red = M.leaf(0xa80f14, 0xf02a22), pine = M.leaf(0x0b150d, 0x2f4426);
leaves([...cypress(-5.6, 5.4, -14.5, 11.5, 1.35, 15000), ...cypress(-8.2, 3.5, -21, 9.5, 1.1, 9000)], .12, pine);
leaves([...crown(-4.6, 6.7, -21.2, 1.3, 1.0, 1.6, 2600), ...crown(-6.4, T - .6, 1.4, 1.0, 1.1, 2.4, 3600), ...crown(3.6, 7.0, -16, 1.0, 1.3, 1.8, 2600), ...crown(4.4, T + .5, -3.0, .7, .8, .8, 1500), ...crown(-7.4, 5, -9, 2.2, 1.5, 3, 4200)], .105, green);
leaves([...crown(-6.55, T - .1, 2.2, .9, .85, 1.7, 1700), ...crown(-4.7, 7.3, -20.6, 1.0, .7, 1.1, 700), ...crown(3.5, 7.7, -15.6, .8, .8, 1.2, 700)], .085, red);

// ---------------------------------------------------------------- boats
const hull = (l) => { const P = [], I = [], a = 18, b = 8; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { const t = i / a * 2 - 1, u = j / b * Math.PI, w = Math.pow(1 - t * t, .55) * l * .15, up = Math.pow(Math.abs(t), 3) * l * .13; P.push(t * l / 2, up + l * .07 - Math.sin(u) * l * .09, Math.cos(u) * w); } for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const k = i * (b + 1) + j; I.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
const sail = (l) => { const g = new THREE.PlaneGeometry(l * .52, l * .50, 10, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, l * .10 * Math.cos(p.getX(i) / l * 5) * Math.cos(p.getY(i) / l * 5)); g.computeVertexNormals(); return g.translate(0, l * .46, 0); };
M.wood.side = THREE.DoubleSide;
for (const [x, z, l, r] of [[-22, -52, 9, .5], [-9, -74, 9, .7], [-30, -118, 10, .4], [4, -138, 11, .6], [-58, -150, 11, .3], [-12, -200, 12, .5]]) { const g = new THREE.Group(); g.add(new THREE.Mesh(hull(l), M.wood), new THREE.Mesh(sail(l).rotateY(.5), M.sail), new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, l * .8, 8).translate(0, l * .4, -.05), M.wood)); g.position.set(x, .1, z); g.rotation.y = r; fleet.push(g); scene.add(g); }

// ---------------------------------------------------------------- sea, sky
const sea = Fn(() => {
  const p = positionWorld.xz, d = length(positionWorld.sub(cameraPosition)), t = time.mul(.22), l = log2(max(d, 8).div(26)).max(0), k = floor(l), f = fract(l);
  const waves = (s) => mx_noise_float(vec3(p.x.div(s.mul(2.6)), p.y.div(s.mul(.62)), t)).add(mx_noise_float(vec3(p.x.div(s.mul(.8)).add(9), p.y.div(s.mul(.22)), t.mul(1.6))).mul(.7));
  const w = mix(waves(k.exp2()), waves(k.add(1).exp2()), f), swell = mx_noise_float(vec3(p.x.div(70), p.y.div(26), t.mul(.3)));
  const deep = mix(color(0x0d3296), color(0x081f6a), smoothstep(30, 700, d).add(swell.mul(.5))), a = mix(deep, color(0x04103f), smoothstep(.12, .24, w).mul(.85)), b = mix(a, color(0x2a59bd), smoothstep(.34, .44, w.negate()).mul(.5));
  return mix(b, color(0xe4e9f2), smoothstep(.80, .86, w.negate()).mul(smoothstep(420, 40, d)));
})();
water = new THREE.Mesh(new THREE.CircleGeometry(3500, 64).rotateX(-Math.PI / 2), unlit(sea)); scene.add(water);
} else {
  // place two, the desert: dunes with drawn ripples, a serpent of bone plates, script in the sky
  const high = (x, z) => 4.2 * (1 - Math.abs(N.noise(x / 62 + .3, 4, z / 40 + .7)) * 2) + 1.5 * N.noise(x / 21, 9, z / 15) - 1.1 * Math.exp(-(x * x + z * z) / 90);
  T = high(0, 0); const g = new THREE.PlaneGeometry(900, 900, 420, 420).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, high(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const ripples = Fn(() => { const q = positionWorld.xz, d = length(positionWorld.sub(cameraPosition)), l = log2(max(d, 1).mul(.020)), k = floor(l), f = fract(l), w = mx_noise_float(q.mul(.21)).mul(1.5).add(mx_noise_float(q.mul(.8)).mul(.32)), lines = (s) => { const v = abs(fract(q.y.add(q.x.mul(.32)).add(w).div(s)).sub(.5)).mul(2); return smoothstep(.70, .93, v).mul(smoothstep(-.35, .15, mx_noise_float(vec2(q.x.div(s).mul(.18), q.y.div(s).mul(.6))))); }; return mix(lines(k.exp2()), lines(k.add(1).exp2()), smoothstep(.3, .9, f)); })();
  const sand = new THREE.Mesh(g, ink({ base: color(0xf1e4cb), tone: ripples.mul(.80).oneMinus().mul(mix(.93, 1.0, mx_noise_float(positionWorld.xz.mul(.05)))) })); sand.receiveShadow = sand.castShadow = true; scene.add(sand);
  const horn = (len, r, bend, seg = 9, sides = 7) => { const P = [], I = []; for (let j = 0; j <= seg; j++) for (let i = 0; i < sides; i++) { const t = j / seg, a = i / sides * 6.2832, rr = r * Math.pow(1 - t, .8) * (1 + .14 * Math.sin(a * 3 + t * 6)); P.push(Math.cos(a) * rr, bend * t * t * len + Math.sin(a) * rr * .8, -t * len); } for (let j = 0; j < seg; j++) for (let i = 0; i < sides; i++) { const a = j * sides + i, b = j * sides + (i + 1) % sides; I.push(a, a + sides, b, b, a + sides, b + sides); } const h = new THREE.BufferGeometry(); h.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); h.setIndex(I); h.computeVertexNormals(); return h; };
  // one vertebra: a ring of plates that point backwards, belly ribs, three back spines. The body is this one shape, drawn many times.
  const plates = []; for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 13; i++) { const a = -2.35 + (i + ring * .5) / 13 * 4.7; plates.push(horn(1.25 + .5 * rnd(), .30, .10, 5, 5).scale(1, .45, 1).rotateX(.42).translate(0, .82, ring * -.36).rotateZ(-a)); }
  for (const s of [-1, 1]) plates.push(horn(.9, .10, -.35, 6, 5).rotateX(-1.0).translate(s * .30, -.78, 0)); plates.push(new THREE.CylinderGeometry(.84, .84, .95, 14, 1, true).rotateX(Math.PI / 2)); for (const [q, l] of [[-.34, 1.3], [0, 1.9], [.34, 1.4]]) plates.push(horn(l, .13, .30).rotateX(.75).translate(0, .82, 0).rotateZ(q));
  const vertebra = mergeGeometries(plates.map((q) => bare(q).toNonIndexed())), path = new THREE.CatmullRomCurve3([[96, -6, -150], [78, 13, -128], [58, -5, -108], [34, -9, -98], [16, 9, -86], [-8, 12, -76], [-30, -6, -66], [-35, 2, -52], [-27, 19, -45], [-10, 27, -44], [4, 23, -42], [11, 15.5, -36], [12.5, 12.4, -30]].map((q) => new THREE.Vector3(...q)));
  const len = path.getLength(), n = Math.round(len / 1.35), bone = ink({ base: color(0xf0e6d6), tone: texture(stoneMap, positionGeometry.xz.mul(.6)).r.mul(.5).add(.5), space: positionGeometry.mul(3), facing: normalGeometry, side: THREE.DoubleSide }), body = new THREE.InstancedMesh(vertebra, bone, n), mm = new THREE.Matrix4(), look = new THREE.Vector3(), pos = new THREE.Vector3(), size = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  body.castShadow = body.receiveShadow = true; body.frustumCulled = false; scene.add(body);
  const head = new THREE.Group(), parts = [], jaw = [], skull = (a, b, c, x, y, z) => boulder(x, y, z, a, b, c, 26, .20);
  parts.push(skull(2.5, 1.5, 3.0, 0, .5, 0), skull(1.55, .95, 3.3, 0, .35, 3.6), skull(.95, .55, 1.0, 0, .9, 6.1)); jaw.push(skull(1.5, .5, 3.3, 0, 0, 3.2), skull(1.7, .7, 1.4, 0, .1, .2));
  for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) { parts.push(horn(.95 + (i % 3 === 0 ? .6 : 0), .15, .12).rotateX(-1.45).translate(s * (1.32 - i * .07), -.25, 1.6 + i * .56)); jaw.push(horn(.8 + (i % 4 === 1 ? .5 : 0), .13, .1).rotateX(1.45).translate(s * (1.2 - i * .06), .3, 1.4 + i * .54)); } for (let i = 0; i < 8; i++) parts.push(horn(3.2 + 2.2 * Math.sin(i * 1.9) ** 2 + (i < 2 ? 3.4 : 0), .38 - i * .02, .16).rotateX(.5 - i * .13).rotateY(s * (.15 + i * .13)).translate(s * (.7 + i * .20), 1.35 - i * .27, -.9)); parts.push(horn(1.8, .42, .05).rotateX(.5).translate(s * 1.05, 1.5, 2.2)); jaw.push(horn(1.7, .16, -.1).rotateY(s * .5).translate(s * 1.2, -.3, 1.2)); }
  const solid = (l) => { const o = new THREE.Mesh(mergeGeometries(l.map((q) => bare(q).toNonIndexed())), M.carved); o.castShadow = o.receiveShadow = true; return o; }, low = solid(jaw); low.position.y = -.9; head.add(solid(parts), low); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.30, 16, 12), unlit(color(0xff3a22))); e.position.set(s * 1.52, .95, 2.05); head.add(e); } head.scale.setScalar(1.12); scene.add(head);
  dragon = (t) => { for (let i = 0; i < n; i++) { const u = i / (n - 1), r = 2.75 * Math.pow(Math.sin(Math.min(1, u * 1.35 + .06) * 1.5708), .8) * (1 - .32 * smooth(.86, 1, u)); path.getPointAt(u, pos); path.getTangentAt(u, look); const sway = Math.sin(t * .8 - u * 22) * .55 * u; pos.y += sway; pos.x += Math.cos(t * .6 - u * 16) * .5 * u; mm.lookAt(look, new THREE.Vector3(), up); quat.setFromRotationMatrix(mm); body.setMatrixAt(i, mm.compose(pos, quat, size.set(r, r, 1.5 + r * .16))); if (i === n - 1) { head.position.copy(pos).addScaledVector(look, 1.2); head.lookAt(-3, T + 5.2, 6); } } body.instanceMatrix.needsUpdate = true; low.rotation.x = .50 + Math.sin(t * .7) * .07; };
  // script that belongs to no real language: joined strokes on a slanted sheet of sky
  const c = document.createElement("canvas"); c.width = 2048; c.height = 1024; const k = c.getContext("2d"); k.strokeStyle = "#fff"; k.lineCap = "butt"; k.lineJoin = "round"; for (let row = 0; row < 9; row++) for (let i = 0; i < 26; i++) { if (rnd() < .12) continue; const x = 44 + i * 78, y = 60 + row * 112, r = rnd(13, 27), a = Math.floor(rnd(0, 8)) * .7854; k.lineWidth = rnd(5, 9); k.beginPath(); k.arc(x, y, r, a, a + rnd(2.4, 5.6)); k.stroke(); for (let q = 0; q < 3; q++) { const b = a + q * 1.5708, u = rnd(0, r), v = r + rnd(6, 20); k.beginPath(); k.moveTo(x + Math.cos(b) * u, y + Math.sin(b) * u); k.lineTo(x + Math.cos(b) * v, y + Math.sin(b) * v); k.stroke(); } if (rnd() < .5) { k.beginPath(); k.arc(x, y, 5, 0, 6.3); k.fillStyle = "#fff"; k.fill(); } }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; const words = unlit(color(0xf0492e), { side: THREE.DoubleSide }); words.opacityNode = texture(t).a; words.alphaTest = .5; const sheet = new THREE.Mesh(new THREE.PlaneGeometry(560, 280), words); sheet.position.set(-70, 205, -520); sheet.rotation.set(.18, .22, -.14); scene.add(sheet);
}
function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
const sky = Fn(() => {
  const d = normalize(positionWorld.sub(cameraPosition)), h = d.y, base = mix(mix(color(0x4c86e2), color(0x1c55c4), smoothstep(0, .10, h)), color(0x0b3596), smoothstep(.08, .55, h));
  if (DESERT) return mix(color(0x23467f), color(0x0f2348), smoothstep(-.02, .45, h));
  const q = vec2(d.x.div(d.z.abs().add(.2)), h), puff = mx_noise_float(vec3(q.x.mul(5), h.mul(20), 3)).mul(.8).add(mx_noise_float(vec3(q.x.mul(19), h.mul(52), 8)).mul(.55)).add(mx_noise_float(vec3(q.x.mul(60), h.mul(150), 5)).mul(.38)).add(mx_noise_float(vec3(q.x.mul(190), h.mul(420), 2)).mul(.22));
  const band = smoothstep(.10, .012, h).mul(smoothstep(-.004, .012, h)), c = smoothstep(.02, .05, puff.add(band.mul(.62)).sub(.50)), shade = smoothstep(-.10, .06, mx_noise_float(vec3(q.x.mul(60).add(.1), h.mul(150).sub(.55), 5)).add(mx_noise_float(vec3(q.x.mul(190), h.mul(420), 2)).mul(.5)));
  const moon = normalize(vec3(-.30, .31, -1)), m = dot(d, moon), disc = smoothstep(.99885, .99892, m), pocks = mx_noise_float(d.mul(46)).add(mx_noise_float(d.mul(120)).mul(.5));
  return mix(mix(base, mix(color(0x5f86cf), color(0xf5e6da), shade), c), mix(color(0xb9bcc6), color(0xf6f4ee), smoothstep(-.12, .10, pocks)), disc);
})();
const dome = new THREE.Mesh(new THREE.SphereGeometry(3400, 48, 24), unlit(sky, { side: THREE.BackSide, depthWrite: false })); scene.add(dome);

// ---------------------------------------------------------------- people: the Athena model, and her own stone copy asleep in the cliff
const [glb, moves] = await Promise.all([new GLTFLoader().loadAsync("./vera.glb"), fetch("./moves.json").then((r) => r.json())]);
const her = glb.scene, bones = {}, cloak = [];
her.traverse((o) => { if (o.isBone) bones[o.name] = o; if (/^far/.test(o.name) || /^far/.test(o.parent?.name ?? "")) o.visible = false; if (o.isSkinnedMesh) { const s = o.material, map = s.map, c = map ? texture(map).rgb : vec3(.9), l = dot(c, vec3(.3, .6, .1)); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const m = ink({ base: mix(vec3(l), c, 1.25).mul(1.12), tone: smoothstep(.02, .30, l).mul(.3).add(.7), space: positionGeometry.mul(1), facing: normalGeometry, width: .0045, side: THREE.DoubleSide }); if (s.alphaTest) { m.opacityNode = texture(map).a; m.alphaTest = s.alphaTest; } if (s.normalMap) { m.normalMap = s.normalMap; m.normalScale = new THREE.Vector2(1.6, 1.6); } o.material = m; cloak.push(o); } });
const stand = new THREE.Group(); stand.add(her); stand.position.set(-1.0, T, 1.2); stand.rotation.y = Math.PI; scene.add(stand);
{ // a torn red half-cloak, placeholder for real cloth
  const P = [], I = [], w = 26, h = 22; for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const v = j / h, u = i / w, a = 2.2 + u * 2.75, fold = Math.sin(u * 34 + v * 2) * .020 * (.25 + v) + Math.sin(u * 13) * .015, r = .145 + .10 * Math.sin(Math.min(1, v * 3) * 1.57) + .14 * v * v + fold, tear = j === h ? .10 * Math.abs(Math.sin(i * 2.7)) + .05 * (i % 2) : 0; P.push(Math.sin(a) * r * 1.12, 1.475 - v * .86 + tear - .05 * Math.abs(u - .5), Math.cos(a) * r * .92 - .02); } for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * (w + 1) + i; I.push(k, k + w + 1, k + 1, k + 1, k + w + 1, k + w + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const o = new THREE.Mesh(g, ink({ base: color(0xc81d1a), space: positionGeometry, facing: normalGeometry, width: .003, side: THREE.DoubleSide })); o.castShadow = o.receiveShadow = true; stand.add(o); }
if (DESERT) { stand.position.set(0, T, 0); sun.target.position.set(-4, 6, -26); sun.position.copy(SUN).multiplyScalar(170).add(sun.target.position); Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, far: 420 }); sun.shadow.camera.updateProjectionMatrix(); }
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
function pose(name, sec) { const t = moves.takes[name], w = 1 + moves.joints.length * 4, f = (sec / t.seconds % 1) * (t.frames - 1), i = Math.floor(f), k = f - i; moves.joints.forEach((n, j) => { const b = bones[n], a = i * w + 1 + j * 4, c = (i + 1) * w + 1 + j * 4; if (b) b.quaternion.copy(qa.fromArray(t.pose, a).slerp(qb.fromArray(t.pose, c), k)); }); }
if (!DESERT) { // the sleeping face: her head geometry, 95 m tall, stone
  const src = cloak.filter((o) => o.visible).sort((a, b) => a.geometry.index.count - b.geometry.index.count), heads = [];
  for (const o of src) { if (o.material.alphaTest) continue; const g = o.geometry, sk = o.skeleton.bones, J = g.attributes.skinIndex, W = g.attributes.skinWeight, P = g.attributes.position, I = g.index, out = []; for (let i = 0; i < I.count; i += 3) { let ok = true; for (let k = 0; k < 3; k++) { const v = I.getX(i + k); let best = 0; for (let c = 1; c < 4; c++) if (W.getComponent(v, c) > W.getComponent(v, best)) best = c; if (!/Head|Jaw|Eye|Cheek|Lip|Mouth|Brow|Nose|Nub|Pony|Tongue|Chin/i.test(sk[J.getComponent(v, best)].name)) ok = false; } if (ok) for (let k = 0; k < 3; k++) { const v = I.getX(i + k); out.push(P.getX(v), P.getY(v), P.getZ(v)); } } if (out.length) { const h = new THREE.BufferGeometry(); h.setAttribute("position", new THREE.Float32BufferAttribute(out, 3)); heads.push(h); } }
  const g = mergeVertices(mergeGeometries(heads)); g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = 95 / (b.max.y - b.min.y); g.translate(-c.x, -b.min.y, -c.z).scale(s, s, s).rotateY(.55).translate(-6, 6, -330); g.computeVertexNormals();
  const cliff = []; for (const [x, y, z, a, d, e] of [[14, 20, -375, 60, 105, 50], [62, 10, -372, 60, 74, 55], [-48, -4, -385, 52, 50, 46], [118, 0, -400, 60, 48, 50], [-6, -8, -335, 50, 22, 34]]) cliff.push(boulder(x, y, z, a, d, e, 60, .42)); add([g, ...cliff], M.far, false);
  const temple = []; for (let i = 0; i < 6; i++) temple.push(new THREE.CylinderGeometry(.9, 1, 9, 12).translate(-52 + i * 4, 40, -352)); temple.push(new THREE.BoxGeometry(25, 2, 12).translate(-42, 45.5, -356), new THREE.BoxGeometry(27, 6, 14).translate(-42, 34, -356)); add(temple, M.carved, false);
}
scene.traverse((o) => { if (o.isMesh && o.position.z < -40) o.castShadow = false; });

// ---------------------------------------------------------------- the print: light becomes a few tones, shadows become ink
const main = pass(scene, camera, { samples: 4 }); main.setMRT(mrt({ output, albedo: vec4(1), shape: UNLIT }));
const light = main.getTextureNode("output"), albedo = main.getTextureNode("albedo"), shape = main.getTextureNode("shape"), depth = main.getTextureNode("depth");
const far = (q) => { const z = depth.sample(q).r; return float(.1 * 4000).div(float(4000).sub(z.mul(4000 - .1))); };
const print = Fn(() => {
  const q = screenUV, px = vec2(1).div(screenSize), A = albedo.sample(q), S = shape.sample(q), lit = light.sample(q).r, solid = smoothstep(.2, .5, length(S.xyz)), z = far(q);
  const e = px.mul(1.1), z1 = far(q.add(vec2(e.x, 0))), z2 = far(q.sub(vec2(e.x, 0))), z3 = far(q.add(vec2(0, e.y))), z4 = far(q.sub(vec2(0, e.y)));
  const bend = abs(z1.add(z2).sub(z.mul(2))).add(abs(z3.add(z4).sub(z.mul(2)))).div(z), n1 = shape.sample(q.add(e)).xyz, n2 = shape.sample(q.sub(e)).xyz, n3 = shape.sample(q.add(e.mul(vec2(1, -1)))).xyz, n4 = shape.sample(q.add(e.mul(vec2(-1, 1)))).xyz;
  const line = max(smoothstep(.012, .045, bend), smoothstep(.45, 1.0, length(n1.sub(n2)).add(length(n3.sub(n4)))).mul(.72)).mul(mix(1, .45, smoothstep(40, 400, z)));
  const day = smoothstep(.10, .17, lit), half = smoothstep(.58, .22, lit), t = A.a, h = S.a;
  const lightSide = A.rgb.mul(mix(.10, 1.04, t)).mul(half.mul(h).mul(.70).oneMinus()), ground = A.rgb.mul(.034).add(vec3(.0035, .0036, .0085)), scratch = A.rgb.mul(.15).mul(h).mul(smoothstep(.35, .9, t)), dark = max(ground.mul(t.mul(.9).add(.35)), scratch);
  const inked = mix(mix(dark, lightSide, day), vec3(.006, .005, .012), line.mul(.94)), flatCol = A.rgb, c = mix(flatCol, inked, solid);
  const p = screenCoordinate, g1 = hash(floor(p.x).add(floor(p.y).mul(4099))).sub(.5), g2 = mx_noise_float(vec3(p.div(1.7), 1)), g3 = mx_noise_float(vec3(p.div(5), 4)), grain = g1.mul(.09).add(g2.mul(.13)).add(g3.mul(.05)).mul(mix(1.25, .62, solid));
  return vec4(max(c.mul(grain.add(1)).add(grain.mul(.006)), 0), 1);
})();
const pipe = new THREE.RenderPipeline(renderer); pipe.outputColorTransform = false; pipe.outputNode = fxaa(renderOutput(print, THREE.NoToneMapping, THREE.SRGBColorSpace));

// ---------------------------------------------------------------- cameras and loop
const VIEWS = { dragon: [[1.3, T + 1.75, 4.6], [-2.2, T + 7.2, -24], 50],  start: [[-.3, T + 2.55, 6.6], [-2.6, T - .1, -14], 46], stairs: [[2.1, T + 5.4, 6.2], [-3.4, 6, -15], 50], hero: [[-2.3, T + 1.62, -1.5], [-.86, T + 1.22, 1.2], 34], cliff: [[-4.4, T + 1.9, -.5], [-9, 40, -330], 40] };
const [from, to, fov] = VIEWS[Q.get("view") ?? (DESERT ? "dragon" : "start")] ?? VIEWS.start; const eye = new THREE.Vector3(...from), aim = new THREE.Vector3(...to), at = new THREE.Vector3();
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
let mx = 0, my = 0; addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });
camera.fov = fov; camera.updateProjectionMatrix(); const times = []; let last = performance.now(), shown = 0; const still = Q.has("still"); globalThis.lab = { times, renderer, scene, camera };
renderer.setAnimationLoop((now) => {
  const dt = now - last; last = now; times.push(dt); if (times.length > 240) times.shift();
  pose("idle", still ? 1 : now / 1000); fleet.forEach((b, i) => { b.rotation.z = Math.sin(now / 1400 + i) * .03; b.position.y = .1 + Math.sin(now / 1700 + i * 2) * .12; });
  camera.position.copy(eye); at.copy(aim).sub(eye).applyAxisAngle(new THREE.Vector3(0, 1, 0), -mx * 1.1); at.y -= my * at.length() * .6; camera.lookAt(at.add(eye)); dome.position.copy(camera.position); water?.position.set(camera.position.x, 0, camera.position.z); dragon?.(still ? 2 : now / 1000);
  pipe.render();
  if (now - shown > 500) { shown = now; const s = [...times].sort((a, b) => a - b), i = renderer.info.render; label.textContent = `${Math.round(1000 / (s.reduce((a, b) => a + b, 0) / s.length))} FPS   slowest ${s[Math.floor(s.length * .99)]?.toFixed(1)} ms\n${renderer.domElement.width} × ${renderer.domElement.height}   ${i.drawCalls} draws   ${(i.triangles / 1000).toFixed(0)}k triangles`; }
});
