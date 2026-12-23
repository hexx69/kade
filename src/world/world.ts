// @ts-nocheck
// Puts the parts together: sky and sun, city, cars, traffic, player, picture. Measures are metres and seconds.
import { CLERK_MODELS, HERO_MODELS, PEER_MODELS } from "./looks.ts";
import { HarborBus } from "./harbor-bus.ts";
import { Residents } from "./residents.ts";
import { ShopClerks } from "./shop-clerks.ts";
import { shutterBlocked } from "./shutter.ts";
import { streamPath } from "./streaming.ts";
import { FrameProfile } from "./frame-profile.ts";
import { illustrated } from "./illustrated.ts";
import { Lamps } from "./street-lamps.ts";
import { HarborWildlife, promenadeFlowers } from "./harbor-wildlife.ts";
import { cityURL } from "./city-url.ts";
import * as THREE from "three/webgpu";
import { Fn, If, float, vec3, vec4, mix, smoothstep, dot, pass, mrt, output, normalView, velocity, screenUV, renderOutput, positionView, positionWorld, exp, fog, color, time, positionLocal, normalLocal, transformNormalToView, normalize, texture, uv, mx_noise_float, sin, uniform, vec2, screenSize } from "three/tsl";
import { makeLoaders } from "./packed.ts";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { ssr } from "three/addons/tsl/display/SSRNode.js";
import { traa } from "three/addons/tsl/display/TRAANode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { Kit } from "./kit.ts"; import "./catalog.ts"; import { Surfaces } from "./surfaces.ts"; import { Physics, STEP } from "./physics.ts"; import { build, signals, harborStops, lay, plan, QUAY } from "./city.ts"; import { Garage } from "./cars.ts"; import { Traffic, park } from "./traffic.ts"; import { Player, needsRighting } from "./player.ts"; import { People, Crowd, CAST } from "./people.ts"; import { shed } from "./shed.ts"; import { Melt } from "./melt.ts"; import { Voices } from "./voices.ts"; import { Sky, signs, fascias, still } from "./sky.ts"; import { Hero } from "./hero.ts"; import { dirt } from "./dirt.ts"; import { createUI } from "../ui/ui.ts"; import { immerse, startFull } from "../ui/immerse.ts";

import { ShopRooms, yardMaterials } from "./shop-rooms.ts";
import { lastBreath } from "./last-breath.ts";
import { Cinema } from "./cinema.ts";
import { DrivingCinema, FreeFraming } from "./player-cinema.ts";
import { studio } from "./studio.ts";
import { Play, playControls } from "./play.ts";

const Q = new URLSearchParams(location.search), num = (k, d) => (Q.get(k) ?? d).toString().split(",").map(Number), base = "/city/", clock = performance.now();
// ---- title, menus, settings. They exist before the world does, so what they ask for is kept until there is something to apply it to.
const G = { mode: "story", ready: false, set: null }; // what the menu may reach
const ui = createUI({ plan, lay, ...playControls(G), onResume() { G.player?.lock(); if (G.player) G.player.frozen = false; applyAudio(G.set); G.player?.snd?.resume(); G.voices?.resume(); }, onPause() { G.stopPlayerCameras?.(); if (G.player) { G.player.frozen = true; G.player.keys.clear(); } if (!G.player?.fatalHit) G.player?.snd?.pause(); G.voices?.pause(); save(); }, onRestart() { G.play.restart(); }, apply(s, changed) { G.set = s; if (G.ready) apply(s, changed); }, sound: { start() { G.voices?.start(); G.player?.lock(); applyAudio(G.set); startFull(); } }, capture: () => G.capture?.(), timeOfDay: () => sky.hour, toggleFraming: () => G.toggleFraming?.(), isFraming: () => G.framing?.active });
immerse();
illustrated.value = Number(ui.settings.artStyle === "Illustrated");
const manager = new THREE.LoadingManager(); let part = 0, from = 0, to = .025, doing = "Unpacking"; const show_ = () => ui.progress(from + (to - from) * part, doing); manager.onProgress = (_u, a, b) => { part = Math.max(part, a / b * .95); show_(); };
/** Says what is happening and lets the browser draw it before the next heavy step. */
const marks = [], stage = (text, upTo) => { marks.push([text, Math.round(performance.now() - clock)]); console.log("[load]", text, Math.round(performance.now() - clock)); from = to; to = upTo; part = 0; doing = text; show_(); return new Promise((r) => setTimeout(r, 24)); };
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance" }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = Q.get("tone") === "agx" ? THREE.AgXToneMapping : THREE.NeutralToneMapping; renderer.toneMappingExposure = 1; document.body.prepend(renderer.domElement); await renderer.init();
if (typeof __KADE_CITY__ !== "undefined") {
  manager.setURLModifier(cityURL);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/city-worker.js", {updateViaCache:"none"}).catch(() => {});
}
const { gl, loadStack, preloadTextures, ktx2 } = await makeLoaders(renderer, manager, base);
doing = "Preparing character"; show_();
let vera = true;
try { vera = localStorage.getItem("kade.hero") !== "kade"; } catch {}
const loadHero = vera => Hero.load({ vera, gl, base, scene: new THREE.Scene(), ground: (x, z, y) => { if (!G.player) return y; const d = physics.ray(x, y + .5, z, 0, -1, 0, 1.1, player.body); return d < 1.1 ? y + .5 - d : y; } });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .12, 1500);
const voices = new Voices(camera, base + "audio/");
let hero = await loadHero(vera);
if (!Q.has("res")) {
  const selection = await studio(hero,loadHero,ui.keys,() => ui.settings.motion,() => { void voices.start().catch(error => console.warn("Voice audio unavailable",error)); });
  G.mode = selection.mode;
  hero = selection.hero;
}
await stage("Loading street textures", .06);
async function metadata(path) {
  const response = await fetch(base + path, {cache:"no-cache"});
  if (!response.ok) throw Error(path + " failed (" + response.status + ")");
  return response.json();
}
const [{textures:packedTextures,loadGarage},physics,windows,houses,furniture,materials] = await Promise.all([
  preloadTextures(), Physics.make(), metadata("kit/relief/list.json"), metadata("buildings/index.json"),
  metadata("furniture/materials.json"), metadata("buildings/materials.json"),
]);

