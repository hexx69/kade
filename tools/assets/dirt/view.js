import * as THREE from "three/webgpu";
import { dirt } from "../../../src/world/dirt.ts";

const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: "high-performance" });
await renderer.init();
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, .07, 150);
scene.background = new THREE.Color(0x98a2a4);
const sun = new THREE.DirectionalLight(0xffd1a2, 3.15);
const sky = new THREE.HemisphereLight(0xc8dfff, 0x857264, 1.26);
sun.position.set(-10, 5.5, 8);
sun.target.position.set(0, 0, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -15; sun.shadow.camera.right = 15;
sun.shadow.camera.top = 11; sun.shadow.camera.bottom = -11;
sun.shadow.normalBias = .022;
scene.add(sun.target);
scene.add(sun, sky);
const night = { value: 0 };

const loader = new THREE.TextureLoader();
async function scanned(name, repeatX, repeatY, roughness = .86) {
  const root = `/yard/tex/${name}/`, load = async file => {
    const t = await loader.loadAsync(root + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 8;
    return t;
  };
  const [map, normalMap] = await Promise.all([load("diff.jpg"), load(name === "painted_metal_shutter" || name === "old_planks_02" || name === "asphalt_04" ? "nor.jpg" : "nor-1k.jpg")]);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardNodeMaterial({ map, normalMap, roughness });
}
function slab(w, h, x, y, z, material, floor = false) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.position.set(x, y, z);
  if (floor) mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.castShadow = !floor;
  scene.add(mesh);
  return mesh;
}
const [brick, shutter, wood, cement, asphalt] = await Promise.all([
  scanned("brick_wall_001", 6, 2), scanned("painted_metal_shutter", 1.7, 1.2),
  scanned("old_planks_02", 2.6, 1.2), scanned("concrete_pavement", 11, 2),
  scanned("asphalt_04", 7, 3, .82),
]);
brick.color.setHex(0xb2a6a0);
slab(13.5, 5, -2.9, 2.654, 0, brick);
slab(2.5, 2.65, .9, 1.479, .019, shutter);
slab(6.1, 2.12, 6.93, 1.214, .055, wood);
slab(25, 4, 0, .154, 2, cement, true);
slab(25, .154, 0, .077, 4, cement);
slab(36, 14, 0, 0, 11, asphalt, true);
const dark = new THREE.MeshStandardNodeMaterial({ color: 0x424648, roughness: .62, metalness: .3 });
slab(.25, 2.8, 3.5, 1.55, .027, dark);
slab(.64, 1.02, 4.12, .68, 3.45, dark);
slab(.23, 2.8, -6.5, 1.55, .021, dark);
slab(1.25, 1, -7.5, 1.78, .021, new THREE.MeshStandardNodeMaterial({ color: 0x243233, roughness: .23 }));
const steel = new THREE.MeshStandardNodeMaterial({ color: 0x282823, roughness: .89, metalness: .35 });
for (const x of [-4.6, 5.7]) {
  slab(.62, .38, x, .001, 4.22, steel, true);
  for (let i = 0; i < 8; i++) slab(.04, .32, x + (i - 3.5) * .073, .002, 4.22, dark, true);
}

const anchors = [
  { kind: "party", at: [-4.0, 1.49, 0], width: 4.8, height: 4.6 },
  { kind: "wall", at: [-8.08, 2.19, 0] },
  { kind: "alley", at: [-1.44, 1.49, 0], width: 2.35, height: 2.1 },
  { kind: "shutter", at: [.9, 1.52, .019], width: 2.41, height: 2.5 },
  { kind: "fence", at: [6.16, 1.2, .055], width: 4.4, height: 1.8 },
  { kind: "fence", at: [8.65, 1.0, .055], width: 2, height: 1.6 },
  { kind: "glass", at: [-7.66, 1.66, .021] },
  { kind: "pole", at: [3.5, 1.25, .027], width: .25, height: .45 },
  { kind: "pole", at: [-6.5, 1.32, .021], width: .23, height: .5 },
  { kind: "box", at: [4.12, .76, 3.45] },
  { kind: "fireEscape", at: [-4.02, 3.4, 0] },
  { kind: "vent", at: [-7.25, 3.12, 0] },
  { kind: "door", at: [1.07, .154, .79] },
  { kind: "bus", at: [7.05, .154, 3.25] },
  { kind: "corner", at: [-6.61, .154, 3.23] },
  { kind: "tree", at: [2.52, .154, 2.78] },
  { kind: "tree", at: [-8.14, .154, 2.61] },
  { kind: "gutter", at: [-2.84, 0, 4.31] },
  { kind: "gutter", at: [3.1, 0, 4.32] },
  { kind: "gutter", at: [7.5, 0, 4.32] },
  { kind: "grate", at: [-4.6, .002, 4.22] },
  { kind: "grate", at: [5.7, .002, 4.22] },
  { kind: "park", at: [5.72, 0, 5.32], yaw: Math.PI / 2 },
  { kind: "stop", at: [1.64, 0, 6.82], yaw: Math.PI / 2 },
  { kind: "repair", at: [-3.82, 0, 6.27], yaw: Math.PI / 2 },
  { kind: "lane", at: [-1.83, 0, 8.12], yaw: Math.PI / 2 },
  { kind: "lane", at: [5.13, 0, 8.12], yaw: Math.PI / 2 },
  { kind: "repair", at: [6.93, 0, 6.71], yaw: Math.PI / 2 },
  { kind: "flock", at: [-5.35, .154, 2.29] },
  { kind: "flock", at: [5.48, .154, 2.09] },
];
const cables = [[[-8, 4.85, 0], [-7, 5.6, 15]], [[6, 4.5, 0], [6.8, 5.7, 15]]];
const dressing = await dirt({ scene, base: "/yard/", city: { dirtAnchors: anchors, dirtCables: cables }, seed: 439, night });
const views = {
  wide: [2.45, 3.06, 13.1, -.67, 1.5, 1.95],
  wall: [.55, 2.0, 6.35, .8, 1.45, 0],
  road: [3.2, 2.53, 10.7, -1.7, .06, 5.18],
  near: [-4.68, 1.58, 4.01, -5.29, .52, 2.06],
  fence: [8.25, 1.7, 5.0, 6.5, 1.24, .05],
};
function view(key) {
  const v = views[key] ?? views.wide;
  camera.position.set(v[0], v[1], v[2]);
  camera.lookAt(v[3], v[4], v[5]);
  camera.updateMatrixWorld();
}
function light(value) {
  night.value = value ? 1 : 0;
  sun.intensity = value ? .21 : 3.15;
  sky.intensity = value ? .48 : 1.26;
  asphalt.roughness = value ? .35 : .82;
  cement.roughness = value ? .43 : .86;
  scene.background.setHex(value ? 0x171e2d : 0x98a2a4);
}
for (const button of document.querySelectorAll("[data-view]")) button.onclick = () => view(button.dataset.view);
document.querySelector("#light").onclick = () => light(!night.value);
const params = new URLSearchParams(location.search);
view(params.get("view"));
light(params.has("night"));
dressing.update(0, camera.position);
await renderer.compileAsync(scene, camera);
const updates = new Float64Array(1024);
let previous = performance.now(), frames = 0;
renderer.setAnimationLoop(now => {
  const dt = Math.max(0, Math.min(.05, (now - previous) * .001));
  previous = now;
  const t = performance.now();
  dressing.update(dt, camera.position);
  updates[frames++ % updates.length] = performance.now() - t;
  renderer.render(scene, camera);
});
window.dirtYard = {
  view, light, decals(value) { dressing.root.visible = value; },
  stats() {
    const samples = Array.from(updates.slice(0, Math.min(frames, updates.length))).sort((a, b) => a - b);
    renderer.info.reset();
    renderer.render(scene, camera);
    const live = { ...renderer.info.render };
    const memory = { ...renderer.info.memory };
    dressing.root.visible = false;
    renderer.info.reset();
    renderer.render(scene, camera);
    const base = { ...renderer.info.render };
    dressing.root.visible = true;
    const gl = renderer.backend.gl;
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : renderer.backend.device?.adapterInfo?.description;
    const allocatedBytes = Array.from(renderer.info.resources)
      .filter(r => r.name?.startsWith("dirt/")).reduce((sum, r) => sum + r.size, 0);
    return { backend: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL", gpu, allocatedBytes, textureBytesScene: memory.texturesSize,
      budgets: dressing.budgets, measuredDraws: live.drawCalls - base.drawCalls, measuredTriangles: live.triangles - base.triangles,
      samples: samples.length, updateP95: samples[Math.floor(samples.length * .95)], updateMean: samples.reduce((a, b) => a + b, 0) / samples.length,
      updateMax: samples.at(-1) };
  },
};
console.log("[dirt yard] ready", JSON.stringify(dressing.budgets));
