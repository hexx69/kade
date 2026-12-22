// @ts-nocheck
// A real street at dusk. Everything a player can reach is geometry; the only photograph is the sky.
// It runs along x. North side: brick works. South side: apartments. Both ends are closed by buildings.
import * as THREE from "three/webgpu";
import { Fn, float, vec2, vec3, vec4, texture, positionWorld, normalWorldGeometry, normalMap, mix, smoothstep, clamp, dot, max, min, exp, abs, sin, fract, floor, hash, instanceIndex, attribute, mx_noise_float, mx_fractal_noise_float, pass, mrt, output, normalView, velocity, screenUV, renderOutput, uv, color, positionLocal, normalLocal, transformNormalToView, normalize } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { traa } from "three/addons/tsl/display/TRAANode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { loadCar, skyShadow } from "./car.ts";
import { wind } from "./coast.ts";
import { play } from "./play.ts";

const Q = new URLSearchParams(location.search), base = "/yard/", bar = document.getElementById("p"), hint = document.getElementById("h"), num = (k, d) => (Q.get(k) ?? d).toString().split(",").map(Number);
const manager = new THREE.LoadingManager(); manager.onProgress = (_u, a, b) => { bar.style.width = (100 * a / b) + "%"; };
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance" }); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = num("exp", .95)[0]; document.body.prepend(renderer.domElement); await renderer.init();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, .1, 600);
const gl = new GLTFLoader(manager), tl = new THREE.TextureLoader(manager);
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---- the street's measures, in metres
const HALF = 54, WALL = 9.6, KERB_N = -5.2, KERB_S = 3.6, STRIP = 5.7, UP = .13; // road between the kerbs; behind the south kerb a planted strip, then paving
const sky = await new HDRLoader(manager).loadAsync(`${base}sky/${Q.get("sky") ?? "kloppenheim_06_puresky"}.hdr`); sky.mapping = THREE.EquirectangularReflectionMapping;
scene.background = sky; scene.environment = sky; scene.backgroundRotation.y = scene.environmentRotation.y = num("turn", 1.2)[0]; scene.backgroundIntensity = num("bg", .5)[0];