const S = new Surfaces(manager, base, packedTextures), kit = new Kit(gl, base); const sky = new Sky({ scene, renderer, camera, night: S.night, morningDamp: S.morningDamp }), sun = sky.sun; sky.illustrated = !!illustrated.value; sky.set(Q.get("hour") ?? 17.6); sky.speed = num("speed", 60)[0]; /* one game hour per real minute */ S.windows = windows;
const constrained = navigator.connection?.saveData || (navigator.deviceMemory ?? Infinity) <= 4;
const melt = new Melt(loadStack, !constrained); kit.melt = melt; const [propM, treeM, bushM] = await Promise.all([melt.prop(), melt.tree(false, sky.air.uniforms), melt.tree(true, sky.air.uniforms)]);
kit.dress = (m, p) => { if (melt.has(p.file)) return p.dress === "tree" ? (p.low ? bushM : treeM) : propM; if (p.dress === "nyc") return S.nyc(m, !!kit.houses?.[p.file.slice("buildings/".length, -4)]?.room); if (p.dress === "street") return S.street(m); if (p.dress === "facade") return S.facade(m, p.sheet + "-" + m.name); return S.plain(m, { glow: p.glow }); };

kit.houses = Object.fromEntries(houses.map((b) => [b.name, b])); S.furniture = furniture; S.house = materials; await stage("Building the streets", .12);
const city = await build({ scene, kit, S, physics });
marks.push(["Street collision ready", Math.round(performance.now() - clock)]);
const shopRooms = new ShopRooms(scene, gl, base, Object.values(kit.houses).flatMap((house) => house.room ? [{ house: house.name, file: house.room.file }] : []), city.shops, yardMaterials(S)); kit.bake(scene); const show = signals(scene, physics); scene.traverse((q) => { if (q.isMesh && q.castShadow && q.instanceMatrix?.usage !== THREE.DynamicDrawUsage) still(q); }); const grime = await dirt({ scene, base, city, houses: city.walls, seed: 439, night: S.night }); await stage("Parking the cars", .58); const garage = new Garage(gl, base, scene, physics), traffic = new Traffic(garage, physics); garage.eye = camera.position; garage.melt = melt; garage.night = S.night; const lamps = new Lamps(scene, city.lamps, S.night); { let k = 9; fascias(scene, city.fascia, S.night); signs(scene, city.boards, S.night, (n) => (k = (k * 16807) % 2147483647) % n); }
const benches = city.benches.filter(([, , z]) => z > QUAY - 5);
const wildlife = G.mode === "story" ? new HarborWildlife(scene, lamps.fixtures,
  promenadeFlowers(scene, benches, QUAY),
  benches.filter((_, i) => i % 2 === 0).map(([x, y, z]) => ({ x, y, z: z - 1.5 })),
  benches.filter((_, i) => i % 4 === 1).map(([x]) => ({ x, y: 1, z: QUAY + 18 }))) : null;
