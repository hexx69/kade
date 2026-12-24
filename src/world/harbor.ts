import {
  Color, DirectionalLight, FogExp2, HemisphereLight, LoadingManager, NeutralToneMapping,
  type Vector3, PCFShadowMap, PerspectiveCamera, Scene, WebGPURenderer,
} from "three/webgpu";
import { color, mix, screenUV } from "three/tsl";
import { createUI, type UIFrame } from "../ui/ui.ts";
import { harborNetwork, harborSurface } from "../ui/district-surface.ts";
import { immerse } from "../ui/immerse.ts";
import type { CityLayout } from "../ui/map.ts";
import type { Settings } from "../ui/settings.ts";
import { loadHarborData } from "./harbor-data.ts";
import { cityURL } from "./city-url.ts";
import { createHarborGeometry } from "./harbor-geometry.ts";
import { Hero } from "./hero.ts";
import { makeLoaders } from "./packed.ts";
import { Physics, type RAPIER } from "./physics.ts";
import { Player } from "./player.ts";
import type { sound } from "./sound.ts";

interface HarborWalker extends Player {
  opt: { fov: number; far: number; sense: number; invert: number; sway: number };
  snd?: ReturnType<typeof sound>;
  frozen: boolean;
  home: number[];
  homeTo: number[];
  me: { x: number; y: number; z: number; off: boolean };
  hero: Hero;
  body: RAPIER.RigidBody;
  at: Vector3;
  yaw: number;
}

const query = new URLSearchParams(location.search);
const scene = new Scene();
const camera = new PerspectiveCamera(62, innerWidth / innerHeight, .1, 1800);
const renderer = new WebGPURenderer({ antialias: false, powerPreference: "high-performance" });
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const manager = new LoadingManager();
if (cityURL("/city/hero/vera.glb") !== "/city/hero/vera.glb") {
  manager.setURLModifier(cityURL);
  navigator.serviceWorker?.register("/city-worker.js", { updateViaCache: "none" }).catch(() => {});
}
let player: HarborWalker | undefined;
let vera = true;
try { vera = localStorage.getItem("kade.hero") !== "kade"; } catch { /* Use the default character. */ }
const [data, physics] = await Promise.all([loadHarborData(), Physics.make(), renderer.init()]);
const [x0, z0, x1, z1] = data.bounds;
const layout: CityLayout = { W: x1 - x0, D: z1 - z0, X: [], Z: [], blocks: [] };
const surface = harborSurface(data);
const network = harborNetwork(data.links);
const spawn = [data.spawn.x, .22, data.spawn.z];
const facing = [spawn[0] + 30 * Math.sin(data.spawn.heading), 1.88, spawn[2] - 30 * Math.cos(data.spawn.heading)];
function applyCamera(value: Readonly<Settings>, walker: HarborWalker) {
  walker.opt.fov = value.fov;
  walker.opt.far = value.cameraDistance / 100;
  walker.opt.sense = value.sensitivity / 100;
  walker.opt.invert = value.invert ? -1 : 1;
  walker.opt.sway = value.motion ? 1 : 0;
}
const ui = createUI({
  lay: layout, plan: { road: 9, walk: 2 }, explore: { surface, network },
  supportedSettings: ["fov", "sensitivity", "invert", "motion", "brightness", "cameraDistance", "master"],
  apply(value) {
    renderer.toneMappingExposure = value.brightness / 100;
    if (!player) return;
    applyCamera(value, player);
    if (player.snd) player.snd.out.gain.value = value.master / 100;
  },
  onResume() {
    if (!player) return;
    player.frozen = false;
    player.lock();
    if (player.snd) player.snd.out.gain.value = ui.settings.master / 100;
    player.snd?.resume();
  },
  onPause() { if (player) { player.frozen = true; player.snd?.pause(); } },
  onRestart() { player?.restart(); },
  capture() { renderer.render(scene, camera); return renderer.domElement; },
});
immerse();
document.body.prepend(renderer.domElement);

