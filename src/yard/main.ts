// @ts-nocheck  (look prototype: three's node types are not worth fighting while the picture is being found)
import * as THREE from "three/webgpu";
import { Fn, float, vec2, vec3, vec4, color, texture, uv, positionWorld, normalWorld, normalMap, mix, smoothstep, clamp, pow, dot, max, mx_noise_float, mx_fractal_noise_float, reflector, pass, mrt, output, normalView, velocity, screenUV, builtinAOContext, uniform, cameraPosition, renderOutput, fog, positionView, exp, vec2 as v2, hash, instanceIndex, attribute, time, sin, positionLocal } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { traa } from "three/addons/tsl/display/TRAANode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { build, height, nearRoad, road, wind } from "./coast.ts";
import { loadCar, sound, skyShadow } from "./car.ts";

const Q = new URLSearchParams(location.search), base = "/yard/";
const bar = document.getElementById("p"), hint = document.getElementById("h");
const manager = new THREE.LoadingManager(); manager.onProgress = (_u, a, b) => { bar.style.width = (100 * a / b) + "%"; };
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = Number(Q.get("exp") ?? .72);
document.body.prepend(renderer.domElement); await renderer.init();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, .1, 1600);

// ---- loading ---------------------------------------------------------------------------------------------------------------
const gl = new GLTFLoader(manager), tl = new THREE.TextureLoader(manager), cache = new Map();
const gltf = (n, lite) => cache.get(n + lite) ?? cache.set(n + lite, gl.loadAsync(`${base}models/${n}/${lite ? (typeof lite === "string" ? lite : "lite") + ".glb" : n + ".gltf"}`).then((g) => {
  g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; const m = o.material; if (m.map) m.map.anisotropy = 8;
    if (m.transparent || m.alphaTest) { m.transparent = false; m.alphaTest = .42; m.side = THREE.DoubleSide; m.forceSinglePass = true; } } });
  if (n === "barrel_03") g.scene.traverse((o) => { if (o.isMesh) { const t = texture(o.material.map), r = texture(o.material.roughnessMap), l = dot(t.rgb, vec3(.3, .59, .11)), m = new THREE.MeshStandardNodeMaterial(); const w = smoothstep(.42, .66, mx_fractal_noise_float(positionWorld.mul(4.5), 4).mul(.5).add(.5)); m.colorNode = mix(vec3(l).mul(vec3(.50, .60, .66)), vec3(.16, .062, .024).mul(l.mul(2).add(.4)), w); m.roughnessNode = mix(r.g, float(.92), w); m.metalnessNode = float(0); m.normalMap = o.material.normalMap; o.material = m; } });
  if (n === "stone_01") g.scene.traverse((o) => { if (o.isMesh) { const t = texture(o.material.map), m = new THREE.MeshStandardNodeMaterial({ roughness: .55 }); m.colorNode = vec3(dot(t.rgb, vec3(.3, .59, .11))).mul(vec3(.62, .60, .55)); o.material = m; } });
  if (n.startsWith("rollershutter_door")) g.scene.traverse((o) => { if (o.isMesh) { o.material.color.set(0x8f897b); o.material.roughness = 1; } }); if (n.startsWith("rollershutter_window")) g.scene.traverse((o) => { if (o.isMesh) o.material.color.set(0x9c9d99); });
  if (/tree|fir_/.test(n)) g.scene.traverse((o) => { if (o.isMesh) { const up = smoothstep(.3, 9, positionLocal.y); o.material.positionNode = wind(up.mul(up).mul(.34), /leaves|twigs/.test(o.material.name) ? up.mul(.022) : 0); } }); else if (/grass|weed|nettle|fern|shrub|dandelion|celandine/.test(n)) g.scene.traverse((o) => { if (o.isMesh) o.material.positionNode = wind(smoothstep(0, .9, positionLocal.y).mul(.07), smoothstep(0, .6, positionLocal.y).mul(.004)); });
  return g.scene; })).get(n + lite);