const fullStory = G.mode === "story" && !Q.has("few");
const few = G.mode==="online" || Q.has("few"), fleet = ["taxi", "sedan", "suv", "taxi", "hatch", "minivan", "cop", "wagon", "coupe", "taxi", "bus", "pickup", "postvan", "offroad", "schoolbus", "compact"];
{ const { X, Z } = lay; for (const [k, x, z, yaw] of [["polestar", X[1] - 24, Z[2] - 4.45, Math.PI * 1.5], ["sedan71", X[1] - 31, Z[2] - 4.45, Math.PI * 1.5], ["roadjack", X[1] - 38, Z[2] - 4.45, Math.PI * 1.5], ["coupe75", X[1] - 17, Z[2] + 4.45, Math.PI / 2], ["fiat126", X[1] - 24, Z[2] + 4.45, Math.PI / 2], ["spitfire", X[1] - 31, Z[2] + 4.45, Math.PI / 2], ["supra", X[1] - 38, Z[2] + 4.45, Math.PI / 2]].slice(0, few ? 1 : 9)) await garage.add(k, x, z, yaw);
  if (!few || Q.has("roadster")) await garage.add("roadster", X[1] - 10, Z[2] + 4.45, Math.PI / 2);
}
if (!few) {
  await park(garage, ["sedan", "hatch", "coupe", "minivan", "offroad", "pickup", "wagon", "suv", "compact", "sedan71"], 5, .34, fullStory);
  const retire = car => {
    physics.world.removeRigidBody(car.body);
    physics.before.splice(physics.before.indexOf(car.tick), 1);
    physics.moving.delete(car.track);
    car.kind.list.splice(car.kind.list.indexOf(car), 1);
    return false;
  };
  const seen = new Set();
  garage.cars = garage.cars.filter(car => {
    for (const other of seen) if (Math.hypot(other.pos.x - car.pos.x, other.pos.z - car.pos.z) < 5.4) return retire(car);
    seen.add(car);
    return true;
  });
  if (fullStory) {
    // Keep the old damage IDs for surviving parked and fleet cars when curb
    // space is reassigned to the route.
    for (const kind of garage.kinds.values()) {
      kind.retiredParking = 0;
      kind.list.forEach((car, slot) => { car.parkedSlot = slot; });
    }
    garage.cars = garage.cars.filter(car => {
      if (!car.harborBay) return true;
      car.kind.retiredParking++;
      return retire(car);
    });
  }
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let n = 0;
  for (let j = 0; j < lay.Z.length; j++) for (let i = 0; i < lay.X.length; i++) for (const d of D) {
    if (n >= fleet.length || !traffic.open(i + d[0], j + d[1]) || (i * 3 + j * 5 + D.indexOf(d)) % 2 !== 0) continue;
    const kind = fleet[n++];
    if (!fullStory || kind !== "bus") await traffic.add(kind, i, j, d, .35 + (n % 3) * .15);
  }
}
const harborBus = fullStory ? await HarborBus.create(traffic, harborStops) : null;
const home = [lay.X[1] - 30, plan.kerb + .1, lay.Z[1] - 8.4] /* open pavement: the camera needs three metres behind him */, at = Q.has("at") ? num("at") : home, player = new Player({ renderer, camera, physics, garage, say: (t, action) => ui.hint(t, action), keys: ui.keys, at, to: Q.has("to") ? num("to") : [lay.X[1] - 70, 1.6, lay.Z[1] - 9.5] }); player.home = home; player.homeTo = [lay.X[1] - 70, 1.6, lay.Z[1] - 9.5];
await stage("Waking people up", .66);
const people = new People(gl, base, scene, 24), crowd = new Crowd(people, physics, traffic, garage, voices);
const heroModel = hero.vera ? HERO_MODELS.vera : HERO_MODELS.kade;
people.melt = melt;
function wildlifeFrame(dt) {
  if (!wildlife) return;
  for (let i = 0; i < wildlifeCars.length; i++) {
    const sample = wildlifeCars[i], car = garage.cars[i];
    sample.x = car.pos.x;
    sample.z = car.pos.z;
    sample.speed = car.off || car.damage?.exploded ? 0 : car.roadSpeed;
  }
  wildlife.update(dt, camera.position, player.car?.pos ?? player.at, wildlifeCars,
    sky.hour, sky.weather === "Damp" ? 1 : 0, S.night.value);
}
await people.start([heroModel, ...Object.values(CLERK_MODELS), ...(few ? PEER_MODELS : CAST)]);
crowd.player = player; traffic.crowd = crowd; traffic.walker = player; player.crowd = crowd; traffic.things = city.moving;
player.me = await people.add(heroModel, "hero", "player", hero.outfit);
player.hero = hero; player.interiorAt = city.interiorAt; scene.add(hero.root);
if (!few) { await crowd.walkers(num("walkers", 58)[0]); await crowd.groups(num("groups", 9)[0]); for (let i = 0; i < city.benches.length; i += 3) { const [x, y, z, ry] = city.benches[i]; await crowd.still(x + Math.cos(ry) * .3, y, z - Math.sin(ry) * .3, ry, ["sit", "sit_relaxed", "sit_look_around"][i % 3 === 0 ? (i / 3) % 3 : 0], ["woman_9", "man_8", "woman_5", "man_5", "woman_10", "man_9"][i / 3 % 6]); } }