ui.progress(.22, "Building the waterfront");
const hour = Number(query.get("hour") ?? 16.6);
const night = hour > 20 || hour < 5, dusk = !night && (hour > 17.7 || hour < 7);
const air = new Color(night ? "#152338" : dusk ? "#bdaca5" : "#a7c5d5");
scene.backgroundNode = mix(
  color(night ? "#091322" : dusk ? "#688199" : "#6995b7"), color(air), screenUV.y,
);
scene.fog = new FogExp2(air, night ? .0029 : .00135);
const sun = new DirectionalLight(night ? "#a1c4ff" : dusk ? "#ffd3ad" : "#fff0d4", night ? .45 : dusk ? 2.1 : 2.8);
const sky = new HemisphereLight(night ? "#abbadb" : "#d4e9ff", night ? "#273641" : "#645344", night ? 1.4 : 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -92, right: 92, top: 92, bottom: -92, near: .5, far: 310 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = .045;
sun.shadow.bias = -.00015;
scene.add(sun, sun.target, sky);
const [hero, waterfront] = await Promise.all([
  makeLoaders(renderer, manager).then(({ gl }) => Hero.load({ gl, base: "/city/", scene, vera, ground(x, z, y) {
    if (!player) return y;
    const down = physics.ray(x, y + .45, z, 0, -1, 0, .95, player.body);
    return down < .95 ? y + .45 - down : y;
  } })),
  // Start character transfers while the loading screen can still paint.
  new Promise<void>(resolve => setTimeout(resolve, 24)).then(() => {
    const waterfront = createHarborGeometry(data, scene, physics, night);
    ui.progress(.55, "Loading the explorer");
    return waterfront;
  }),
]);
const walker = new Player({
  renderer, camera, physics, garage: { cars: [] }, say: (label: string) => ui.hint(label),
  at: spawn, to: facing, keys: ui.keys,
}) as HarborWalker;
player = walker;
walker.home = spawn;
walker.homeTo = facing;
walker.me = { x: spawn[0], y: spawn[1], z: spawn[2], off: true };
walker.frozen = true;
walker.hero = hero;
applyCamera(ui.settings, walker);

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
}
resize();
addEventListener("resize", resize);
const state = { x: spawn[0], z: spawn[2], heading: data.spawn.heading, street: "Washington Street · DUMBO", fps: 0 };
let streetX = spawn[0], streetZ = spawn[2];
let time = performance.now(), sample = time, frames = 0, shadowX = Infinity, shadowZ = Infinity, drawn = false, elapsed = 0;
const view = { camera, renderer, player: walker, physics, scene, ui, mode: "waterfront", fps: 0, loaded: 0, playableAt: 0 };
Object.assign(globalThis, { world: view });
function draw(now: number) {
  const dt = Math.min(.05, Math.max(0, (now - time) / 1000));
  time = now;
  if (ui.paused && drawn) return;
  if (!ui.paused) {
    physics.step(dt);
    elapsed += dt;
  }
  walker.frame(dt, now);
  const { x, z } = walker.at;
  if (Math.hypot(x - shadowX, z - shadowZ) > 24) {
    shadowX = x; shadowZ = z;
    sun.target.position.set(x, 0, z);
    sun.position.set(x - 46, night || dusk ? 68 : 144, z - 105);
  }
  state.x = x; state.z = z; state.heading = -walker.yaw;
  waterfront.update(elapsed, x, z);
  if (Math.hypot(x - streetX, z - streetZ) > 5) {
    streetX = x; streetZ = z;
    state.street = network.streetAt(state);
  }
  if (now - sample >= 1000) {
    view.fps = state.fps = Math.round(frames * 1000 / (now - sample));
    frames = 0; sample = now;
  }
  frames++;
  ui.frame(state satisfies UIFrame);
  renderer.render(scene, camera);
  if (!ui.paused && !view.playableAt) view.playableAt = performance.now();
  drawn = true;
}
ui.progress(.9, "Lighting Water Street");
walker.frame(0, performance.now());
await renderer.compileAsync(scene, camera);
renderer.setAnimationLoop(draw);
view.loaded = performance.now();
Object.assign(globalThis, { yardReady: true });
await ui.ready();