const tex = (n, k, metres, srgb) => { const t = tl.load(`${base}tex/${n}/${k}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / metres, 1 / metres); t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const set = (n, m) => ({ d: tex(n, "diff", m, true), n: tex(n, "nor", m), r: tex(n, "arm", m) });
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ran = (a, b) => a + (b - a) * rnd();

// ---- light: a photographed misty morning, plus the sun it contains ------------------------------------------------------------
const sky = await new HDRLoader(manager).loadAsync(`${base}sky/${Q.get("sky") ?? "kloppenheim_06_puresky"}.hdr`);
sky.mapping = THREE.EquirectangularReflectionMapping; scene.environment = sky; scene.background = sky; scene.backgroundBlurriness = 0;
const skyTurn = Number(Q.get("turn") ?? 2.2); scene.environmentRotation.y = scene.backgroundRotation.y = skyTurn; scene.environmentIntensity = 1.0; scene.backgroundIntensity = 1.0;
const sun = new THREE.DirectionalLight(0xffcf9c, 4.4); sun.position.set(-21, 9.5, 14); sun.target.position.set(1, 0, -2); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; sun.shadow.radius = 3.2;
scene.add(sun, sun.target);
const mist = color(0x8d9aa4); scene.fogNode = fog(mist, float(1).sub(exp(positionView.z.negate().sub(19).max(0).mul(-.0031))));

// ---- materials ----------------------------------------------------------------------------------------------------------------
const grime = (strength, foot = .9) => { // damp and dirt climb from the ground, streaks run from the top
  const n = mx_fractal_noise_float(positionWorld.mul(vec3(1.1, .55, 1.1)), 4).mul(.5).add(.5), y = positionWorld.y;
  const low = smoothstep(float(foot).add(n.mul(.9)), 0, y), run = mx_noise_float(vec3(positionWorld.x.add(positionWorld.z).mul(5.5), y.mul(.35), 3)).mul(.5).add(.5);
  return clamp(low.mul(.85).add(smoothstep(.55, .95, run).mul(.32)).add(n.sub(.5).mul(.35)).mul(strength), 0, 1); };
function surface(n, metres, o = {}) {
  const s = set(n, metres), m = new THREE.MeshStandardNodeMaterial({ side: o.side ?? THREE.FrontSide }), g = grime(o.grime ?? .8, o.foot), t = texture(s.d), r = texture(s.r);
  const lum = dot(t.rgb, vec3(.3, .59, .11)); let c = mix(vec3(lum), t.rgb, float(o.sat ?? 1)).mul(color(o.tint ?? 0xffffff)); if (o.gain) c = c.mul(o.gain);
  const moss = smoothstep(.52, .8, mx_fractal_noise_float(positionWorld.mul(2.3), 4).mul(.5).add(.5)).mul(smoothstep(1.3, 0, positionWorld.y)).mul(o.moss ?? 0);
  m.colorNode = mix(mix(c, c.mul(vec3(.36, .33, .27)), g), vec3(.055, .085, .025), moss); m.roughnessNode = mix(r.g.mul(o.rough ?? 1), float(.95), moss); m.metalnessNode = float(0);
  m.normalNode = normalMap(texture(s.n), vec2(o.bump ?? 1)); m.aoNode = r.r; return m; }
const brickA = surface("brick_wall_001", 1.32, { grime: .8, moss: .8, sat: .42, tint: 0xd6bf9f, bump: 1.3 }), brickB = surface("brick_wall_10", 1.5, { grime: .7, moss: .8, sat: .7, gain: 1.75, tint: 0xf0dccb, bump: 1.4 }), stone = surface("concrete_wall_008", 2.7, { grime: 1, foot: .2, moss: 0, tint: 0xa9aaa6 });
const paint = surface("weathered_planks", 2, { grime: .35, foot: .1, gain: 1.0 }); { const s = set("rough_wood", 1.4), t = texture(s.d); const chip = smoothstep(.40, .62, mx_fractal_noise_float(positionWorld.mul(vec3(5, 5, 5)), 4).mul(.5).add(.5).add(t.r.mul(.25)).sub(.08)); paint.colorNode = mix(vec3(.60, .60, .57).mul(t.r.mul(.7).add(.68)), t.rgb.mul(.8), chip); }
const wood = surface("rough_wood", 1.4, { grime: .55, foot: .3, tint: 0xb7aa98 }), dark = new THREE.MeshStandardNodeMaterial({ color: 0x0c0d0e, roughness: 1 });

// ---- building -----------------------------------------------------------------------------------------------------------------
const mesh = (g, m, x = 0, y = 0, z = 0, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
function metricUV(g) { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)); if (b > .7) u.setXY(i, p.getX(i), p.getZ(i)); else if (a > .7) u.setXY(i, p.getZ(i), p.getY(i)); else u.setXY(i, p.getX(i), p.getY(i)); } return g; }
const grain = (g, w, h) => { if (w > h * 1.5) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i)); } return g; };
const box = (w, h, d, m, x, y, z, ry = 0) => { const g = metricUV(new THREE.BoxGeometry(w, h, d)); if (m === wood || m === paint) { grain(g, w, h); const u = g.attributes.uv, a = Math.abs(x * 7.3 + y * 3.1) % 3; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) + a, u.getY(i) + a * .6); } return mesh(g, m, x, y, z, ry); };
function wall(points, holes, m, x, z, ry = 0, t = .3) { const s = new THREE.Shape(points.map((p) => new THREE.Vector2(...p))); for (const [a, b, w, h] of holes) s.holes.push(new THREE.Path([[a, b], [a, b + h], [a + w, b + h], [a + w, b]].map((p) => new THREE.Vector2(...p))));
  return mesh(metricUV(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t)), m, x, 0, z, ry); }
const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
// garage: 12 wide, 9 deep, 5 high, at x 1..13
wall(rect(12, 5), [[1.5, 0, 3.24, 2.75], [9.6, 0, .98, 2.1]], brickA, 1, 0); wall(rect(9, 5), [], brickA, 1, -9, -Math.PI / 2); wall(rect(9, 5), [], brickA, 13, 0, Math.PI / 2); box(12, 5, .3, brickA, 7, 2.5, -8.9);
box(12.5, .42, .42, stone, 7, 5.1, -.08); box(.42, .42, 9.4, stone, 1.02, 5.1, -4.6); box(.42, .42, 9.4, stone, 12.98, 5.1, -4.6); box(12, .12, 9, dark, 7, 4.8, -4.5);
box(4.0, .34, .2, stone, 4.12, 2.92, .02); box(1.4, .22, .16, stone, 11.1, 2.2, .02);
// inside of the garage, so the open door shows depth
box(6.4, .02, 8.4, surface("garage_floor", 1.9, { grime: .3, foot: 0 }), 4.4, .012, -4.4); box(6.4, 3.2, .1, surface("plastered_wall_04", 3.2, { grime: .7 }), 4.4, 1.6, -7.2); box(.1, 3.2, 8, surface("plastered_wall_04", 3.2, { grime: .7 }), 7.6, 1.6, -4.2);
// low house, x -8.2..1, with a pitched roof
wall(rect(9.2, 2.75), [[3.0, .95, 2.1, 1.35], [6.2, .95, 1.6, 1.35]], brickB, -8.2, .9); wall([[0, 0], [6.4, 0], [6.4, 2.75], [3.2, 4.75], [0, 2.75]], [], brickB, -8.2, -5.5, -Math.PI / 2); box(.3, 2.75, 1, brickB, 1.0, 1.375, .4);
for (const [x, w] of [[-5.2, 2.1], [-2.0, 1.6]]) { const cx = x + w / 2; for (const [bw, bh, bx, by] of [[w + .16, .1, 0, .95], [w + .16, .1, 0, 2.3], [.09, 1.35, -w / 2 + .02, 1.62], [.09, 1.35, w / 2 - .02, 1.62], [.07, 1.35, w * .08, 1.62]]) box(bw, bh, .13, paint, cx + bx, by, .84); box(w + .3, .07, .3, stone, cx, .9, .92); }
box(9.6, .3, .06, paint, -3.6, 2.72, 1.13);
{ // roof tiles are real tiles
  const w = .235, l = .36, sh = new THREE.Shape(), prof = []; for (let i = 0; i <= 14; i++) { const a = i / 14; prof.push([a * w, .032 * Math.sin(a * Math.PI * 2 - .6) + .016 * a]); }
  prof.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); [...prof].reverse().forEach(([x, y]) => sh.lineTo(x, y - .014));
  const g = new THREE.ExtrudeGeometry(sh, { depth: l, bevelEnabled: false }), m = new THREE.MeshPhysicalNodeMaterial({ roughness: .5, clearcoat: .25, clearcoatRoughness: .35 });
  const per = hash(instanceIndex), n = mx_fractal_noise_float(positionWorld.mul(3), 4).mul(.5).add(.5); m.colorNode = mix(mix(vec3(.030, .040, .054), vec3(.068, .080, .096), per), vec3(.050, .062, .022), smoothstep(.50, .74, n).mul(.85)); m.roughnessNode = mix(float(.38), float(.95), smoothstep(.45, .75, n));
  const slope = Math.atan2(2, 3.2), len = 3.95, rows = Math.ceil(len / .30), cols = Math.ceil(9.8 / (w - .02));
  for (const side of [1, -1]) { const im = new THREE.InstancedMesh(g, m, rows * cols), o = new THREE.Object3D(); let k = 0; o.rotation.order = "YXZ";
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const d = r * .30; o.position.set(-8.55 + c * (w - .02) + ran(-.004, .004), 2.72 + d * Math.sin(slope) + .06 + ran(0, .007), -2.3 + side * (3.45 - d * Math.cos(slope)) ); o.rotation.set(slope * 1 - .045, side > 0 ? 0 : Math.PI, ran(-.012, .012)); if (side < 0) o.position.x += w; o.rotation.x = -(-slope) - .045; o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
    im.castShadow = im.receiveShadow = true; im.geometry = g; scene.add(im); if (side > 0) im.name = "roof"; }
  for (const side of [1, -1]) { const b = box(9.7, .05, len + .1, dark, -3.75, 3.72, -2.3 + side * 1.65); b.rotation.x = side * slope; }
  const cap = new THREE.CylinderGeometry(.13, .13, .4, 14, 1, false, 0, Math.PI); for (let i = 0; i < 25; i++) { const c = mesh(cap, m, -8.4 + i * .385, 4.80, -2.3); c.rotation.set(0, 0, Math.PI / 2 + .03); c.rotation.x = 0; }
  for (const side of [1, -1]) { const b = box(.06, .24, len + .25, paint, -8.62, 3.68, -2.3 + side * 1.65); b.rotation.x = side * slope; }
}
// ---- ground: concrete breaking up into earth, with standing water ---------------------------------------------------------------
{ const g = new THREE.PlaneGeometry(50, 36, 1, 1).rotateX(-Math.PI / 2).translate(1, 0, 3); { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), -p.getZ(i)); }
  const A = set("concrete_floor_damaged_01", 5), B = set("brown_mud_02", 1.6), C = set("concrete_pavement_02", 1.8), m = new THREE.MeshStandardNodeMaterial(), P = positionWorld;
  const big = mx_fractal_noise_float(vec3(P.xz.mul(.16), 1.7), 4), mid = mx_fractal_noise_float(vec3(P.xz.mul(.75), 4.1), 5), fine = texture(A.r).r;
  const away = max(P.x.abs().sub(12.5), P.z.sub(9.5)).mul(.16), nearWall = smoothstep(1.25, .1, P.z.sub(.2)).mul(smoothstep(14, 12, P.x)).mul(.42);
  const earth = smoothstep(.02, .20, mid.mul(.55).add(big.mul(.35)).add(away).add(nearWall).add(texture(B.r).g.sub(.6).mul(.35)).sub(.10));
  const worn = smoothstep(-.12, .28, big.add(mid.mul(.4)));
  const hollow = big.mul(-1).add(mid.mul(-.20)).add(fine.sub(.5).mul(.10)).sub(earth.mul(.13)), level = float(.215);
  const water = smoothstep(level, level.add(.035), hollow).mul(float(1).sub(smoothstep(12, 16, P.x.abs()))), damp = smoothstep(level.sub(.34), level.add(.01), hollow);
  const refl = reflector({ resolutionScale: .4, generateMipmaps: false }); refl.target.rotateX(-Math.PI / 2); refl.target.position.y = .001; scene.add(refl.target); camera.updateMatrixWorld(); const vc = refl.reflector.getVirtualCamera(camera); vc.layers.set(0); camera.layers.enable(1); sun.shadow.camera.layers.enable(1);
  const wob = mx_noise_float(vec3(P.xz.mul(3.2), time.mul(.35))).mul(.0022); refl.uvNode = refl.uvNode.add(vec2(wob, wob));
  let c = mix(texture(A.d).rgb.mul(vec3(.80, .81, .82)), texture(C.d).rgb.mul(.62), worn.mul(.5)); c = mix(c, texture(B.d).rgb.mul(vec3(.95, .93, .86)), earth);
  c = c.mul(mix(1, .50, damp)); c = mix(c, vec3(.030, .028, .022), water.mul(.80));
  const V = cameraPosition.sub(P).normalize(), F = float(.02).add(float(.98).mul(pow(float(1).sub(max(V.y, 0)), 5)));
  m.colorNode = c; m.roughnessNode = mix(mix(mix(texture(A.r).g, texture(B.r).g, earth), .46, damp.mul(.65)), 1, water); m.metalnessNode = float(0);
  const nA = texture(A.n).xyz.mul(2).sub(1), nB = texture(B.n).xyz.mul(2).sub(1), n = mix(mix(nA, nB, earth), vec3(0, 0, 1), water); m.normalNode = normalMap(vec4(n.mul(.5).add(.5), 1), vec2(1.15));
  { const ex = P.x.sub(1).abs().sub(17.5).max(P.z.sub(3).abs().sub(12.2)); m.opacityNode = smoothstep(3.6, 2.2, ex.add(mid.mul(3.2)).add(1.2)); m.alphaTest = .5; } m.aoNode = mix(texture(A.r).r, 1, water); m.emissiveNode = refl.rgb.mul(F.mul(.95).add(.03)).mul(water); m.envMapIntensity = 1;
  const o = new THREE.Mesh(g, m); o.receiveShadow = true; scene.add(o); }

// ---- things -------------------------------------------------------------------------------------------------------------------
const Y = new THREE.Vector3(), B3 = new THREE.Box3();
async function put(n, x, y, z, ry = 0, o = {}) { const src = await gltf(n, o.lite), g = new THREE.Group(), pick = o.only ? src.children.filter((c) => o.only.some((k) => c.name === k || (k.endsWith("*") && c.name.startsWith(k.slice(0, -1))))) : src.children;
  const inner = new THREE.Group(); for (const c of pick) { const k = c.clone(); inner.add(k); } B3.setFromObject(inner); if (o.only || o.centre) { B3.getCenter(Y); inner.position.set(-Y.x, o.free ? -Y.y : -B3.min.y, -Y.z); }
  g.add(inner); g.position.set(x, y, z); g.rotation.set(o.rx ?? 0, ry, o.rz ?? 0); g.scale.setScalar(o.s ?? 1); scene.add(g); return g; }
async function scatter(n, pts, o = {}) { const src = await gltf(n, o.lite), kinds = []; for (const c of src.children) { if (o.only && !c.name.includes(o.only)) continue; const parts = []; c.updateMatrixWorld(true); const inv = new THREE.Matrix4().makeTranslation(-c.position.x, -c.position.y, -c.position.z); c.traverse((q) => { if (q.isMesh) parts.push([q, inv.clone().multiply(q.matrixWorld)]); }); kinds.push(parts); }
  const by = kinds.map(() => []); for (const p of pts) by[Math.floor(rnd() * kinds.length)].push(p);
  kinds.forEach((parts, i) => { if (!by[i].length) return; for (const [q, m] of parts) { const im = new THREE.InstancedMesh(q.geometry, q.material, by[i].length), d = new THREE.Object3D(), M = new THREE.Matrix4(); by[i].forEach(([x, z, s, ry, y = 0], k) => { d.position.set(x, y + (o.land ? height(x, z) : 0), z); d.rotation.set(ran(-.06, .06) * (o.tilt ?? 1), ry ?? k * 2.4, ran(-.06, .06) * (o.tilt ?? 1)); d.scale.setScalar(s); d.updateMatrix(); im.setMatrixAt(k, M.multiplyMatrices(d.matrix, m)); }); im.castShadow = o.shadow !== false; im.receiveShadow = true; im.frustumCulled = false; if (!o.mirror) im.layers.set(1); if (o.far) { im.frustumCulled = true; im.computeBoundingSphere(); im.userData.far = o.far; } scene.add(im); } }); }
const jobs = [];
function groves() { // trees along the road, each on its own so that it can be skipped when far or out of view
  const out = [], kinds = [["fir_sapling_medium", .9, 1.5], ["island_tree_01", 1.3, 2.2], ["jacaranda_tree", .45, .7]]; let n = 0;
  for (let i = 0; i < 400 && n < 74; i++) { const t = rnd(), p = road.getPointAt(t), a = ran(0, 6.3), d = 9 + Math.pow(rnd(), 1.4) * 46, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, y = height(x, z); if (nearRoad(x, z)[0] < 8 || y < -3 || Math.hypot(x, z) < 34 || (z > 40 && rnd() < .75)) continue; const [k, s0, s1] = kinds[Math.floor(Math.pow(rnd(), 1.3) * 3)]; n++; out.push(scatter(k, [[x, z, ran(s0, s1), a]], { lite: "far", tilt: .3, land: true, far: 230, shadow: false })); }
  out.push(scatter("shrub_02", [], {})); return out; }
const J = (...a) => jobs.push(put(...a));
// rolling door, half open, with the covered car behind it
const shutter = new THREE.Group(); scene.add(shutter); for (let i = 0; i < 3; i++) jobs.push(put("rollershutter_door", 3.04 + i * 1.08, 1.02, -.16, 0, { only: ["rollershutter_door"], centre: true }).then((g) => shutter.attach(g)));
J("rollershutter_door", 11.1, 0, -.12, 0, { only: ["rollershutter_door"], s: .9 });
J("covered_car", -11.2, 0, 2.2, .5); J("steel_frame_shelves_01", 6.9, 0, -5.4, -Math.PI / 2, { s: .1 }); J("metal_tool_chest", 2.2, 0, -3.6, 1.2);
J("rollershutter_window_01", -4.15, .98, .74, 0, { only: ["rollershutter_window_01_graffiti"], s: .74 }); J("rollershutter_window_02", -1.2, .98, .74, 0, { only: ["rollershutter_window_02_"], s: .88 });
// tyres
for (const [x, y, z, rx, ry, rz] of [[-7.35, .09, 1.62, Math.PI / 2, 0, .3], [-7.31, .25, 1.6, Math.PI / 2, 0, 1.2], [-7.37, .41, 1.64, Math.PI / 2, 0, 2], [-7.3, .57, 1.6, Math.PI / 2, 0, .7], [-6.55, .285, 2.05, -.28, .35, 0], [2.0, .09, 1.35, Math.PI / 2, 0, .5], [6.35, .09, 1.7, Math.PI / 2, 0, 1.5]]) J("old_tyre", x, y, z, ry, { rx, rz, s: 1 });
J("rusted_wheel_rim_01", -6.52, .285, 2.03, .35, { rx: -.28 });
J("barrel_03", .55, 0, 1.75, .8); J("barrel_03", 7.05, 0, .62, .4); J("barrel_03", 12.35, 0, .75, 1); J("metal_jerrycan", -.25, 0, 1.55, .5); J("metal_jerrycan_green", -.05, 0, 2.05, -.4); J("plastic_jerrycan", 6.4, 0, .6, 2.0); J("bleach_bottle", 1.68, 0, 1.55, .4);
J("cardboard_box_01", 6.3, 0, -1.3, .3); J("cardboard_box_01", 6.35, .34, -1.35, .9); J("cardboard_box_01", -8.1, 0, 2.5, .2); J("metal_trash_can", 8.05, 0, .75, .1, { only: ["metal_trash_can_rust*"] }); 
J("exterior_aircon_unit", 9.95, 3.75, .28, 0, { only: ["exterior_aircon_unit_rusted"], free: true }); J("security_light", 8.6, 3.5, .02); J("utility_box_01", 9.35, 0, .3, 0); J("power_box_01", 12.2, 1.55, .06); J("spray_paint_bottles_02", -3.2, 0, 1.6, 1, { only: ["spray_paint_bottles_02_dented"], rx: Math.PI / 2 }); J("ladder_sectioned_01", -7.0, 0, 1.12, .1, { rx: -.17, s: 1.05 }); J("concrete_road_barrier_02", 11.6, 0, 4.7, .5); J("watering_can_metal_01", -4.4, 0, 1.75, 2); J("wooden_stool_01", 9.9, 0, 1.0, .5); J("crowbar_01", 2.55, .03, 1.75, .6, { rx: 1.5 }); J("planter_pot_clay", -4.75, 0, 1.45, 0); J("street_rat", 3.2, .06, 2.7, 1.1);
// drain pipes
for (const [x, z, h] of [[1.32, .24, 4], [12.6, .24, 5]]) for (let k = 0; k < h; k++) J("modular_metal_gutter", x, k * .98, z, 0, { only: ["modular_metal_gutter_section"] });
for (let i = 0; i < 6; i++) J("modular_metal_gutter", -7.6 + i * 1.5, 2.5, 1.26, 0, { only: ["modular_metal_gutter"] });
// pallets
function pallet(x, y, z, r) { const g = new THREE.Group(), b = (w, h, d, a, c, e) => { const o = new THREE.Mesh(metricUV(new THREE.BoxGeometry(w, h, d)).translate(ran(0, 1), 0, ran(0, 1)), wood); o.geometry.translate(-o.geometry.boundingBox?.min.x || 0, 0, 0); const q = metricUV(new THREE.BoxGeometry(w, h, d)); if (w >= d) grain(q, 2, 1); o.geometry = q; const u = q.attributes.uv, s = ran(0, 3); for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) + s, u.getY(i) + s * .7); o.position.set(a, c, e); o.rotation.y = ran(-.012, .012); o.castShadow = o.receiveShadow = true; g.add(o); };
  for (let i = 0; i < 7; i++) b(1.2, .022, .1, 0, .133, -.36 + i * .12); for (const e of [-.35, 0, .35]) { b(1.2, .022, .1, 0, .011, e); for (const a of [-.55, 0, .55]) b(.11, .09, .1, a, .068, e); } for (const a of [-.55, 0, .55]) b(.1, .022, .8, a, .111, 0); g.position.set(x, y, z); g.rotation.set(...r); scene.add(g); }
pallet(-.62, .41, 1.32, [1.28, .03, 0]); pallet(-8.7, 0, 2.6, [0, .15, 0]); pallet(-8.72, .145, 2.62, [0, .08, 0]); pallet(10.9, .4, .62, [1.35, 0, 0]);
box(2.7, .15, .035, wood, -4.05, 2.02, .98).rotation.z = .09; box(2.5, .14, .035, wood, -4.2, 1.2, .98).rotation.z = -.03; box(1.9, .13, .035, wood, -1.15, 1.95, .98).rotation.z = -.07;
for (const [x, z] of [[9.2, 5.6], [-10.6, 5.2], [-10.9, 7.4]]) { const p = box(.13, 1.15, .13, wood, x, .5, z, .4); p.rotation.z = ran(-.06, .06); }

// ---- growth -------------------------------------------------------------------------------------------------------------------
const along = (n, x0, x1, z, dz, a, b) => Array.from({ length: n }, () => [ran(x0, x1), z + Math.abs(ran(-1, 1) * ran(0, 1)) * dz, ran(a, b), ran(0, 6.3)]);
const patch = (n, cx, cz, r, a, b) => Array.from({ length: n }, () => { const q = ran(0, 6.3), d = Math.pow(rnd(), .7) * r; return [cx + Math.cos(q) * d, cz + Math.sin(q) * d * .7, ran(a, b), ran(0, 6.3)]; });
const clumps = [[-3, 4.6, 1], [3.6, 5.4, 1.3], [7.6, 3.1, .9], [-7.2, 5.3, 1.6], [10.2, 6.4, 1.8], [1, 7.4, 1.2], [-1.5, 8.6, 1.6], [6.2, 8.4, 1.8], [-10.5, 3.2, 2]].flatMap(([x, z, r]) => patch(34, x, z, r, .7, 1.5));
const wallside = [...along(150, -8.1, .9, 1.05, .55, .8, 1.7), ...along(60, 4.9, 9.4, .12, .45, .8, 1.6), ...along(60, 10.7, 13.4, .12, .6, .8, 1.8)];
const verge = [...Array.from({ length: 520 }, () => [ran(-19, -10.8), ran(-5, 12), ran(1.1, 2.6), ran(0, 6.3)]), ...Array.from({ length: 520 }, () => [ran(13.8, 21), ran(-5, 12), ran(1.1, 2.6), ran(0, 6.3)])];
jobs.push(scatter("grass_medium_02", [...clumps, ...wallside, ...verge], { shadow: false, lite: true }), scatter("weed_plant_02", [...clumps.slice(0, 150).map((p) => [p[0] + .1, p[1] + .1, p[2] * 1.1, p[3]]), ...along(60, -8, 9, 1.1, 1.2, .8, 1.5)], { shadow: false, lite: true }), scatter("dandelion_01", along(46, -8, 13, 1.2, 3, .7, 1.2), { shadow: false, lite: true }), scatter("nettle_plant", along(120, -8.2, 0, 1.0, .45, 1.6, 3.4), { lite: true }), scatter("celandine_01", along(60, -8, 13, 1, 1.6, .8, 1.3), { shadow: false, lite: true }), scatter("fern_02", [[-8.9, .6, 1.1], [-9.5, 1.7, 1.3], [13.9, 1.0, 1.2], [14.6, 2.5, 1.4], [-10.2, 3.9, 1], [15.2, 4.4, 1.2]], { lite: true }),
  scatter("dry_branches_medium_01", [[-6.0, 3.4, .8], [8.8, 3.9, .7], [2.6, 6.5, .6], [-9.7, 6.1, 1]]), scatter("stone_01", patch(60, -5.9, 2.9, 2.2, .10, .38).concat(patch(420, 1, 6.5, 9, .05, .22), along(160, -8, 13, 1.1, 2.4, .06, .26)), { shadow: false, lite: true }), scatter("rock_moss_set_01", [[-13, 1, .35], [16, .5, .4], [-12.2, 7, .3]]),
  scatter("shrub_02", [[-9.7, -.6, .9], [-10.7, 1.6, .8], [14.3, -.6, 1], [15.6, 1.6, .85], [-12.6, 4.2, 1], [17.4, 4.5, 1.1], [-13.5, -3, 1.3], [16.5, -3.5, 1.2]], { lite: true }));
jobs.push(scatter("tree_small_02", [[-11.6, -3.2, 1.75, .3], [-14.6, 3.2, 1.7, 2], [16.6, -1.2, 1.9, 1.1], [19.5, 5.2, 1.7, 4], [-17, -8, 2, 3], [21, -7, 2.1, 5]], { lite: true, tilt: .5, mirror: true }), scatter("jacaranda_tree", [[-8, -19, .70, 1], [13, -20, .74, 2.6]], { lite: true, tilt: 0, land: true }), scatter("island_tree_01", [[-9.4, -11, 1.7, 1], [15.8, -10, 1.8, 3], [3.5, -14.5, 1.9, 4]], { lite: true, tilt: 0, land: true }), scatter("fir_sapling_medium", [[-16.5, -12, 1.0, 1], [20.5, -14, 1.1, 2], [-3, -17, 1.15, 4]], { lite: true, tilt: 0, land: true }), ...groves());
{ // ivy: every leaf is a small folded shape, growing up the wall from three roots
  const s = new THREE.Shape(); s.moveTo(0, 0); for (const [x, y] of [[.018, .012], [.042, .010], [.034, .032], [.046, .052], [.022, .050], [0, .078], [-.022, .050], [-.046, .052], [-.034, .032], [-.042, .010], [-.018, .012]]) s.lineTo(x, y);
  const g = new THREE.ShapeGeometry(s), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * .45 + p.getY(i) * p.getY(i) * -2.2); g.computeVertexNormals();
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: .46 }), h = hash(instanceIndex), h2 = hash(instanceIndex.add(911)); m.colorNode = mix(mix(vec3(.012, .034, .008), vec3(.045, .088, .016), h), vec3(.11, .075, .016), smoothstep(.93, 1, h2)); m.emissiveNode = vec3(.002, .005, .0005).mul(h);
  const N = 9500, im = new THREE.InstancedMesh(g, m, N), o = new THREE.Object3D(); let k = 0;
  const grow = (x, z, n, height, spread, ry = 0) => { for (let i = 0; i < n && k < N; i++) { const t = Math.pow(rnd(), .72), y = t * height * (.72 + .28 * Math.sin(i * .37)), w = spread * (.35 + .75 * Math.sin(Math.min(1, t * 1.15) * 2.6)) * (.75 + .25 * Math.sin(y * 4.1 + x)), a = (rnd() + rnd() - 1) * w, d = .02 + rnd() * rnd() * .15; o.position.set(x + (ry ? d * -1 : a), y + .02, z + (ry ? a : d)); o.rotation.set(ran(-.95, -.1), ry + ran(-.75, .75), Math.PI + ran(-.9, .9), "YXZ"); o.scale.setScalar(ran(.65, 1.55)); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); } };
  grow(-6.55, .9, 3600, 2.55, .85); grow(5.95, 0, 2700, 3.1, .5); grow(-8.2, -.6, 1900, 3.2, 1.3, -Math.PI / 2); grow(12.9, 0, 1300, 2.2, .4); im.count = k; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

build(scene, set, rnd);
const car = await loadCar(gl, base); car.root.position.set(4.12, 0, -3.35); scene.add(car.root); car.sea = true; car.offroad = (x, z) => nearRoad(x, z)[0] > 4.4 && Math.hypot(x, z) > 24; await skyShadow(renderer, car, () => 1);
await Promise.all(jobs.map((j) => j.catch((e) => console.error("asset", e))));
// ---- the name over the door ----------------------------------------------------------------------------------------------------
{ const c = document.createElement("canvas"); c.width = 2048; c.height = 320; const x = c.getContext("2d"); x.font = "600 270px 'Futura','Avenir Next','Helvetica Neue',sans-serif"; x.letterSpacing = "26px"; x.fillStyle = "#fff"; x.textBaseline = "middle"; x.textAlign = "center"; x.fillText("SALTMOOR", 1036, 172);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; const n = mx_fractal_noise_float(positionWorld.mul(vec3(7, 7, 7)), 4).mul(.5).add(.5), run = smoothstep(.5, .9, mx_noise_float(vec3(positionWorld.x.mul(14), positionWorld.y.mul(.8), 1)).mul(.5).add(.5));
  for (let i = 0; i < 9; i++) { const m = new THREE.MeshStandardNodeMaterial({ alphaTest: .5 }); m.opacityNode = texture(t).a; m.colorNode = mix(vec3(.40, .085, .018), vec3(.055, .022, .010), clamp(smoothstep(.52, .80, n).mul(.75).add(run.mul(.28)), 0, 1)).mul(i === 8 ? 1 : .5); m.roughnessNode = mix(float(.5), float(.95), n); const o = mesh(new THREE.PlaneGeometry(4.9, .766), m, 4.35, 3.72, .035 + i * .009); o.castShadow = i === 8; } }
// one lamp somebody left on, and a work light inside
{ const l = new THREE.PointLight(0xffa24d, 9, 9, 2); l.position.set(8.6, 3.12, .52); scene.add(l); const b = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffb566).multiplyScalar(9) })); b.position.set(8.6, 3.2, .2); scene.add(b);
  const w = new THREE.SpotLight(0xffb066, 26, 9, 1.05, .8, 2); w.position.set(5.9, 2.9, -2.2); w.target.position.set(3.4, .4, -3.6); scene.add(w, w.target); }
for (const [x, w] of [[-5.2, 2.1], [-2.0, 1.6]]) box(w + .1, 1.5, .02, dark, x + w / 2, 1.62, .62);

// ---- picture -------------------------------------------------------------------------------------------------------------------
sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
const pipe = new THREE.RenderPipeline(renderer), main = pass(scene, camera); main.setMRT(mrt({ output, normal: normalView, velocity }));
const depth = main.getTextureNode("depth"), gtao = ao(depth, main.getTextureNode("normal"), camera); gtao.resolutionScale = .5; gtao.radius.value = .5; gtao.thickness.value = 1.1; gtao.samples.value = 12;
const lit = main.getTextureNode().mul(vec4(vec3(pow(gtao.getTextureNode().r, 1.25)), 1));
const aa = traa(lit, depth, main.getTextureNode("velocity"), camera), glow = bloom(aa, .22, .7, .95);
pipe.outputColorTransform = false;
pipe.outputNode = Fn(() => { let c = aa.rgb.add(glow.rgb); const v = screenUV.sub(.5); c = c.mul(float(1).sub(dot(v, v).mul(.55))); let o = renderOutput(vec4(c, 1)).rgb; const l = dot(o, vec3(.2126, .7152, .0722)); o = mix(vec3(l), o, 1.14); o = mix(o, o.mul(o).mul(float(3).sub(o.mul(2))), .42); o = o.mul(mix(vec3(.965, 1.0, 1.045), vec3(1.025, 1.0, .965), smoothstep(.15, .75, l))); return vec4(o, 1); })();

// ---- walking --------------------------------------------------------------------------------------------------------------------
const views = [[[-2.6, 1.15, 11.8], [1.9, 1.62, 0], 38], [[-6.2, .75, 5.2], [-5.4, .85, 1], 42], [[5.6, 1.5, 5.4], [3.6, 1.25, -2], 44], [[9.8, .55, 6.2], [3, 1.6, 0], 46], [[.8, 1.2, 4.6], [-.4, .7, 1.3], 40], [[-9.4, 1.6, 7.5], [4, 2.1, -1], 48]];
let live = false, yaw = 0, pitch = 0; const keys = new Set(), vel = new THREE.Vector3();
const look = (i) => { const [p, t, f] = views[i]; camera.position.set(...p); camera.fov = f; camera.updateProjectionMatrix(); camera.lookAt(...t); const e = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ"); yaw = e.y; pitch = e.x; live = true; }; look(Number(Q.get("view") ?? 1) - 1); live = Q.has("view");
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
addEventListener("keydown", (e) => { keys.add(e.code); }); addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
renderer.domElement.onclick = () => { live = true; snd ??= sound(); camera.fov = 52; camera.updateProjectionMatrix(); renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); };
addEventListener("mousemove", (e) => { if (document.pointerLockElement) { yaw -= e.movementX * .0021; pitch = Math.max(-1.3, Math.min(1.3, pitch - e.movementY * .0021)); } });
const blocked = (x, z) => open > .8 && x > 1.6 && x < 7.2 && z > -6.9 && z < .9 ? (z > -.6 && (x < 2.75 || x > 5.45)) || (Math.abs(x - car.root.position.x) < 1.25 && Math.abs(z - car.root.position.z) < 2.6) : height(x, z) < -5 || Math.hypot(x, z) > 260 || (x > .6 && x < 13.4 && z < .75 && !(x > 2.7 && x < 5.6 && z > -1)) || (x > -8.7 && x < 1.3 && z < 1.75) || false;
let open = 0, opening = 0, driving = false, snd = null, doorAt = 0; const chase = new THREE.Vector3(), aim = new THREE.Vector3(), say = (t) => { if (hint.dataset.t !== t) { hint.dataset.t = t; hint.textContent = t; } hint.style.opacity = t ? "1" : "0"; };
car.ground = (x, z) => Math.abs(x - 1) < 19 && z > -10 && z < 15.5 ? 0 : height(x, z) + (nearRoad(x, z)[0] < 3.3 ? .03 : 0);
const inDoor = (x, z) => x > 2.35 && x < 5.9 && z > -7.2 && z < 1; car.solid = (x, z) => inDoor(x, z) ? open < .85 && z > -.5 && z < .35 : (x > .8 && x < 13.2 && z > -9.2 && z < .25) || (x > -8.6 && x < 1.2 && z > -6 && z < 1.15) || Math.hypot(x + 11.2, z - 2.2) < 1.7 || height(x, z) < -6;
function use() { const p = camera.position; if (driving) { if (Math.abs(car.v) < 3) { driving = false; car.v = 0; doorAt = 1; const c = Math.cos(car.yaw), s = Math.sin(car.yaw); p.set(car.root.position.x + c * 1.75, car.root.position.y + 1.62, car.root.position.z - s * 1.75); yaw = car.yaw + Math.PI * .8; pitch = -.05; snd?.bump(.5); } return; }
  if (p.distanceTo(car.root.position) < 3.6 && open > .8) { driving = true; doorAt = 0; snd?.bump(.6); chase.copy(p); return; } if (Math.hypot(p.x - 4.1, p.z) < 4.2) { opening = opening > .5 ? 0 : 1; } }
addEventListener("keydown", (e) => { if (!e.repeat && (e.code === "KeyE" || e.code === "KeyF")) use(); });
const far = []; scene.traverse((o) => { if (o.userData.far) far.push(o); }); let tick = 0; const eye = new THREE.Vector3();
const t0 = performance.now(); let last = t0, frames = 0, stamp = t0; globalThis.yard = { car, use, keys, get open() { return open; }, look, fps: 0, info: renderer.info, camera, sun, scene, renderer };
renderer.setAnimationLoop((now) => { const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (tick++ % 12 === 0) for (const o of far) o.visible = o.boundingSphere.center.distanceTo(camera.position) < o.userData.far + o.boundingSphere.radius;
  if (Math.abs(open - opening) > .001) { open += Math.sign(opening - open) * Math.min(dt / 2.6, Math.abs(opening - open)); shutter.position.y = open * 1.62; snd?.rattle(true); if (tick % 3 === 0) sun.shadow.needsUpdate = true; } else snd?.rattle(false);
  const gas = driving ? (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) : 0, turn = driving ? (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) : 0;
  car.update(dt, gas, turn, driving && keys.has("Space"), driving); snd?.set(car, driving, 0, now / 1000);
  if (driving) { const q = car.root.position, v = Math.abs(car.v), back = 5.4 + v * .035, a = car.yaw - car.slip * .05; aim.set(q.x - Math.sin(a) * back, q.y + 1.72 + v * .004, q.z - Math.cos(a) * back); if (inDoor(aim.x, aim.z) || car.solid(aim.x, aim.z)) aim.set(q.x - Math.sin(a) * 2.6, q.y + 1.75, q.z - Math.cos(a) * 2.6); aim.y = Math.max(aim.y, height(aim.x, aim.z) + .7); chase.lerp(aim, 1 - Math.exp(-dt * 7.5)); const k = (car.shake ?? 0) * .16 + Math.min(.012, v * v * .000009); camera.position.set(chase.x + Math.sin(now * .061) * k, chase.y + Math.sin(now * .083) * k, chase.z); eye.set(q.x + Math.sin(car.yaw) * 5, q.y + .85, q.z + Math.cos(car.yaw) * 5); camera.lookAt(eye); const fv = 50 + v * .55; if (Math.abs(camera.fov - fv) > .05) { camera.fov += (fv - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); } say(v < 1 ? "W A S D  drive      Space  handbrake      E  get out" : Math.round(v * 3.6) + " km/h"); }
  else if (live) { const p0 = camera.position; if (document.pointerLockElement || Q.has("view") || keys.size) say(p0.distanceTo(car.root.position) < 3.6 && open > .8 ? "E  get in" : Math.hypot(p0.x - 4.1, p0.z) < 4.2 ? (opening > .5 ? "E  close the shutter" : "E  open the shutter") : ""); if (Math.abs(camera.fov - 52) > .1 && !Q.has("view")) { camera.fov = 52; camera.updateProjectionMatrix(); } const f = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0), s = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0), v = keys.has("ShiftLeft") ? 4.2 : 1.9, l = Math.hypot(f, s) || 1;
    const gx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) / l * v, gz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) / l * v; vel.x += (gx - vel.x) * Math.min(1, dt * 9); vel.z += (gz - vel.z) * Math.min(1, dt * 9);
    const p = camera.position, nx = p.x + vel.x * dt, nz = p.z + vel.z * dt; if (!blocked(nx, p.z)) p.x = nx; if (!blocked(p.x, nz)) p.z = nz; if (document.pointerLockElement || f || s) { const sp = Math.hypot(vel.x, vel.z); p.y += (car.ground(p.x, p.z) + 1.62 + Math.sin(now * .0098) * .016 * Math.min(1, sp / 2) - p.y) * Math.min(1, dt * 6); } camera.rotation.set(pitch, yaw, 0, "YXZ"); }
  else { const a = (now - t0) / 1000; camera.position.set(-2.6 + Math.sin(a * .07) * 1.2, 1.15 + Math.sin(a * .05) * .08, 11.8 - Math.min(2.4, a * .05)); camera.lookAt(1.9, 1.62, 0); }
  pipe.render(); frames++; if (now - stamp > 1000) { yard.fps = Math.round(frames * 1000 / (now - stamp)); frames = 0; stamp = now;  } });
bar.style.opacity = "0"; hint.textContent = "Click to walk in   ·   WASD, mouse, Shift"; globalThis.yardReady = true;