// ---- headlamps of the car being driven: two beams, soft at the edge, from where the lamps are
await stage("Opening the garage", .84);
if (!few) await loadGarage();
const shedLot = lay.blocks.find((b) => b.yard).yard, shedded = few ? null : await shed({ melt, packedTextures, world: scene, gl, manager, base, physics, at: [shedLot.x0 + 13.5, plan.kerb + .01, shedLot.z1 - 11], night: S.night });
const cinema = new Cinema();
const drivingCinema = new DrivingCinema(physics), framing = G.framing = new FreeFraming();
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const motion = () => ui.settings.motion && !reduced.matches;
const playableCamera = () => G.mode === "story" && ui.started && !ui.paused && !Q.has("free") &&
  !player.script && !player.pinned && player.health > 0;
function stopFraming() {
  if (!framing.active) return;
  framing.stop(camera);
  player.keys.clear(true);
}
G.stopPlayerCameras = () => { stopFraming(); drivingCinema.stop(camera); };
addEventListener("blur", G.stopPlayerCameras);
G.toggleFraming = () => {
  if (framing.active) { stopFraming(); return; }
  if (!playableCamera()) return;
  drivingCinema.stop(camera);
  cinema.stop(camera);
  framing.start(camera, player.car?.pos ?? player.at);
  player.keys.clear();
};
player.onCameraLook = (x, y) => {
  if (!framing.active) return false;
  framing.aim(x * player.opt.sense, y * player.opt.sense * player.opt.invert);
  return true;
};
player.onDriveCinema = () => {
  if (!playableCamera() || !motion() || player.car.wet || player.car.damage?.exploded) return;
  cinema.stop(camera);
  drivingCinema.toggle(player.car);
};
player.onRightCar = player.onChangeCamera = () => drivingCinema.stop(camera);
function startShot(kind) {
  if (!motion() || Q.has("free")) return;
  G.stopPlayerCameras();
  cinema.start(kind, player);
}
function missionComplete() {
  if (!ui.paused && !player.weaponAim && !player.eyes) startShot("complete");
}
function outcome(kind, resume) {
  startShot(kind);
  const eyes = player.eyes;
  const hit = kind === "down" && player.fatalHit;
  const cause = hit ? hit.cause + (hit.source ? " · " + hit.distance + " m" : "") : "";
  if (kind === "down" && player.snd) {
    lastBreath(player.snd.context,player.snd.out,hero.vera);
    setTimeout(()=>{if (ui.paused && player.fatalHit === hit) player.snd?.pause()},950);
  }
  player.zoom = 1;
  if (cinema.shot && !player.car && !player.swims) {
    player.eyes = false;
    player.vel.set(0,0,0);
    if (kind === "down") player.act("knocked_down", 1.18);
  }
  if (kind === "arrested") save();
  ui.outcome(kind, () => {
    cinema.stop(camera);
    player.eyes = eyes;
    resume();
    save();
    startShot("arrival");
  }, cause);
}
const play = G.play = await Play.load({ outcome, missionComplete, saveCheckpoint: save, story: G.mode === "story", scene, camera, physics, city, kit, lamps, garage, traffic, people, crowd, player, ui, voices, sky, shed: shedded });
const wildlifeCars = garage.cars.map(() => ({ x: 0, z: 0, speed: 0 }));
if (harborBus) play.residents = crowd.residents = await Residents.create(crowd, play, harborBus, kit, () => sky.hour);
const shopClerks = await ShopClerks.create(people, play.economy, player.at);
await people.cabins(traffic, play.patrols, player);
const beams = [-1, 1].map((s) => { const l = new THREE.SpotLight(0xffe6c0, 0, 70, .46, 1, 1.7); l.userData.s = s; scene.add(l, l.target); return l; });
function beam() { const c = player.car, on = c ? c.head : 0; for (const l of beams) { l.intensity += (on * 260 - l.intensity) * .2; if (!c) continue; const s = l.userData.s, f = c.fwd, h = c.length / 2 + .05; l.position.set(c.pos.x + f.x * h + f.z * s * c.width * .34, c.pos.y + .66, c.pos.z + f.z * h - f.x * s * c.width * .34); l.target.position.set(l.position.x + f.x * 14 + f.z * s * .5, c.pos.y - .1, l.position.z + f.z * 14 - f.x * s * .5); } }