// ---- surfaces, laid in world metres so that nothing stretches
const P = positionWorld, tex = (n, k, srgb) => { const t = tl.load(`${base}tex/${n}/${k}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const open = smoothstep(0, 3.2, float(WALL).sub(P.z.abs())).mul(.45).add(.55); // how much sky the ground sees: less at the foot of the walls
const wetness = smoothstep(-.05, .32, mx_fractal_noise_float(vec3(P.xz.mul(.17), 4), 4));
function floorOf(n, metres, o = {}) {
  const at = P.xz.div(metres), d = texture(tex(n, "diff", true), at).rgb, r = texture(tex(n, "arm"), at), m = new THREE.MeshStandardNodeMaterial(), broad = mx_fractal_noise_float(vec3(P.xz.mul(.11), 8), 4).mul(.22).add(1), wet = wetness.mul(o.wet ?? .6);
  m.colorNode = d.mul(o.gain ?? 1).mul(broad).mul(mix(1, .55, wet)).mul(open); m.roughnessNode = mix(r.g, .20, wet.mul(.75)); m.metalnessNode = float(0); m.aoNode = r.r.mul(open); m.normalNode = normalMap(texture(tex(n, "nor"), at), vec2(mix(o.bump ?? 1, .3, wet))); return m; }
const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); scene.add(o); return o; };
const flat = (x0, x1, z0, z1, y, m) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2); g.computeTangents?.(); return add(g, m, (x0 + x1) / 2, y, (z0 + z1) / 2); };
{ const road = floorOf("asphalt_02", 2.6, { wet: .85, gain: .8 }), mark = smoothstep(.075, .06, P.z.sub(-.8).abs()).mul(smoothstep(.0, .05, sin(P.x.mul(1.05)))).mul(smoothstep(.28, .5, mx_fractal_noise_float(vec3(P.xz.mul(3), 2), 3).mul(.5).add(.5))); road.colorNode = mix(road.colorNode, vec3(.50, .49, .46).mul(open), mark.mul(.8)); flat(-HALF, HALF, KERB_N, KERB_S, 0, road); }
flat(-HALF, HALF, -WALL, KERB_N - .16, UP, floorOf("concrete_pavement_02", 1.9, { wet: .5, gain: .85 })); flat(-HALF, HALF, STRIP + .1, WALL, UP, floorOf("concrete_pavement_02", 1.9, { wet: .5, gain: .85 })); flat(-HALF, HALF, KERB_S + .16, STRIP, UP - .03, floorOf("brown_mud_leaves_01", 1.6, { wet: .2, gain: .6 }));
{ const m = floorOf("granite_tile_03", 1.1, { gain: .95, wet: .4 }), L = 1, n = HALF * 2 / L, g = new THREE.BoxGeometry(L - .008, .3, .16); for (const [z, h] of [[KERB_N - .08, UP], [KERB_S + .08, UP], [STRIP + .05, UP + .02]]) { const im = new THREE.InstancedMesh(g, m, n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { o.position.set(-HALF + (i + .5) * L, h - .15 + (rnd() - .5) * .006, z + (rnd() - .5) * .006); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } scene.add(im); } }

// ---- buildings from the modular sets: every module is placed once in a list and drawn as instances
const parts = new Map(), put = (n, x, y, z, ry) => { (parts.get(n) ?? parts.set(n, []).get(n)).push([x, y, z, ry]); };
const A = "a:", F = "f:", rooms = [];
// bay i of a wall starting at (x, z) and running along direction ry; modules reach from -3 to 0 along their own x
const bay = (n, x, z, ry, i, y) => put(n, x + Math.cos(ry) * (i + 1) * 3, y, z - Math.sin(ry) * (i + 1) * 3, ry);
function apartments(x, z, ry, bays, floors) { let y = 0; for (let f = 0; f < floors; f++) { for (let i = 0; i < bays; i++) { const door = f === 0 && i % 5 === 2, two = i % 5 === 0 || i % 5 === 4, k = door ? "door_centered_small_01" : two ? "window_centered_double_0" + (f ? 2 : 3) : "window_centered_large_0" + (f ? 2 : 3); bay(A + "wall_" + k, x, z, ry, i, y); bay(A + k, x, z, ry, i, y); if (f === 0) bay(A + (door ? "dado_door_centered_small_01" : "dado_standard_standard_01"), x, z, ry, i, 0); rooms.push([x, z, ry, i, y, door ? 0 : 1]); if (f > 0) bay(A + "cornice_standard_standard_01", x, z, ry, i, y - .1); } y += 3; }
  for (let i = 0; i < bays; i++) bay(A + "crown_standard_standard_01", x, z, ry, i, y); return y + .7; }
function works(x, z, ry, bays, floors) { let y = 0; for (let f = 0; f < floors; f++) { for (let i = 0; i < bays; i++) { const top = f === floors - 1; if (f === 0 && i % 7 === 3) { bay(F + "wall_door_recessed_large_01", x, z, ry, i, y); bay(F + "door_recessed_large_01", x, z, ry, i, y); bay(F + "dado_door_recessed_large_01", x, z, ry, i, 0); } else { const k = top ? "window_centered_large_03" : "window_centered_large_0" + (f ? 1 : 2); bay(F + "wall_" + k, x, z, ry, i, y); bay(F + k, x, z, ry, i, y); if (f === 0) bay(F + "dado_standard_standard_01", x, z, ry, i, 0); rooms.push([x, z, ry, i, y, 1]); } if (f === 1) bay(F + "cornice01_standard_standard_01", x, z, ry, i, y - .07); if (top) bay(F + "cornice03_standard_standard_01", x, z, ry, i, y); } y += 3; }
  for (let i = 0; i < bays; i++) bay(F + "crown_standard_standard_01", x, z, ry, i, y); return y + .3; }
const N = HALF * 2 / 3, tops = [];
tops.push([-HALF, -WALL, 0, 20, works(-HALF, -WALL, 0, 20, 4)], [6, -WALL, 0, 16, apartments(6, -WALL, 0, 16, 5)]);
tops.push([HALF, WALL, Math.PI, 15, apartments(HALF, WALL, Math.PI, 15, 4)], [9, WALL, Math.PI, 21, works(9, WALL, Math.PI, 21, 3)]);
tops.push([-HALF, WALL + 1.4, Math.PI / 2, 8, apartments(-HALF, WALL + 1.4, Math.PI / 2, 8, 6)], [HALF, -WALL - 1.4, -Math.PI / 2, 8, works(HALF, -WALL - 1.4, -Math.PI / 2, 8, 5)]);
const roof = new THREE.MeshStandardNodeMaterial({ color: 0x1b1c1e, roughness: .95 }); for (const [x, z, ry, n, h] of tops) { const w = n * 3, g = new THREE.BoxGeometry(w, h - .15, 9).translate(w / 2, (h - .15) / 2, -5.1), o = add(g, roof, x, 0, z); o.rotation.y = ry; }
const [ga, gf] = await Promise.all([gl.loadAsync(`${base}models/modular_urban_apartments_facade/modular_urban_apartments_facade.gltf`), gl.loadAsync(`${base}models/modular_factory_facade/modular_factory_facade.gltf`)]);
const skin = new Map(), wallSkin = (m) => skin.get(m) ?? skin.set(m, (() => { m.envMapIntensity = 1; if (m.map) m.map.anisotropy = 16; const glassy = /glass/.test(m.name); if (glassy) { const g = new THREE.MeshPhysicalNodeMaterial({ color: 0x07090b, roughness: .04, metalness: 0, transparent: true, opacity: .42, depthWrite: false }); return g; }
  const n = new THREE.MeshStandardNodeMaterial(); for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) n[k] = m[k]; n.normalScale = m.normalScale; const raw = texture(m.map).rgb, lum = dot(raw, vec3(.3, .59, .11)), plaster = /plaster|apartments_facade_trim_01/.test(m.name), c = plaster ? mix(vec3(lum), raw, .12).mul(mix(mix(vec3(1.25, 1.17, 1.0), vec3(.80, .92, .95), smoothstep(-1, 1, P.z)), vec3(1.2, 1.2, 1.16), smoothstep(HALF - 1, HALF - .5, P.x.abs()))) : mix(vec3(lum), raw, .62).mul(vec3(.92, .90, .88)), soot = smoothstep(2.2, 0, P.y.add(mx_fractal_noise_float(P.mul(vec3(.7, .5, .7)), 4).mul(1.1))), run = smoothstep(.15, .75, mx_noise_float(vec3(P.x.add(P.z).mul(3.1), P.y.mul(.22), 5))), patch = mx_fractal_noise_float(P.mul(.35), 4).mul(.16).add(1), lit = smoothstep(-1, 11, P.y).mul(.5).add(.5);
  n.colorNode = c.mul(patch).mul(float(1).sub(soot.mul(.45))).mul(float(1).sub(run.mul(.16))).mul(lit); n.aoNode = lit; return n; })()).get(m);
for (const [n, at] of parts) { const src = (n[0] === "a" ? ga : gf).scene.getObjectByName(n.slice(2)); if (!src) { console.warn("no module", n); continue; } src.position.set(0, 0, 0); src.updateMatrixWorld(true); src.traverse((q) => { if (!q.isMesh) return; const im = new THREE.InstancedMesh(q.geometry, wallSkin(q.material), at.length), o = new THREE.Object3D(); at.forEach(([x, y, z, ry], i) => { o.position.set(x, y, z); o.rotation.y = ry; o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.computeBoundingSphere(); scene.add(im); }); }
{ // rooms behind the glass: most are dark, some have a lamp on, all have a curtain or blind
  const g = new THREE.PlaneGeometry(2.7, 2.6).translate(-1.5, 1.45, -.42), im = new THREE.InstancedMesh(g, null, rooms.length), o = new THREE.Object3D(), m = new THREE.MeshBasicNodeMaterial(), h = hash(instanceIndex), h2 = hash(instanceIndex.add(77)), on = smoothstep(.70, .71, h), u = uv(), fold = sin(u.x.mul(85).add(sin(u.x.mul(23)).mul(2))).mul(.12).add(.88), drawn = max(smoothstep(.30, .29, u.x), smoothstep(.70, .71, u.x)).mul(smoothstep(.25, .26, h2)), blind = smoothstep(h2.mul(.6).add(.35), h2.mul(.6).add(.36), u.y), glow = exp(u.sub(vec2(.5, .82)).length().mul(-2.1)).mul(1.5).add(.16);
  const lamp = mix(vec3(1, .56, .22), vec3(1, .80, .56), h2); m.colorNode = mix(vec3(.010, .012, .015), lamp.mul(glow).mul(mix(1, fold.mul(.62), drawn)).mul(mix(1, .5, blind)).mul(1.5), on).add(vec3(.030, .032, .035).mul(max(drawn, blind)).mul(fold));
  im.material = m; rooms.forEach(([x, z, ry, i, y], k) => { o.position.set(x + Math.cos(ry) * (i + 1) * 3, y, z - Math.sin(ry) * (i + 1) * 3); o.rotation.y = ry; o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); im.computeBoundingSphere(); scene.add(im); }

// ---- lamps, trees, covers
const solids = []; // round things: [x, z, radius]
const posts = []; for (let x = -45; x <= 45; x += 18) posts.push([x, KERB_N - .75, 0], [x + 9, STRIP + .75, 0]);
{ const g = await gl.loadAsync(`${base}models/street_lamp_01/street_lamp_01.gltf`), S = 1.18; g.scene.traverse((q) => { if (!q.isMesh) return; let m = q.material; if (/bulb|glass/.test(m.name)) { m = new THREE.MeshBasicNodeMaterial({ color: /bulb/.test(m.name) ? new THREE.Color(1, .62, .28).multiplyScalar(26) : new THREE.Color(1, .60, .27).multiplyScalar(2.2) }); if (/glass/.test(q.material.name)) { m.transparent = true; m.opacity = .55; m.depthWrite = false; } } const im = new THREE.InstancedMesh(q.geometry, m, posts.length), o = new THREE.Object3D(); posts.forEach(([x, z], i) => { o.position.set(x, UP, z); o.scale.setScalar(S); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); scene.add(im); });
  for (const [x, z] of posts) { solids.push([x, z, .16]); const l = new THREE.PointLight(0xffab62, 24, 14, 1.8); l.position.set(x, 4.0, z); l.userData.lamp = true; scene.add(l); } }
{ const g = await gl.loadAsync(`${base}models/water_manhole_cover/water_manhole_cover.gltf`); for (const [x, z] of [[-21, -2.6], [4, 1.5], [31, -3]]) { const o = g.scene.clone(); o.position.set(x, .004, z); o.rotation.y = x; scene.add(o); } }
{ // planted strip: tall grass that moves
  const v = [], tip = [], ix = [], B = 24, r = rnd, tall = .62; for (let b = 0; b < B; b++) { const a = r() * 6.283, rad = r() * .16, H = tall * (.5 + r() * .65), lean = H * (.25 + r() * .75), w = .0034 + r() * .003, bx = Math.cos(a) * rad, bz = Math.sin(a) * rad, d = a + (r() - .5) * 1.6, dx = Math.cos(d), dz = Math.sin(d), o = v.length / 3; for (let k = 0; k < 5; k++) { const t = k / 4, wd = w * (1 - t * t * .93), y = H * (t - .22 * t * t * (lean / H)), cx = bx + dx * lean * t * t, cz = bz + dz * lean * t * t; v.push(cx - dz * wd, y, cz + dx * wd, cx + dz * wd, y, cz - dx * wd); tip.push(t, t); if (k < 4) ix.push(o + k * 2, o + k * 2 + 1, o + k * 2 + 2, o + k * 2 + 1, o + k * 2 + 3, o + k * 2 + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("tip", new THREE.Float32BufferAttribute(tip, 1)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1, envMapIntensity: .8 }), t = attribute("tip"), h = hash(instanceIndex); m.colorNode = mix(vec3(.020, .028, .006), mix(vec3(.060, .098, .012), vec3(.13, .135, .030), h), t.pow(.7)); m.normalNode = transformNormalToView(normalize(vec3(normalLocal.x, 1.1, normalLocal.z))); m.positionNode = wind(t.pow(1.7).mul(.06), t.mul(.003));
  const cells = new Map(); for (let i = 0; i < 2600; i++) { const x = -HALF + r() * HALF * 2, z = KERB_S + .4 + r() * (STRIP - KERB_S - .6); if (Math.sin(x * .35) + Math.sin(x * .13 + 2) < -.9) continue; const k = Math.floor(x / 12); (cells.get(k) ?? cells.set(k, []).get(k)).push([x, z]); } const o = new THREE.Object3D(); for (const l of cells.values()) { const im = new THREE.InstancedMesh(g, m, l.length); l.forEach(([x, z], i) => { o.position.set(x, UP - .04, z); o.rotation.y = r() * 6.283; o.scale.setScalar(.65 + r() * .6); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.computeBoundingSphere(); scene.add(im); } }

// ---- trees in the strip
{ const kinds = await Promise.all((Q.get("trees") ?? "jacaranda_tree,island_tree_01").split(",").map(async (k) => (await gl.loadAsync(`${base}models/${k}/lite.glb`)).scene)); [-47, -36, -27.5, -17, 9.5, 20, 29, 38.5, 48].forEach((x, i) => { const src = kinds[i % kinds.length], t = src.clone(), b = new THREE.Box3().setFromObject(src), k = (6.6 + rnd() * 1.6) / (b.max.y - b.min.y), z = (KERB_S + STRIP) / 2 + .1; t.traverse((q) => { if (!q.isMesh) return; const m = q.material; if (!m.userData.done) { m.userData.done = true; if (m.map) m.map.anisotropy = 8; if (m.transparent || m.alphaTest) { m.transparent = false; m.alphaTest = .42; m.side = THREE.DoubleSide; } m.envMapIntensity = .8; const n = positionLocal.y; m.positionNode = wind(smoothstep(.5, 9, n).pow(2).mul(.22), /lea|twig/.test(m.name) ? smoothstep(.5, 6, n).mul(.012) : 0); } }); t.scale.setScalar(k); t.position.set(x, UP - b.min.y * k - .04, z); t.rotation.y = rnd() * 6.28; scene.add(t); solids.push([x, z, .28]); }); }

// ---- cars, parked facing the way they would drive
const cars = []; for (const [kind, x, z, yaw] of [["polestar", 1.5, KERB_S - 1.25, Math.PI / 2], ["fiat126", -8.5, KERB_S - 1.05, Math.PI / 2], ["sedan71", 14, KERB_S - 1.3, Math.PI / 2], ["roadjack", -4, KERB_N + 1.25, -Math.PI / 2], ["coupe75", -21, KERB_N + 1.2, -Math.PI / 2], ["police", 24, KERB_N + 1.25, -Math.PI / 2]].slice(0, num("cars", 6)[0])) { const c = await loadCar(gl, base, kind); c.root.position.set(x, 0, z); c.yaw = yaw; c.ground = () => 0; c.solid = () => false; scene.add(c.root); c.update(.001, 0, 0, false, false); await skyShadow(renderer, c, (_x, y, _z) => .25 + y * y * 1.4); cars.push(c); }

// ---- reflections and soft light come from the street itself, not from a picture of another one
if (!Q.has("raw")) { const hide = cars.map((c) => c.root); hide.forEach((o) => { o.visible = false; }); const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(scene, 0, .1, 400, { size: 512, position: new THREE.Vector3(-1, 1.7, -.8) }); hide.forEach((o) => { o.visible = true; }); for (const c of cars) c.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.material.envMap = rt.texture; o.material.envMapIntensity = 1.1; } }); }

const ground = (_x, z) => (z > KERB_N - .16 && z < KERB_S ? 0 : UP), solid = (x, z, gap) => { if (Math.abs(x) > HALF - gap || Math.abs(z) > WALL - .1 - gap) return true; for (const [a, b, r] of solids) if (Math.hypot(a - x, b - z) < r + gap) return true; return false; };
const game = play({ renderer, camera, cars, hint, ground, solid, start: [num("cam", "-6.2,1.75,-2.4"), num("look", "3,.8,2.2")], help: Q.has("cam") ? "" : "Click to walk      W A S D, mouse, Shift" });

// ---- picture
const pipe = new THREE.RenderPipeline(renderer), main = pass(scene, camera); main.setMRT(mrt({ output, normal: normalView, velocity }));
const depth = main.getTextureNode("depth"), gtao = ao(depth, main.getTextureNode("normal"), camera); gtao.resolutionScale = .5; gtao.radius.value = .6; gtao.samples.value = 12;
const lit = main.getTextureNode().mul(vec4(vec3(gtao.getTextureNode().r.pow(1.2)), 1)), aa = traa(lit, depth, main.getTextureNode("velocity"), camera), glow = bloom(aa, .10, .6, 1.2);
pipe.outputColorTransform = false; pipe.outputNode = Fn(() => { const c = aa.rgb.add(glow.rgb), v = screenUV.sub(.5); let o = renderOutput(vec4(c.mul(float(1).sub(dot(v, v).mul(.45))), 1)).rgb; const l = dot(o, vec3(.2126, .7152, .0722)); o = mix(vec3(l), o, 1.1); o = mix(o, o.mul(o).mul(float(3).sub(o.mul(2))), .4); return vec4(o, 1); })();
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
let n = 0, stamp = performance.now(), last = stamp; const api = globalThis.street = { cars, camera, scene, renderer, game, keys: game.keys, fps: 0, info: renderer.info };
renderer.setAnimationLoop((now) => { game.step(Math.min(.05, (now - last) / 1000), now); last = now; pipe.render(); n++; if (now - stamp > 1000) { api.fps = Math.round(n * 1000 / (now - stamp)); n = 0; stamp = now; } });
bar.style.opacity = "0"; globalThis.yardReady = true;
