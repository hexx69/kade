// @ts-nocheck
// Look test: can the printed ink style run live in a browser? One sun, one shadow map, one composite pass. No bloom, no reflections, no ambient occlusion.
// ?view=start|stairs|hero|cliff  ?res=1.25  ?still
import * as THREE from "three/webgpu";
import { Fn, abs, attribute, bumpMap, cameraPosition, color, dot, float, floor, fract, hash, length, log2, max, min, mix, mrt, mx_noise_float, normalGeometry, normalView, normalWorld, normalize, output, pass, positionGeometry, positionWorld, pow, screenCoordinate, screenSize, screenUV, select, sin, smoothstep, texture, time, uv, vec2, vec3, vec4, renderOutput } from "three/tsl";
import { proofDevice, proofPresenter } from "./present-proof";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
const Q = new URLSearchParams(location.search), label = document.querySelector("#fps");
const capture = Q.has("capture"), powerPreference = "high-performance";
const proof = capture ? await proofDevice(powerPreference) : undefined;
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference, device: proof?.device });
renderer.setPixelRatio(Math.min(+(Q.get("res") ?? 1.5), devicePixelRatio * (Q.has("res") ? 9 : 1))); renderer.setSize(innerWidth, innerHeight);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(renderer.domElement); await renderer.init();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, .1, 4000);
const PLACE = Q.get("place") ?? "coast", DESERT = PLACE === "desert";
const SUN = (DESERT ? new THREE.Vector3(-.78, .50, .42) : new THREE.Vector3(-.72, .63, .29)).normalize();
const sun = new THREE.DirectionalLight(0xffffff, Math.PI); sun.position.copy(SUN).multiplyScalar(160).add(new THREE.Vector3(0, 6, -12)); sun.target.position.set(0, 6, -12); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 20, far: 320 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0002; sun.shadow.normalBias = .03; scene.add(sun, sun.target);
const load = new THREE.TextureLoader(), tone = async (n) => { const t = await load.loadAsync(`./${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
const [rockMap, stoneMap] = await Promise.all(["rock", "stone"].map(tone));
const sheets = DESERT ? [] : await Promise.all([
  "pave-grain", "pave-worn", "pave-fossil", "wall-chisel", "wall-weathered",
  "cliff-strata", "cliff-split", "frieze-ink", "capital-ink",
].map(tone));
const [paveA, paveB, paveC, wallA, wallB, cliffA, cliffB, frieze, capital] = sheets;
/** The face of a box a point belongs to, so patterns lie flat on walls and floors without texture coordinates. */
const flat = (p, n) => { const a = abs(n); return select(a.y.greaterThan(.62), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)); };
/** Engraver's lines that belong to the surface. Spacing doubles with distance, so they stay the same width on screen and never swim. */
const hatch = Fn(([q, dist, width]) => {
  const l = log2(max(dist, .5).mul(width)), k = floor(l), f = fract(l);
  const curl = mx_noise_float(q.mul(1.2)).mul(.074);
  const grain = q.x.add(q.y.mul(.83)).add(curl);
  const lines = (spacing) => {
    const cross = grain.div(spacing);
    const stem = q.y.sub(q.x.mul(.52)).div(spacing);
    const wiggle = mx_noise_float(vec2(floor(cross).mul(.73), stem.mul(.075))).mul(.39);
    const groove = abs(fract(cross.add(wiggle)).sub(.5)).mul(2);
    const gaps = smoothstep(-.05, .45, mx_noise_float(vec2(floor(cross).mul(.32), stem.mul(.12))));
    return smoothstep(.57, .89, groove).mul(gaps);
  };
  return mix(lines(k.exp2()), lines(k.add(1).exp2()), smoothstep(.23, .81, f));

});
const UNLIT = vec4(0, 0, 0, 0);
function ink({ base, tone = float(1), space = positionWorld, facing = normalWorld, strokeUV = null, width = .0052, ...rest }) {
  const m = new THREE.MeshLambertNodeMaterial(rest), d = length(positionWorld.sub(cameraPosition));
  m.colorNode = vec3(1); m.mrtNode = mrt({ albedo: vec4(base, tone), shape: vec4(normalView.mul(.5).add(.5), hatch(strokeUV ?? flat(space, facing), d, width)) });
  return m;
}
const unlit = (c, o = {}) => { const m = new THREE.MeshBasicNodeMaterial(o); m.colorNode = c; m.mrtNode = mrt({ albedo: vec4(c, 1), shape: UNLIT }); return m; };
const BONE = color(0xf3e4d1), WARM = color(0xd1ba9e);
const plain = (map, scale) => texture(map, flat(positionWorld, normalWorld).mul(scale)).r;
const variation = (q, frequency, offset = 0) => smoothstep(-.32, .28, mx_noise_float(q.mul(frequency).add(offset)));
function wash(a, b, scale, slope = 1) {
  const flatPoint = flat(positionWorld, normalWorld);
  const warp = mx_noise_float(flatPoint.mul(.58)).mul(.11);
  const q = flatPoint.add(vec2(warp, warp.mul(.36)));
  return mix(texture(a, q.mul(vec2(scale, scale * slope))).r,
    texture(b, q.mul(vec2(scale * .87, scale * slope * .92)).add(.37)).r, variation(q, .17));
}
const stoneInk = (a, b, scale, slope) => DESERT ? plain(stoneMap, .24) : wash(a, b, scale, slope);
const wallInk = stoneInk(wallA, wallB, .33);
const cliffInk = DESERT ? plain(rockMap, .08) : wash(cliffA, cliffB, .29, .62).mul(wash(wallB, cliffA, .84, .72).mul(.28).add(.72));
const path = positionWorld.xz;
const polished = smoothstep(.12, 2.4, abs(path.x.add(1.4).add(sin(path.y.mul(.35)).mul(.45))));
const pavingInk = DESERT ? wallInk : mix(wash(paveA, paveB, .25),
  texture(paveC, flat(positionWorld, normalWorld).mul(.33).add(mx_noise_float(path.mul(.19)).mul(.81)).add(.51)).r, variation(path, .33, 38).mul(.47));
function ornament(sheet, scale, height) {
  if (DESERT) return ink({ base: BONE, tone: wallInk });
  const drawing = plain(sheet, scale);
  const material = ink({ base: BONE, tone: drawing.mul(.83).add(.17) });
  material.normalNode = bumpMap(drawing, height);
  return material;
}
const M = {
  wall: ink({ base: mix(WARM, BONE, variation(positionWorld, .42)), tone: wallInk }),
  paving: ink({ base: mix(color(0xcbb69e), BONE, variation(positionWorld, .53).mul(.38).add(.54).add(polished.mul(.08))), tone: smoothstep(.25, .92, pavingInk).mul(.82).add(.18) }),
  carved: ink({ base: BONE, tone: wallInk.mul(.64).add(.36), width: .0068 }),
  shaft: ink({ base: BONE, tone: texture(DESERT ? stoneMap : wallB, uv().mul(vec2(2, .41))).r.mul(.57).add(.43),
    strokeUV: uv().mul(vec2(2.75, .16)), width: .0068 }),
  frieze: ornament(frieze, .68, .024),
  capital: ornament(capital, 1.25, .012),
  rock: ink({ base: mix(WARM, BONE, variation(positionWorld, .16)), tone: cliffInk, width: .0078 }),
  far: ink({ base: mix(color(0xa29a8b), color(0xe3d0b5), variation(positionWorld, .015)), tone: cliffInk.mul(.70).add(.3), width: .005 }),
  tile: ink({ base: color(0xc4492c), tone: plain(stoneMap, .6) }), wood: ink({ base: color(0x5b3a24), tone: plain(stoneMap, .5) }), sail: ink({ base: color(0xf4ece0), side: THREE.DoubleSide }),
  leaf: (a, b) => { const k = attribute("shade", "float"); return ink({ base: mix(color(a), color(b), k), tone: k.mul(.75).add(.35), side: THREE.DoubleSide }); },
};

const N = new ImprovedNoise(), ridge = (x, y, z, o = 4) => { let s = 0, a = .55, f = 1; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(N.noise(x * f, y * f, z * f)) * 2); a *= .5; f *= 2.1; } return s; };
let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
const bare = (g) => { const p = g.index ? g : mergeVertices(g); for (const k of Object.keys(p.attributes)) if (k !== "position" && k !== "normal") p.deleteAttribute(k); return p; };
const add = (list, m, shadow = true) => { const o = new THREE.Mesh(mergeGeometries(list.map((g) => { const b = bare(g).toNonIndexed(); return b; })), m); o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o; };
/** A stone block with worn edges: long sides are cut into pieces and nudged. */
function slab(w, h, d, x, y, z, wear = .018) {
  const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / .95)), Math.max(1, Math.ceil(h / 1.10)), Math.max(1, Math.ceil(d / .95))), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i) + x, b = p.getY(i) + y, c = p.getZ(i) + z, k = wear * N.noise(a * 2.3, b * 2.3, c * 2.3); const top = p.getY(i) > h / 2 - .001 ? Math.min(0, k) : k; p.setXYZ(i, a + k, b + top, c + k); }
  g.computeVertexNormals(); return g;
}
function column(x, y, z, h, r) {
  const seg = 64, rows = 5, P = [], I = [], U = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const t = j / rows, a = i / seg * Math.PI * 2, fl = Math.abs(Math.sin(a * 10)), rr = r * (1 - .15 * t * t) * (.915 + .085 * Math.pow(1 - fl, .7) * 1.0); P.push(x + Math.cos(a) * rr, y + .35 + t * (h - .85), z + Math.sin(a) * rr); U.push(i / seg, t * h); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const ring = (rr, hh, yy, s = 40) => new THREE.CylinderGeometry(rr, rr, hh, s).translate(x, yy, z);
  return [g, ring(r * 1.32, .12, y + .06), ring(r * 1.18, .12, y + .19), ring(r * 1.08, .10, y + .30), ring(r * 1.0, .08, y + h - .46), ring(r * 1.16, .14, y + h - .35), new THREE.BoxGeometry(r * 2.7, .28, r * 2.7).translate(x, y + h - .14, z)];
}
/** Wall with a round arch cut out, extruded. Runs along x, faces z. */
function arch(w, h, d, open, spring, x, y, z, ry = 0) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h); s.lineTo(w / 2, h);
  s.lineTo(w / 2, 0); s.lineTo(open / 2, 0); s.lineTo(open / 2, spring);
  s.absarc(0, spring, open / 2, 0, Math.PI, false);
  s.lineTo(-open / 2, 0); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -d / 2).rotateY(ry).translate(x, y, z);
}
function archStones(x, y, z, radius) {
  const stones = [], sections = 13;
  for (let i = 0; i < sections; i++) {
    const a = i * Math.PI / sections + .011, b = (i + 1) * Math.PI / sections - .011;
    const outer = radius + (i === 6 ? .36 : rnd(.22, .29));
    const block = new THREE.Shape();
    block.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
    block.absarc(0, 0, radius, a, b, false);
    block.lineTo(Math.cos(b) * outer, Math.sin(b) * outer);
    block.absarc(0, 0, outer, b, a, true);
    block.closePath();
    stones.push(new THREE.ExtrudeGeometry(block, {
      depth: .12, bevelEnabled: true, bevelThickness: .023, bevelSize: .021, bevelSegments: 1, curveSegments: 2,
    }).translate(x, y, z));
  }
  return stones;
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

const fleet = []; let T = 12, dragon = null;
if (!DESERT) {
const wall = [], carved = [], shafts = [], tile = [], capitals = [], friezes = [];
const foundation = ink({ base: color(0x716456), tone: wallInk });
add([
  slab(13, .34, 15, .5, T - .275, 5.5), slab(9, .4, 12, -1.5, 5.69, -20),
  slab(12.91, 6, 14.95, .55, T - 3.49, 5.47, .04), slab(8.95, 5.98, 11.95, -1.48, 2.59, -19.98, .03),
], foundation);
for (let i = 0; i < 20; i++) wall.push(slab(6.39, 1.0, .63, -1.2, T - .81 - i * .30, -2.34 - i * .60, .018));
for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { wall.push(slab(.55, 7, 2.02, -1.2 + s * 3.5, T - 4.5 - i * 1.02 + .55 + .9, -3 - i * 2.0, .03)); carved.push(slab(.75, .16, 2.06, -1.2 + s * 3.5, T - .4 - i * 1.02 + .8, -3 - i * 2.0, .02)); }
for (let i = 0; i < 11; i++) if (i > 1) { const x = -5.7, z = 12 - i * 1.25; carved.push(new THREE.LatheGeometry([[.12, 0], [.12, .08], [.06, .16], [.115, .34], [.06, .58], [.10, .66], [.10, .74]].map((q) => new THREE.Vector2(...q)), 18).translate(x, T, z)); } carved.push(slab(.42, .16, 13.6, -5.7, T + .82, 5.4), slab(.5, 1.05, .5, -5.7, T + .5, -1.6), slab(.62, .14, .62, -5.7, T + 1.08, -1.6));
carved.push(slab(.70, .15, 1.57, 2.34, T + .63, -1.61, .046));
wall.push(slab(.53, .24, 1.51, 2.34, T + .44, -1.61, .041));
friezes.push(slab(.55, .12, 1.53, 2.34, T + .279, -1.61, .019));
for (let i = 0; i < 7; i++) {
  const parts = column(5.2, T - (i > 3 ? 3 : 0), 8 - i * 3.3, 6.4 + (i > 3 ? 3 : 0), .46);
  capitals.push(parts.pop(), parts.pop());
  shafts.push(parts.shift());
  carved.push(...parts);
}
friezes.push(slab(1.6, .62, 26, 5.38, T + 6.85, -2.2)); wall.push( slab(1, 13, 26, 10.6, T + 1, -2.2, .05)); carved.push(slab(2.3, .24, 26.6, 5.3, T + 7.5, -2.2), slab(2.7, .20, 27, 5.2, T + 7.75, -2.2)); for (let i = 0; i < 52; i++) carved.push(slab(.26, .22, .24, 4.25, T + 7.28, 10.4 - i * .5, 0)); wall.push(slab(7, 1.6, 27, 8.6, T + 8.6, -2.2)); wall.push(slab(7, 3.2, 14, 7.6, T - 4.4, -11));
wall.push(arch(4.4, 5.6, 1.3, 2.2, 2.9, -1.4, 6, -25.4)); carved.push(...archStones(-1.4, 8.9, -24.79, 1.11), slab(5.0, .26, 1.8, -1.4, 11.7, -25.4), slab(4.6, .16, 1.55, -1.4, 9.0, -25.4)); for (let i = 0; i < 17; i++) for (const s of [-1, 1]) tile.push(new THREE.CylinderGeometry(.16, .18, 1.35, 10).rotateX(s * 1.12).translate(-3.78 + i * .297, 12.2, -25.4 + s * .56));
const relief = (await new GLTFLoader().loadAsync("./quay-relief.glb")).scene;
const reliefMaterials = {
  paving: M.paving, blocks: M.wall, cliff: M.rock, farCliff: M.far,
  thyme: ink({base: color(0x5b6342), side: THREE.DoubleSide}),
  thymeFlowers: ink({base: color(0x967b8f)}),
  petals: ink({base: color(0xb62220), side: THREE.DoubleSide}),
  cracks: ink({base: color(0x625043), side: THREE.DoubleSide}),
  foam: unlit(mix(color(0x70a4a7), color(0xdccfba),
    smoothstep(-.12, .52, mx_noise_float(positionWorld.xz.mul(14).add(time.mul(.6))))) , {side: THREE.DoubleSide}),
};
relief.traverse((mesh) => {
  if (!mesh.isMesh) return;
  mesh.material = reliefMaterials[mesh.name];
  mesh.receiveShadow = true;
  mesh.castShadow = !["cracks", "petals", "foam", "farCliff"].includes(mesh.name);
});
scene.add(relief);
add(wall, M.wall); add(carved, M.carved); add(tile, M.tile);
add(capitals, M.capital); add(friezes, M.frieze);
const pillars = new THREE.Mesh(mergeGeometries(shafts), M.shaft);
pillars.castShadow = pillars.receiveShadow = true;
scene.add(pillars);
const green = M.leaf(0x0d1a10, 0x35552a), red = M.leaf(0xa80f14, 0xf02a22), pine = M.leaf(0x0b150d, 0x2f4426);
leaves([...cypress(-6.7, 5.4, -14.5, 11.5, 1.35, 6900), ...cypress(-8.2, 3.5, -21, 9.5, 1.1, 4140)], .165, pine);
leaves([...crown(-4.6, 6.7, -21.2, 1.3, 1.0, 1.6, 1196), ...crown(-6.4, T - .6, 1.4, 1.0, 1.1, 2.4, 1656), ...crown(3.6, 7.0, -16, 1.0, 1.3, 1.8, 1196), ...crown(4.4, T + .5, -3.0, .7, .8, .8, 690), ...crown(-7.4, 5, -9, 2.2, 1.5, 3, 1932),
  ...crown(-5.95, T + .49, 6.75, .65, .52, 1.7, 1500),
  ...crown(4.72, T + 4.86, -1.88, .65, 1.05, .74, 1450),
  ...crown(5.08, T + 5.72, .03, .91, .54, 1.23, 1600)], .102, green);
leaves([...crown(-6.55, T - .1, 2.2, .9, .85, 1.7, 782), ...crown(-4.7, 7.3, -20.6, 1.0, .7, 1.1, 322), ...crown(3.5, 7.7, -15.6, .8, .8, 1.2, 322),
  ...crown(4.50, T + 4.84, -1.74, .48, .91, .61, 570),
  ...crown(4.83, T + 5.64, .37, .58, .45, .86, 660),
  ...crown(-5.81, T + .82, 6.03, .43, .34, 1.01, 580)], .083, red);
const branches = [];
for (const [x, y, z] of [[4.72, T + 5.25, -.6], [-5.81, T + .38, 6.5]]) {
  for (let i = 0; i < 9; i++) {
    const branch = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x + .24, y - .58, z),
      new THREE.Vector3(x, y, z + rnd(-.4, .4)),
      new THREE.Vector3(x + rnd(-.25, .07), y + rnd(.13, .81), z + rnd(-1.0, 1.0)),
    ]);
    branches.push(new THREE.TubeGeometry(branch, 8, rnd(.014, .029), 5, false));
  }
}
add(branches, M.wood);
const hull = (l) => { const P = [], I = [], a = 18, b = 8; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { const t = i / a * 2 - 1, u = j / b * Math.PI, w = Math.pow(1 - t * t, .55) * l * .15, up = Math.pow(Math.abs(t), 3) * l * .13; P.push(t * l / 2, up + l * .07 - Math.sin(u) * l * .09, Math.cos(u) * w); } for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const k = i * (b + 1) + j; I.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
const sail = (l) => {
  const g = new THREE.PlaneGeometry(l * .53, l * .49, 15, 12), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = .5 + p.getX(i) / (l * .53), v = .5 + p.getY(i) / (l * .49);
    p.setXYZ(i, p.getX(i) * (1 - v * .50), p.getY(i) + l * (.12 * u + .06 * Math.sin(u * Math.PI)),
      l * .13 * Math.sin(u * Math.PI) * Math.sin((v * .79 + .12) * Math.PI));
  }
  g.computeVertexNormals();
  return g.translate(0, l * .47, 0);
};
M.wood.side = THREE.DoubleSide;
for (const [x, z, l, r] of [[-14.5, -31, 7.7, -1.1], [-22, -52, 9, .5], [-9, -74, 9, .7], [-30, -118, 10, .4], [4, -138, 11, .6], [-58, -150, 11, .3], [-12, -200, 12, .5]]) { const g = new THREE.Group(); g.add(new THREE.Mesh(hull(l), M.wood), new THREE.Mesh(sail(l).rotateY(-.91), M.sail), new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, l * .8, 8).translate(0, l * .4, -.05), M.wood)); g.position.set(x, .1, z); g.rotation.y = r; fleet.push(g); scene.add(g); }
const shoals = document.createElement("canvas");
shoals.width = shoals.height = 256;
const coast = shoals.getContext("2d");
coast.fillRect(0, 0, 256, 256);
for (const [x, z, rx, rz] of [
  [-6, 2, 12, 18], [-15.5, -14, 5.6, 5], [-9, -10, 13, 21], [-4, -23, 15, 18], [-15, -23, 16, 7], [12, -32, 19, 18],
  [17, -47, 18, 19], [-34, -79, 11, 9], [-42, -84, 7, 7], [-14, -121, 12, 9], [22, -150, 17, 14],
]) {
  coast.save();
  coast.translate((x + 125) * 1.024, (125 - z - 65) * 1.024);
  coast.scale(rx * 1.024, rz * 1.024);
  const fade = coast.createRadialGradient(0, 0, .30, 0, 0, 1);
  fade.addColorStop(0, "white"); fade.addColorStop(1, "transparent");
  coast.fillStyle = fade; coast.fillRect(-1, -1, 2, 2);
  coast.restore();
}
const shoalMap = new THREE.CanvasTexture(shoals);
const sea = Fn(() => {
  const p = positionWorld.xz, d = length(positionWorld.sub(cameraPosition));
  const clock = time.mul(.36), t = clock.mul(.53);
  const coastUV = p.add(vec2(125, 190)).div(250);
  const edge = smoothstep(.01, .09, min(coastUV.x, coastUV.y))
    .mul(smoothstep(.01, .09, min(coastUV.x.oneMinus(), coastUV.y.oneMinus())));
  const shallow = texture(shoalMap, coastUV).r.mul(edge);
  const wind = mx_noise_float(vec3(p.x.div(42), p.y.div(23), t.mul(.5)));
  const bent = p.y.mul(1.48).add(p.x.mul(.12)).add(mx_noise_float(p.mul(.19)).mul(1.7));
  const phase = sin(bent.add(clock));
  const swell = smoothstep(-.4, .75, phase);
  const strokes = mx_noise_float(vec3(p.x.mul(.38), p.y.mul(1.9), t))
    .add(mx_noise_float(vec3(p.x.mul(1.9), p.y.mul(6), t)).mul(.48).mul(smoothstep(165, 38, d)));
  const base = mix(color(0x0b296f), color(0x326f70), smoothstep(.04, .65, shallow));
  const side = mix(base, color(0x081c44), swell.mul(.37).add(wind.mul(.18)));
  const lanes = smoothstep(-.28, .37, mx_noise_float(vec3(p.x.mul(.16), p.y.mul(.073), t.mul(.43))));
  const marks = smoothstep(.23, .44, strokes).mul(smoothstep(410, 40, d)).mul(lanes.mul(.58).add(.42));
  const glints = mix(color(0x446a9a), color(0x8eada3), shallow);
  return mix(side, glints, marks.mul(.46).add(smoothstep(.86, .98, phase).mul(.16)));
})();
const waterMaterial = unlit(sea);
const p = positionGeometry;
const swell = sin(p.z.mul(.29).add(p.x.mul(.077)).add(time.mul(.57))).mul(.13)
  .add(sin(p.z.mul(.58).sub(p.x.mul(.19)).add(time.mul(.84))).mul(.047));
const shoreWeight = texture(shoalMap, p.xz.add(vec2(125, 190)).div(250)).level(0).r;
waterMaterial.positionNode = p.add(vec3(0, swell.mul(shoreWeight.mul(.86).oneMinus()), 0));
const basin = new THREE.PlaneGeometry(7200, 7200, 132, 144).rotateX(-Math.PI / 2);
const waterPositions = basin.attributes.position;
for (let i = 0; i < waterPositions.count; i++) {
  const project = (coordinate) => coordinate * (.023 + .977 * (Math.abs(coordinate) / 3600) ** 2);
  waterPositions.setXYZ(i, project(waterPositions.getX(i)), 0, project(waterPositions.getZ(i)) - 90);
}
const water = new THREE.Mesh(basin, waterMaterial);
scene.add(water);
// Sand shelves show through the inlet above the tide line.
const beach = new THREE.PlaneGeometry(9, 15, 36, 54).rotateX(-Math.PI / 2);
const sandPositions = beach.attributes.position;
for (let i = 0; i < sandPositions.count; i++) {
  const x = sandPositions.getX(i), z = sandPositions.getZ(i);
  const bank = Math.exp(-(((x + .6) / 2.9) ** 2 + ((z - .7) / 5.1) ** 2));
  const ripple = Math.sin(z * 18 + x * 3 + N.noise(x, 0, z) * 3);
  sandPositions.setXYZ(i, x - 7.5, bank * (.97 + ripple * .034) - .33, z - 20);
}
beach.computeVertexNormals();
const sandQ = positionWorld.xz;
const sandTone = pavingInk.mul(.38).add(.62).mul(sin(sandQ.y.mul(36).add(mx_noise_float(sandQ.mul(.76)).mul(4)))
  .mul(.05).add(.95));
const bank = new THREE.Mesh(beach, ink({ base: color(0xcbb895), tone: sandTone }));
bank.receiveShadow = bank.castShadow = true; scene.add(bank);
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
const stand = new THREE.Group();
const dummy = ink({ base: color(0x786858), tone: float(.84) });
function mannequinPart(geometry, x, y, z, tilt = 0) {
  const part = new THREE.Mesh(geometry, dummy);
  part.position.set(x, y, z); part.rotation.z = tilt;
  part.castShadow = part.receiveShadow = true;
  stand.add(part);
}
const oval = (x, y, z) => new THREE.SphereGeometry(1, 16, 11).scale(x, y, z);
mannequinPart(oval(.105, .142, .104), 0, 1.63, 0);
mannequinPart(oval(.19, .29, .116), 0, 1.21, 0);
mannequinPart(oval(.15, .18, .11), 0, .89, 0);
for (const side of [-1, 1]) {
  mannequinPart(oval(.063, .29, .071), side * .192, 1.08, 0, side * .12);
  mannequinPart(oval(.075, .40, .079), side * .092, .49, 0, side * .027);
  mannequinPart(oval(.066, .055, .13), side * .102, .054, .045);
}
stand.position.set(DESERT ? 0 : -1, T, DESERT ? 0 : 1.18);
scene.add(stand);
if (DESERT) {
  sun.target.position.set(-4, 6, -26);
  sun.position.copy(SUN).multiplyScalar(170).add(sun.target.position);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, far: 420 });
  sun.shadow.camera.updateProjectionMatrix();
}
scene.traverse((o) => { if (o.isMesh && o.position.z < -40) o.castShadow = false; });
const main = pass(scene, camera, { samples: 1 }); main.setMRT(mrt({ output, albedo: vec4(1), shape: UNLIT }));
const light = main.getTextureNode("output"), albedo = main.getTextureNode("albedo"), shape = main.getTextureNode("shape"), depth = main.getTextureNode("depth");
const far = (q) => { const z = depth.sample(q).r; return float(.1 * 4000).div(float(4000).sub(z.mul(4000 - .1))); };
const print = Fn(() => {
  const q = screenUV, px = vec2(1).div(screenSize), A = albedo.sample(q), S = shape.sample(q), lit = light.sample(q).r, solid = smoothstep(.2, .5, length(S.xyz)), z = far(q);
  const e = px.mul(mix(1.45, .57, smoothstep(7, 130, z))), z1 = far(q.add(vec2(e.x, 0))), z2 = far(q.sub(vec2(e.x, 0))), z3 = far(q.add(vec2(0, e.y))), z4 = far(q.sub(vec2(0, e.y)));
  const bend = abs(z1.add(z2).sub(z.mul(2))).add(abs(z3.add(z4).sub(z.mul(2)))).div(z), n1 = shape.sample(q.add(e)).xyz, n2 = shape.sample(q.sub(e)).xyz, n3 = shape.sample(q.add(e.mul(vec2(1, -1)))).xyz, n4 = shape.sample(q.add(e.mul(vec2(-1, 1)))).xyz;
  const line = max(smoothstep(.012, .045, bend), smoothstep(.45, 1.0, length(n1.sub(n2)).add(length(n3.sub(n4)))).mul(.72)).mul(mix(1, .45, smoothstep(40, 400, z)));
  const day = smoothstep(.10, .17, lit), half = smoothstep(.73, .20, lit), t = A.a, h = S.a;
  const lightSide = A.rgb.mul(mix(.075, 1.04, t)).mul(half.mul(h).mul(.59).oneMinus());
  const edgeLight = smoothstep(.024, .115, lit);
  const ground = vec3(.006, .0065, .006);
  const scratch = A.rgb.mul(.095).mul(edgeLight.mul(.65).add(.35)).mul(smoothstep(.53, .87, h)).mul(smoothstep(.22, .85, t));
  const dark = ground.add(scratch);
  const inked = mix(mix(dark, lightSide, day), vec3(.006, .005, .012), line.mul(.94)), flatCol = A.rgb, c = mix(flatCol, inked, solid);
  const p = screenCoordinate, g1 = hash(floor(p.x).add(floor(p.y).mul(4099))).sub(.5), g2 = mx_noise_float(vec3(p.div(1.7), 1)), g3 = mx_noise_float(vec3(p.div(5), 4)), grain = g1.mul(.09).add(g2.mul(.13)).add(g3.mul(.05)).mul(mix(1.25, .62, solid));
  return vec4(max(c.mul(grain.add(1)).add(grain.mul(.006)), 0), 1);
})();
const presenter = capture && renderer.backend.isWebGPUBackend ? proofPresenter(renderer) : null;
const pipe = new THREE.RenderPipeline(renderer); pipe.outputColorTransform = false; pipe.outputNode = fxaa(renderOutput(print, THREE.NoToneMapping, THREE.SRGBColorSpace));
const VIEWS = { dragon: [[1.3, T + 1.75, 4.6], [-2.2, T + 7.2, -24], 50],  start: [[-.35, T + 2.9, 5.6], [-2.8, T - .73, -14], 48], stairs: [[1.15, T + 3.5, 2.1], [-2.3, 6.8, -17], 48], hero: [[-2.3, T + 1.62, -1.5], [-.86, T + 1.22, 1.2], 34], cliff: [[-4.4, T + 1.9, -.5], [-9, 40, -330], 40] };
const [from, to, fov] = VIEWS[Q.get("view") ?? (DESERT ? "dragon" : "start")] ?? VIEWS.start; const eye = new THREE.Vector3(...from), aim = new THREE.Vector3(...to), at = new THREE.Vector3();
const lift = new THREE.Vector3(-1.5, -.65, -2), pan = new THREE.Vector3(-.45, -.12, -1.2), upAxis = new THREE.Vector3(0, 1, 0);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
let mx = 0, my = 0; addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });
camera.fov = fov; camera.updateProjectionMatrix(); const times = []; let last = null, shown = 0; const still = Q.has("still");
let tracking = null;
globalThis.lab = { times, renderer, scene, camera, adapter: proof?.adapter, surface: presenter?.canvas ?? renderer.domElement, cameraMove: () => { tracking = performance.now(); } };
renderer.setAnimationLoop((now) => {
  fleet.forEach((b, i) => { b.rotation.z = Math.sin(now / 1400 + i) * .03; b.position.y = .1 + Math.sin(now / 1700 + i * 2) * .12; });
  const u = tracking === null ? 0 : smooth(0, 10, (now - tracking) / 1000);
  camera.position.copy(eye).addScaledVector(lift, u);
  at.copy(aim).sub(eye).applyAxisAngle(upAxis, -mx * 1.1); at.y -= my * at.length() * .6; camera.lookAt(at.add(eye).addScaledVector(pan, u)); dome.position.copy(camera.position); dragon?.(still ? 2 : now / 1000);
  if (presenter) {
    if (!presenter.render(pipe)) return;
  } else {
    renderer.info.reset();
    pipe.render();
  }
  if (last !== null && now > last) times.push(now - last);
  last = now;
  if (times.length > 240) times.shift();
  if (now - shown > 500) { shown = now; const s = [...times].sort((a, b) => a - b), i = renderer.info.render; label.textContent = `${s.length ? Math.round(1000 / (s.reduce((a, b) => a + b, 0) / s.length)) : "…"} FPS   slowest ${s[Math.floor(s.length * .99)]?.toFixed(1) ?? "…"} ms\n${renderer.domElement.width} × ${renderer.domElement.height}   ${renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL2"}   ${i.drawCalls} draws   ${(i.triangles / 1000).toFixed(0)}k triangles`; }
});