// ---- picture
const pipe = new THREE.RenderPipeline(renderer), main = pass(scene, camera);
main.setMRT(mrt({ output, normal: vec4(normalView, 0), velocity }).setClearColor("normal", 0x000000, 0));
const depth = main.getTextureNode("depth"), normals = main.getTextureNode("normal"), beauty = main.getTextureNode();
const gtao = ao(depth, normals, camera); gtao.resolutionScale = .5; gtao.radius.value = .7; gtao.samples.value = 8;
// The spare alpha channel in the normal buffer carries puddle and car-coat Fresnel weight.
const reflections = uniform(G.set?.reflections ?? 2);
const trace = ssr(beauty, depth, normals, { camera, metalnessNode: normals.a.sub(.055) });
trace.maxDistance.value = 7.5; trace.thickness.value = .19;
const drawReflections = trace.updateBefore.bind(trace);
trace.updateBefore = (frame) => { if (reflections.value > 0) drawReflections(frame); };
const setReflections = (level) => {
  reflections.value = level;
  trace.resolutionScale = level === 1 ? .35 : .5;
  trace.quality.value = [.12, .13, .20, .34][level];
};
setReflections(reflections.value);
const shade = uniform(1), crisp = uniform(.28);
const lit = Fn(() => {
  const c = beauty.rgb.mul(mix(float(1), gtao.getTextureNode().r.pow(1.15), shade)).toVar();
  If(reflections.greaterThan(0), () => {
    const reflected = trace.getTextureNode().toVar();
    const weight = smoothstep(.045, .90, normals.a);
    c.assign(c.mul(float(1).sub(weight.mul(reflected.a).mul(.24)))
      .add(reflected.rgb.min(vec3(2.4)).mul(weight).mul(.54)));
  });
  return vec4(c, 1);
})();
const aa = traa(lit, depth, main.getTextureNode("velocity"), camera), glow = bloom(aa, .12, .50, 1.47);
pipe.outputColorTransform = false;
pipe.outputNode = Fn(() => { const tx = aa.getTextureNode(), px = vec2(1).div(screenSize), mid = tx.sample(screenUV).rgb.toVar(), around = tx.sample(screenUV.add(vec2(px.x, 0))).rgb.add(tx.sample(screenUV.sub(vec2(px.x, 0))).rgb).add(tx.sample(screenUV.add(vec2(0, px.y))).rgb).add(tx.sample(screenUV.sub(vec2(0, px.y))).rgb).mul(.25), edge = mid.sub(around), sharp = mid.add(edge.mul(crisp).div(mid.dot(vec3(.33)).add(.6)).clamp(-.25, .25)).max(0), c = sharp.add(glow.rgb), v = screenUV.sub(.5); let o = renderOutput(vec4(c.mul(float(1).sub(dot(v, v).mul(.10))), 1)).rgb; const l = dot(o, vec3(.2126, .7152, .0722)); o = mix(vec3(l), o, .965); const shade = smoothstep(.04, .44, l); const grade = mix(vec3(.91, .96, 1.08), vec3(1.02, 1, .975), shade); return vec4(o.mul(mix(vec3(1), grade, illustrated)), 1); })();
const profiler = Q.has("profile") ? new FrameProfile() : null;
const buildId = document.querySelector('meta[name="kade-build"]')?.content ?? "dev";
if (profiler) {
  renderer.info.autoReset = false;
  document.addEventListener("visibilitychange", () => profiler.pause());
}
function profile(scenario = Q.get("profile") || "story", device = Q.get("device") || navigator.userAgent) {
  if (!profiler) return null;
  return { ...profiler.snapshot(), scenario, device, preset: ui.settings.quality, build: buildId,
    width: innerWidth, height: innerHeight, pixelRatio: renderer.getPixelRatio(),
    devicePixelRatio, bufferWidth: renderer.domElement.width, bufferHeight: renderer.domElement.height,
    calls: renderer.info.render.drawCalls ?? null, triangles: renderer.info.render.triangles ?? null,
    memory: { ...renderer.info.memory }, loadMarks: marks.slice() };
}
// Resolution follows the machine: never more than the window has, less when frames come late
let ratio = Q.has("res") ? num("res")[0] : 1; const fit = () => { profiler?.reset(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight); }; fit(); addEventListener("resize", fit);

