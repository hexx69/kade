// @ts-nocheck
// The garage from the first yard (src/yard/main.ts), standing on its lot in the city. After building, everything still is melted into one shape per material.
import * as THREE from "three/webgpu";
import { Fn, float, vec2, vec3, vec4, color, texture, uv, positionWorld, normalWorld, normalMap, mix, smoothstep, clamp, pow, dot, max, mx_noise_float, mx_fractal_noise_float, hash, instanceIndex, positionLocal } from "three/tsl";
import { join } from "./kit.ts";
export async function shed({ melt, world, gl, manager, base, physics, at, night, packedTextures }) {
const scene = new THREE.Group(), lights = [], tl = new THREE.TextureLoader(manager), cache = new Map(); scene.position.set(...at); scene.updateMatrixWorld(true);
const stuff = await melt.prop(), gltf = (n) => cache.get(n) ?? cache.set(n, gl.loadAsync(`${base}melt/models/${n}/${n}.glb`).then((g) => { g.scene.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.material = stuff; if (n.startsWith("rollershutter_door")) { const c = o.geometry.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * .74, c.getY(i) * .73, c.getZ(i) * .69); } }); return g.scene; })).get(n);
const tex = (n, k, metres, srgb) => { const path = `tex/${n}/${k}-1k.jpg`; const t = packedTextures?.get(path)?.clone() ?? tl.load(base + path); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / metres, 1 / metres); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const set = (n, m) => ({ d: tex(n, "diff", m, true), n: tex(n, "nor", m), r: tex(n, "arm", m) });
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ran = (a, b) => a + (b - a) * rnd();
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
// ---- things -------------------------------------------------------------------------------------------------------------------
const Y = new THREE.Vector3(), B3 = new THREE.Box3();
async function put(n, x, y, z, ry = 0, o = {}) { const src = await gltf(n, o.lite), g = new THREE.Group(), pick = o.only ? src.children.filter((c) => o.only.some((k) => c.name === k || (k.endsWith("*") && c.name.startsWith(k.slice(0, -1))))) : src.children;
  const inner = new THREE.Group(); for (const c of pick) { const k = c.clone(); inner.add(k); } B3.setFromObject(inner); if (o.only || o.centre) { B3.getCenter(Y); inner.position.set(-Y.x, o.free ? -Y.y : -B3.min.y, -Y.z); }
  g.add(inner); g.position.set(x, y, z); g.rotation.set(o.rx ?? 0, ry, o.rz ?? 0); g.scale.setScalar(o.s ?? 1); scene.add(g); return g; }
const jobs = [];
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

{ // ivy: every leaf is a small folded shape, growing up the wall from three roots
  const s = new THREE.Shape(); s.moveTo(0, 0); for (const [x, y] of [[.018, .012], [.042, .010], [.034, .032], [.046, .052], [.022, .050], [0, .078], [-.022, .050], [-.046, .052], [-.034, .032], [-.042, .010], [-.018, .012]]) s.lineTo(x, y);
  const g = new THREE.ShapeGeometry(s), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * .45 + p.getY(i) * p.getY(i) * -2.2); g.computeVertexNormals();
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: .46 }), h = hash(instanceIndex), h2 = hash(instanceIndex.add(911)); m.colorNode = mix(mix(vec3(.012, .034, .008), vec3(.045, .088, .016), h), vec3(.11, .075, .016), smoothstep(.93, 1, h2)); m.emissiveNode = vec3(.002, .005, .0005).mul(h);
  const N = 9500, im = new THREE.InstancedMesh(g, m, N), o = new THREE.Object3D(); let k = 0;
  const grow = (x, z, n, height, spread, ry = 0) => { for (let i = 0; i < n && k < N; i++) { const t = Math.pow(rnd(), .72), y = t * height * (.72 + .28 * Math.sin(i * .37)), w = spread * (.35 + .75 * Math.sin(Math.min(1, t * 1.15) * 2.6)) * (.75 + .25 * Math.sin(y * 4.1 + x)), a = (rnd() + rnd() - 1) * w, d = .02 + rnd() * rnd() * .15; o.position.set(x + (ry ? d * -1 : a), y + .02, z + (ry ? a : d)); o.rotation.set(ran(-.95, -.1), ry + ran(-.75, .75), Math.PI + ran(-.9, .9), "YXZ"); o.scale.setScalar(ran(.65, 1.55)); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); } };
  grow(-6.55, .9, 3600, 2.55, .85); grow(5.95, 0, 2700, 3.1, .5); grow(-8.2, -.6, 1900, 3.2, 1.3, -Math.PI / 2); grow(12.9, 0, 1300, 2.2, .4); im.count = k; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