const api = globalThis.world = { profile, resetProfile: () => profiler?.reset(), missionComplete, cinema, drivingCinema, framing, shed: shedded, lay, sky, people, crowd, scene, camera, renderer, physics, garage, traffic, player, city, kit, sun, play, ui, keys: player.keys, fps: 0, slow: 0, get ratio() { return ratio; }, info: renderer.info, loaded: 0, cpu: 0 }; const o = new THREE.Object3D(), snap = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), qq = new THREE.Quaternion(); const api_ = globalThis.loading = { marks };
async function warmOpeningStreet() {
  await stage("Catching the light", .97);
  if (!Q.has("free")) player.frame(.016, 0);
  camera.updateMatrixWorld();
  garage.draw(camera, player.car); play.residents?.draw();
  people.draw(0, camera);
  kit.look(camera.position, 1, player.at);
  const was = [], materials = new Set();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const selected = [];
  scene.traverseVisible(q => {
    if (!q.isMesh) return;
    was.push(q);
    if (!q.frustumCulled || frustum.intersectsObject(q)) {
      selected.push(q);
      materials.add(q.material);
    }
  });
  api_.materials = materials.size;
  // Draw visible geometry in small batches so the first street can be ready
  // without uploading every distant mesh. The renderer prepares later views.
  const groups = new Map();
  for (const q of selected) {
    if (q.isInstancedMesh && !q.count || q.name === "people" && !q.geometry.instanceCount) continue;
    const group = groups.get(q.material);
    if (group) group.push(q);
    else groups.set(q.material, [q]);
  }
  for (const q of was) q.visible = false;
  const batches = [...groups.values()];
  sky.update(0);
  for (let i = 0; i < batches.length; i += 8) {
    const batch = batches.slice(i, i + 8);
    for (const meshes of batch) for (const q of meshes) q.visible = true;
    for (const l of sky.csm.lights) l.shadow.needsUpdate = true;
    pipe.render();
    for (const meshes of batch) for (const q of meshes) q.visible = false;
    part = i / batches.length;
    show_();
    await new Promise(r => setTimeout(r, 0));
  }
  for (const q of was) q.visible = true;
  for (const l of sky.csm.lights) l.shadow.needsUpdate = true;
}
// ---- settings
let auto = true, target = 60, ceiling = 1, distance = 1;
function apply(s, changed) {
  profiler?.reset();
  auto = s.autoSharpness && !Q.has("res"); target = s.targetFps; ceiling = Math.min(devicePixelRatio, 2) * s.renderScale / 150; if (!Q.has("res") && (!changed || /renderScale|autoSharpness|quality/.test(changed))) { ratio = Math.max(.6, ceiling); fit(); }
  if (sky.shade !== s.shadows) { sky.shadows(s.shadows); lamps.shadows(s.shadows); } shade.value = [0, .7, 1, 1][s.ambientShade]; gtao.samples.value = [4, 6, 8, 16][s.ambientShade]; distance = s.viewDistance / 900; camera.far = Math.max(500, s.viewDistance * 1.6); camera.updateProjectionMatrix();
  setReflections(s.reflections); S.streetDetail.value = s.textures;
  crowd.limit = Math.round(crowd.list.length * Math.min(1, s.people / 100)); traffic.limit = Math.round(traffic.drivers.length * Math.min(1, s.traffic / 100)); Object.assign(player.opt, { fov: s.fov - 4, far: s.cameraDistance / 100, driveFar: s.drivingCameraDistance / 100, sense: s.sensitivity / 100, invert: s.invert ? -1 : 1, sway: s.motion ? 1 : 0 });
  sky.bright = s.brightness / 100;
  const styleChanged = sky.illustrated !== (s.artStyle === "Illustrated");
  sky.illustrated = s.artStyle === "Illustrated";
  illustrated.value = Number(sky.illustrated);
  if (!Q.has("speed")) sky.speed = s.timeSpeed;
  const weatherChanged = sky.weather !== s.weather;
  sky.weather = s.weather;
  if (changed === "timeOfDay") {
    sky.set(s.timeOfDay);
    save();
  } else sky.apply(weatherChanged || styleChanged);
  if (changed === "timeOfDay" || weatherChanged || styleChanged) {
    lamps.update(camera.position);
    G.still = 0;
  }
  player.damp = s.weather === "Damp";
  applyAudio(s); }
function applyAudio(s) {
  if (!s) return;
  const master = s.master / 100, city = s.city / 100, sound = G.player?.snd;
  G.voices?.mix(master, s.voices / 100, city);
  if (sound) { sound.out.gain.value = .8 * master; sound.vol.engine = s.engine / 100; sound.vol.city = city; }
}
// ---- saving: the player's own browser keeps it
const KEEP = "kade.autosave.1"; function save() { if (G.mode==="online" || !G.ready || !ui.started || Q.has("res")) return; try { localStorage.setItem(KEEP, JSON.stringify({ v: 1, when: Date.now(), hour: sky.hour, player: play.checkpoint(), gameplay: play.save() })); } catch { /* private window */ } } addEventListener("pagehide", save); setInterval(() => { if (!ui.paused) save(); }, 10000);
G.player = player; G.voices = voices; G.capture = () => { pipe.render(); return renderer.domElement; };
{ let s = null; try { s = JSON.parse(localStorage.getItem(KEEP) ?? "null"); } catch { /* damaged */ } if (G.mode==="story" && s?.v === 1 && !Q.has("at") && !Q.has("res") && player.load(s.player)) { if (!Q.has("hour") && Number.isFinite(s.hour)) sky.set(s.hour); play.restore(s.gameplay); } }
if (G.mode==="online") {
  const {walkRoom}=await import("../network/walk.ts");
  const peers=[];
  for (let i = 0; i < 7; i++) peers.push(await people.add(PEER_MODELS[i % PEER_MODELS.length], "peer", "slot/" + i));
  const shore=lay.Z[2]+11;
  player.view([0,.15,shore],[10,1.5,shore]);
  player.room=await walkRoom(player,peers,shore);
}
await warmOpeningStreet();
// ---- what can this machine do? Draw some frames, wait for the graphics card, choose the sharpness from the time it took
if (!Q.has("res") && (G.set ?? ui.settings).autoSharpness) { await stage("Checking what your graphics card can do", 1); ratio = 1; fit(); player.frame(.016, 0); camera.updateMatrixWorld(); people.draw(.016, camera); garage.draw(camera, null); play.residents?.draw(); sky.update(0); kit.look(camera.position); const queue = renderer.backend.device.queue; let t = 0; for (let i = 0; i < 14; i++) { const a = performance.now(); pipe.render(); await queue.onSubmittedWorkDone(); if (i > 3) t += performance.now() - a; } G.frameMs = t / 10; const room = Math.sqrt(13 / Math.max(3, G.frameMs)); G.fits = Math.max(.85, Math.min(devicePixelRatio, 2, room)); console.log("[load] one frame takes", G.frameMs.toFixed(1), "ms; sharpness", G.fits.toFixed(2)); }
/** Something broke that cannot be mended while running. Keep the place, load again by itself; give up after two tries in five minutes and say why. */
function again(why) { if (G.over) return; G.over = true; console.error("[stopped]", why); save(); renderer.setAnimationLoop(null); let tries = []; try { tries = JSON.parse(sessionStorage.getItem("kade.again") ?? "[]").filter((t) => Date.now() - t < 3e5); sessionStorage.setItem("kade.again", JSON.stringify([...tries, Date.now()])); localStorage.setItem("kade.lasterror", new Date().toISOString() + " " + why); } catch { /* private window */ }
  const box = document.createElement("div"); box.className = "kade-stopped"; box.setAttribute("role", "alert"); const line = document.createElement("p"), go = document.createElement("button"); line.textContent = tries.length < 2 ? "The picture stopped. Your place is saved, loading again." : "The game stopped twice. Lower the quality in Settings, or send this line: " + why; go.textContent = "Load again"; go.onclick = () => location.reload(); box.append(line, go); document.body.append(box); document.exitPointerLock?.(); if (tries.length < 2) setTimeout(() => location.reload(), 1800); }
renderer.onDeviceLost = (info) => again("graphics card lost: " + (info?.message ?? "no reason given"));
addEventListener("pagehide", event => {
  if (event.persisted) return;
  G.over = true;
  renderer.setAnimationLoop(null);
  wildlife?.dispose();
  ktx2.dispose();
  pipe.dispose();
  void renderer.dispose().catch(() => {});
});
G.ready = true; apply(G.set ?? ui.settings); if (G.fits && auto) { ratio = Math.min(ceiling, Math.max(ceiling * .8, G.fits)); fit(); }
const cars_ = traffic.drivers.map((d) => d.car.pos), state = { x: 0, z: 0, heading: 0, officers: play.officers, traffic: cars_, speedKmh: 0, gear: undefined, street: "", fps: 0 }, avenues = ["Dock Avenue", "Mercy Avenue", "Orchard Avenue", "Foundry Avenue"], streets = ["Pike Street", "Tallow Street", "Waterfront Drive"];
/** Which street is this? The nearest one, if we stand on it. */
function where(x, z) { const H = plan.road / 2 + 4; for (let j = 0; j < lay.Z.length; j++) if (Math.abs(z - lay.Z[j]) < H) return streets[j]; for (let i = 0; i < lay.X.length; i++) if (Math.abs(x - lay.X[i]) < H) return avenues[i]; return z > lay.D / 2 ? "Waterfront Promenade" : state.street; }
function hud() { const c = player.car, p = c ? c.pos : player.at; state.x = p.x; state.z = p.z; state.heading = c ? Math.atan2(c.fwd.x, -c.fwd.z) : -player.yaw; state.speedKmh = c ? c.roadSpeed * 3.6 : undefined; state.gear = c?.gear; state.street = where(p.x, p.z); state.fps = api.fps; state.subtitle = voices.subtitle; state.cameraMode = framing.active ? "frame" : drivingCinema.shot ? "drive" : undefined; play.hud(state); ui.frame(state); }
let last = performance.now(), n = 0, stamp = last, worst = 0, cpu = 0, bad = 0, good = 0; camera.layers.enable(0);
const movers = [player.at], approach = { x: 0, z: 0 }; let framingFrame = 0, faults = 0; renderer.setAnimationLoop((now) => { try { turn(now); faults = Math.max(0, faults - .02); } catch (e) { faults++; if (faults < 3) console.error("[frame]", e?.stack ?? e); if (faults > 20) again(String(e?.message ?? e)); } });
function turn(now) { const t0 = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now; if (ui.paused && api.loaded) {
    profiler?.pause();
    if (cinema.shot === "arrested" || cinema.shot === "down") {
      if (cinema.elapsed >= 5) return;
      cinema.restore(camera);
      if (!player.car && !player.swims && player.action) {
        player.action.t = Math.min(player.action.secs, player.action.t + dt);
        player.pose(dt, player.seen, 0);
      }
      cinema.frame(camera,player,dt);
      // Re-cull the crowd from the cutaway, including shooters previously behind the camera.
      people.draw(0,camera);
      play.fx.step(dt,camera.position.x,camera.position.y,camera.position.z);
      pipe.render();
      return;
    }
    G.still = (G.still ?? 0) + 1; if (G.still < 4) pipe.render(); return; } G.still = 0;
  if (framing.active) {
    const axis = player.keys.axis("foot"), origin = player.car?.pos ?? player.at;
    player.onCameraLook(axis.lookX * dt * 2,axis.lookY * dt);
    framing.frame(camera,dt,axis.x,axis.y,physics,player.car?.body ?? player.body);
    garage.draw(camera, player.car);
    people.draw(0,camera);
    sky.update(0);
    lamps.update(camera.position, dt);
    wildlifeFrame(dt);
    if (framingFrame++ % 8 === 0) {
      kit.look(camera.position, distance, origin);
      shopRooms.look(camera.position, origin);
    }
    hud(now);
    pipe.render();
    profiler?.pause();
    stamp = now; n = cpu = worst = 0;
    return;
  }
  worst = Math.max(worst, dt); cinema.restore(camera); drivingCinema.restore(camera);
  const sim = dt * play.scale;
  physics.step(sim);
  player.car?.pose();
  if (!Q.has("free")) player.frame(sim, now);
  if (cinema.shot) {
    if (!ui.paused && (player.weaponAim || player.eyes || player.script || !ui.settings.motion || reduced.matches)) cinema.stop(camera);
    else cinema.frame(camera,player,sim);
  }
  if (drivingCinema.car) {
    const car = player.car;
    if (car !== drivingCinema.car || !playableCamera() || !motion() || player.on("lookBack") ||
        car.damage?.exploded || car.wet || needsRighting(car.quat)) drivingCinema.stop(camera);
    else drivingCinema.frame(camera,dt);
  }
  beam(); show(traffic.t);
  for (const h of city.moving) { if (!h.body.isEnabled() || (h.body.isSleeping() && h.rest)) continue; h.rest = h.body.isSleeping(); physics.pose(h.track, o.position, o.quaternion); up.set(0, -h.piece.size.y * h.scale / 2, 0).applyQuaternion(o.quaternion); o.position.add(up); o.scale.setScalar(h.scale); o.updateMatrix(); for (const [im, i] of h.meshes) { im.setMatrixAt(i, o.matrix); im.instanceMatrix.needsUpdate = true; } }
  camera.updateMatrixWorld(); garage.draw(camera, player.car); play.residents?.draw(); shopClerks.step(sim, sky.hour, play.economy, play.police.state.level); people.draw(sim, camera); sky.update(ui.started ? sim : 0); lamps.update(camera.position, sim); wildlifeFrame(sim); grime.update(sim, camera.position, movers); if (shedded) {
    shedded.blocked = !shedded.want && shedded.open > 0 && shutterBlocked(shedded.at, player.at, garage.cars);
    shedded.update(sim, camera.position);
  } play.step(sim); if (n % 8 === 0) {
    const car = player.car, origin = car?.pos ?? player.at;
    const track = car?.track;
    const vx = track ? (track.b.p.x - track.a.p.x) / STEP : player.vel.x;
    const vz = track ? (track.b.p.z - track.a.p.z) / STEP : player.vel.z;
    streamPath(approach, vx, vz);
    kit.look(camera.position, distance, origin, approach.x, approach.z);
    shopRooms.look(camera.position, origin, constrained ? 0 : approach.x, constrained ? 0 : approach.z);
  } hud(now);
  cpu += performance.now() - t0;
  if (profiler) renderer.info.reset();
  pipe.render();
  if (!api.playableAt && api.loaded && !ui.paused) {
    api.playableAt = Math.round(performance.now() - clock);
    marks.push(["First playable frame", api.playableAt]);
  }
  if (!document.hidden) profiler?.frame(now);
  n++;
  if (now - stamp > 1000) { api.fps = Math.round(n * 1000 / (now - stamp)); api.slow = Math.round(worst * 1000); api.cpu = +(cpu / n).toFixed(1); if (auto && api.loaded && !ui.paused && document.hasFocus()) { const floor = Math.min(ceiling, Math.max(.85, ceiling * .8)); if (api.fps < target * .82) { bad++; good = 0; } else if (api.fps >= target - 2) { good++; bad = 0; } else { good = bad = 0; } if (bad >= 3 && ratio > floor) { ratio = Math.max(floor, ratio - .1); bad = 0; fit(); } if (good > 15 && ratio < ceiling) { ratio = Math.min(ratio + .08, ceiling); good = 0; fit(); } } n = 0; cpu = 0; worst = 0; stamp = now; } }
console.log("[load] ready", Math.round(performance.now() - clock)); marks.push(["ready", Math.round(performance.now() - clock)]); kit.files.clear(); api.loaded = Math.round(performance.now() - clock); globalThis.yardReady = true; if (Q.has("res")) { ui.ready(); setTimeout(() => { for (const b of document.querySelectorAll("#kade-enter,.kade-title-choices button:last-of-type")) if (!b.hidden && !b.closest("[hidden]")) { b.click(); break; } }, 400); } else { await ui.ready(); startShot("arrival"); }