await Promise.all(jobs.map((j) => j.catch((e) => console.error("shed", e))));
// ---- the name over the door ----------------------------------------------------------------------------------------------------
{ const c = document.createElement("canvas"); c.width = 2048; c.height = 320; const x = c.getContext("2d"); x.font = "600 270px 'Futura','Avenir Next','Helvetica Neue',sans-serif"; x.letterSpacing = "26px"; x.fillStyle = "#fff"; x.textBaseline = "middle"; x.textAlign = "center"; x.fillText("SALTMOOR", 1036, 172);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; const n = mx_fractal_noise_float(positionWorld.mul(vec3(7, 7, 7)), 4).mul(.5).add(.5), run = smoothstep(.5, .9, mx_noise_float(vec3(positionWorld.x.mul(14), positionWorld.y.mul(.8), 1)).mul(.5).add(.5));
  for (let i = 0; i < 9; i++) { const m = new THREE.MeshStandardNodeMaterial({ alphaTest: .5 }); m.opacityNode = texture(t).a; m.colorNode = mix(vec3(.40, .085, .018), vec3(.055, .022, .010), clamp(smoothstep(.52, .80, n).mul(.75).add(run.mul(.28)), 0, 1)).mul(i === 8 ? 1 : .5); m.roughnessNode = mix(float(.5), float(.95), n); const o = mesh(new THREE.PlaneGeometry(4.9, .766), m, 4.35, 3.72, .035 + i * .009); o.castShadow = i === 8; } }
// one lamp somebody left on, and a work light inside
{ const l = new THREE.PointLight(0xffa24d, 9, 9, 2); l.position.set(8.6, 3.12, .52); lights.push([l, 9]); const b = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffb566).multiplyScalar(9) })); b.position.set(8.6, 3.2, .2); scene.add(b);
  const w = new THREE.SpotLight(0xffb066, 26, 9, 1.05, .8, 2); w.position.set(5.9, 2.9, -2.2); w.target.position.set(3.4, .4, -3.6); scene.add(w.target); lights.push([w, 26]); }
for (const [x, w] of [[-5.2, 2.1], [-2.0, 1.6]]) box(w + .1, 1.5, .02, dark, x + w / 2, 1.62, .62);

// ---- melt: one shape per material; the shutter stays by itself because it moves
scene.remove(shutter); scene.updateMatrixWorld(true); const still = new Map(), inv = scene.matrixWorld.clone().invert(), out = new THREE.Group(); out.position.copy(scene.position); const keep = []; scene.traverse((o) => { if (o.isInstancedMesh) { keep.push(o); return; } if (o.isMesh) { const g = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)); (still.get(o.castShadow) ?? still.set(o.castShadow, []).get(o.castShadow)).push([g, o.material]); } });
for (const [cast, list] of still) for (const [g, m] of join(list)) { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.name = "shed"; out.add(o); } for (const o of keep) { o.updateMatrixWorld(true); out.add(o); } shutter.updateMatrixWorld(true); out.add(shutter); world.add(out); for (const [l] of lights) out.add(l);
const [X, AY, Z] = at, B = (x, y, z, hx, hy, hz) => physics.box(X + x, AY + y, Z + z, hx, hy, hz); B(1.85, 2.5, -.15, .85, 2.5, .15); B(9.4, 2.5, -.15, 3.7, 2.5, .15); B(4.1, 3.9, -.15, 1.7, 1.15, .15); B(.85, 2.5, -4.5, .15, 2.5, 4.5); B(7.7, 2.5, -4.5, .15, 2.5, 4.5); B(7, 2.5, -8.9, 6, 2.5, .15); B(10.4, 2.5, -4.5, 2.6, 2.5, 4.4); B(-3.6, 1.9, -2.3, 4.6, 1.9, 3.2);
const door = physics.world.createRigidBody((await import("./physics.ts")).RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(X + 4.12, AY + 1.4, Z - .16)); physics.world.createCollider((await import("./physics.ts")).RAPIER.ColliderDesc.cuboid(1.7, 1.4, .06), door);
/* The lamps stay in the city when the shed is hidden: a change in the number of lights makes the renderer prepare every material again, which stops the picture for seconds. */ out.updateMatrixWorld(true); for (const [l] of lights) { world.attach(l); if (l.target) world.attach(l.target); }
const shutterPose = { x: X + 4.12, y: AY + 1.4, z: Z - .16 };
const s = { group: out, open: 0, want: 0, at: new THREE.Vector3(X + 4.1, AY, Z), update(dt, eye) { out.visible = eye.distanceTo(s.at) < 130; for (const [l, p] of lights) l.intensity = p * (.25 + night.value * .75) * (out.visible ? 1 : 0); if (!s.want && s.open > 0 && s.blocked) s.want = 1;
if (Math.abs(s.want - s.open) > .001) { s.open += Math.sign(s.want - s.open) * Math.min(dt / 2.4, Math.abs(s.want - s.open)); shutter.position.y = s.open * 1.62; shutterPose.y = AY + 1.4 + s.open * 2.7; door.setNextKinematicTranslation(shutterPose); } } };
return s; }
