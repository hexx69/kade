// @ts-nocheck
import * as THREE from "three/webgpu";
import { Fn, abs, cameraPosition, color, dot, float, floor, fract, hash, length, log2, max, mix, mrt, mx_noise_float, normalGeometry, normalView, output, pass, positionGeometry, positionWorld, screenCoordinate, screenSize, screenUV, select, smoothstep, texture, vec2, vec3, vec4, renderOutput } from "three/tsl";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import kadeURL from "./public/kade.glb?url";
import halvarURL from "./public/halvar.glb?url";
import { createCloak } from "../src/kade/render/cloak.ts";
import basisJS from "three/examples/jsm/libs/basis/basis_transcoder.js?url";
import basisWasm from "three/examples/jsm/libs/basis/basis_transcoder.wasm?url";

const query = new URLSearchParams(location.search);
const status = document.querySelector("#fps");
const silhouette = query.has("silhouette");
const halvar = location.pathname.endsWith("/halvar.html");
const compare = halvar && query.has("pair");
document.body.classList.toggle("plate", query.has("plate"));
const powerPreference = "high-performance";
async function coreDevice() {
  try {
    // Chromium on the capture host exposes the core adapter before its compatibility adapter.
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference });
    if (adapter) return await adapter.requestDevice({
      requiredFeatures: [...adapter.features].filter((name) =>
        ["texture-compression-bc", "texture-compression-etc2", "texture-compression-astc", "float32-filterable"].includes(name)),
    });
  } catch (error) {
    console.warn("Core WebGPU adapter unavailable", error);
  }
}
const device = query.has("webgl") ? undefined : await coreDevice();
device?.lost.then((info) => console.error("WebGPU device lost", info.reason, info.message));
device?.addEventListener("uncapturederror", ({ error }) => console.error(error.message));
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference, device,
  forceWebGL: query.has("webgl") });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !silhouette;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc5bdaa);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, .05, 80);
const sun = new THREE.DirectionalLight(0xfff5e8, Math.PI);
const hours = { day: [-3.6, 3.4, 5], evening: [-4, 1.5, 2], night: [2, 3, 2] };
let sunZ;
function setLight(hour) {
  sun.position.set(...(hours[hour] ?? hours.day));
  sunZ = sun.position.z;
}
setLight(query.get("light"));
sun.target.position.y = 1;
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: .1, far: 16 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = .007;
sun.shadow.bias = -.0002;
scene.add(sun, sun.target);

// The lab's ink material and print pass, with a small-face outline threshold.
const emptyShape = vec4(0);
const skyMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
const skyTone = color(0xbdb4a2);
skyMaterial.colorNode = skyTone;
skyMaterial.mrtNode = mrt({ albedo: vec4(skyTone, 1), shape: emptyShape });
const backdrop = new THREE.Mesh(new THREE.SphereGeometry(68, 24, 12), skyMaterial);
backdrop.renderOrder = -1;
scene.add(backdrop);
backdrop.visible = !silhouette;

const hatch = Fn(([p, n, dist]) => {
  const a = abs(n), q = select(a.y.greaterThan(.62), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy));
  const k = log2(max(dist, .55).mul(.0045)), i = floor(k);
  const wobble = mx_noise_float(q.mul(27)).mul(.19);
  const lines = (s) => smoothstep(.48, .78, abs(fract(q.x.add(q.y.mul(.87)).div(s).add(wobble)).sub(.5)).mul(2));
  const gaps = smoothstep(-.22, .32, mx_noise_float(q.div(i.exp2()).mul(.16)));
  return mix(lines(i.exp2()), lines(i.add(1).exp2()), smoothstep(.30, .85, fract(k))).mul(gaps);
});
function ink(base, tone, width = 1) {
  const m = new THREE.MeshLambertNodeMaterial();
  m.colorNode = vec3(1);
  m.mrtNode = mrt({
    albedo: vec4(base, tone),
    shape: vec4(normalView.mul(.5).add(.5), hatch(positionGeometry, normalGeometry, length(positionWorld.sub(cameraPosition))).mul(width)),
  });
  return m;
}
const floorLine = abs(fract(positionWorld.z.mul(.72)).sub(.5));
const paving = smoothstep(.006, .013, floorLine);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 120), ink(color(0xc5bdaa), paving.mul(.07).add(.88), .28));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
ground.visible = !silhouette;

const ktx = new KTX2Loader();
ktx.manager = new THREE.LoadingManager().setURLModifier((url) => {
  if (url.endsWith("basis_transcoder.js")) return basisJS;
  if (url.endsWith("basis_transcoder.wasm")) return basisWasm;
  return url;
});
ktx.detectSupport(renderer);
const loader = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
const glb = await loader.loadAsync(halvar ? halvarURL : kadeURL);
const second = compare ? await loader.loadAsync(kadeURL) : null;
ktx.dispose();
const model = glb.scene;
const bones = new Map();
const faces = [];
const lods = new Map();
const soles = new Map();
const materials = new Map();
function dress(o, primary) {
  if (primary && o.isBone) bones.set(o.name.replace(/^Bip01_/, ""), o);
  if (primary && o.userData.lod) lods.set(o.userData.lod, o);
  if (!o.isSkinnedMesh) return;
  const s = o.material;
  if (!materials.has(s)) {
    const c = s.map ? texture(s.map).rgb.mul(color(s.color)) : color(s.color);
    const l = dot(c, vec3(.3, .6, .1));
    const face = s.name === "Skin";
    const m = silhouette ? new THREE.MeshBasicNodeMaterial({ color: 0x151210 }) :
      ink(mix(vec3(l), c, .84), smoothstep(.015, .28, l).mul(.14).add(.86), face ? .22 : .73);
    m.side = s.side;
    if (halvar && !silhouette) m.emissiveNode = vec3(.10);
    if (s.alphaTest > 0 && s.map) {
      m.opacityNode = texture(s.map).a;
      m.alphaTest = s.alphaTest;
    }
    materials.set(s, m);
  }
  o.material = materials.get(s);
  o.castShadow = o.receiveShadow = true;
  o.frustumCulled = false;
  if (primary && (s.name === "Boots" || (halvar && s.name === "Wardrobe"))) {
    const p = o.geometry.getAttribute("position");
    let min = Infinity;
    for (let i = 0; i < p.count; i++) min = Math.min(min, p.getY(i));
    const contacts = [];
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < min + .049 && (contacts.length === 0 || i % 4 === 0)) contacts.push(i);
    }
    soles.set(o.parent.userData.lod, { mesh: o, contacts });
  }
  if (primary && o.morphTargetDictionary) faces.push(o);
}
model.traverse((o) => dress(o, true));
scene.add(model);
const cloak = createCloak(model);
let secondMixer;
if (second) {
  second.scene.traverse((o) => {
    dress(o, false);
    if (o.userData.lod) o.visible = o.userData.lod === "far";
  });
  second.scene.position.x = -.52;
  second.scene.rotation.y = .62;
  secondMixer = new THREE.AnimationMixer(second.scene);
  secondMixer.clipAction(second.animations.find((c) => c.name === "idle")).play();
  scene.add(second.scene);
}
if (halvar) {
  model.scale.setScalar(1.86 / 1.75);
  if (compare) model.rotation.y = .62;
  sun.shadow.normalBias = .0035;
}

const main = pass(scene, camera, { samples: 0 });
main.setMRT(mrt({ output, albedo: vec4(1), shape: emptyShape }));
const light = main.getTextureNode("output"), albedo = main.getTextureNode("albedo");
const shape = main.getTextureNode("shape"), depth = main.getTextureNode("depth");
const distance = (q) => float(4).div(float(80).sub(depth.sample(q).r.mul(79.95)));
const print = Fn(() => {
  const q = screenUV, px = vec2(1).div(screenSize), a = albedo.sample(q), s = shape.sample(q);
  const lit = light.sample(q).r, z = distance(q), solid = smoothstep(.16, .45, length(s.xyz));
  const ex = vec2(px.x, 0), ey = vec2(0, px.y);
  const bend = abs(distance(q.add(ex)).add(distance(q.sub(ex))).sub(z.mul(2)))
    .add(abs(distance(q.add(ey)).add(distance(q.sub(ey))).sub(z.mul(2)))).div(z);
  const normalEdge = length(shape.sample(q.add(ex)).xyz.sub(shape.sample(q.sub(ex)).xyz))
    .add(length(shape.sample(q.add(ey)).xyz.sub(shape.sample(q.sub(ey)).xyz)));
  const line = max(smoothstep(.024, .076, bend), smoothstep(.46, 1.2, normalEdge).mul(.58))
    .mul(smoothstep(70, 28, z));
  const day = smoothstep(.075, .16, lit), half = smoothstep(.65, .17, lit);
  const lightSide = a.rgb.mul(a.a).mul(half.mul(s.a).mul(.48).oneMinus());
  const dark = a.rgb.mul(.22).add(vec3(.0055, .0048, .0044)).add(a.rgb.mul(s.a).mul(.15));
  const inked = mix(mix(dark, lightSide, day), vec3(.010, .008, .007), line.mul(.86));
  const c = mix(a.rgb, inked, solid);
  const grain = hash(floor(screenCoordinate.x).add(floor(screenCoordinate.y).mul(4099))).sub(.5);
  return vec4(max(c.mul(grain.mul(.045).add(1)), 0), 1);
})();
const pipe = new THREE.RenderPipeline(renderer);
pipe.outputColorTransform = false;
pipe.outputNode = fxaa(renderOutput(print, THREE.NoToneMapping, THREE.SRGBColorSpace));

let view = query.get("view") ?? "front";
const views = {
  face: [[.16, 1.62, 1.10], [0, 1.565, .07], 22],
  facefront: [[0, 1.62, 1.18], [0, 1.563, .07], 22],
  faceside: [[1.10, 1.61, .05], [0, 1.57, .05], 22],
  faceangle: [[.64, 1.62, .94], [0, 1.57, .07], 22],
  jacket: [[.08, 1.28, 1.58], [0, 1.25, .08], 28],
  boots: [[.58, .38, 1.10], [0, .23, .08], 28],
  front: [[0, 1.29, 3], [0, .88, 0], 38],
  threequarter: [[1.63, 1.26, 2.50], [0, .88, 0], 38],
  side: [[3, 1.22, 0], [0, .88, 0], 38],
  back: [[-.08, 1.26, -3], [0, .88, 0], 38],
  far: [[3.8, 1.62, 14.5], [0, 1.05, 0], 40],
  distant: [[0, 1.62, 60], [0, .95, 0], 40],
  stairs: [[2.5, 1.48, 2], [0, .91, 0], 40],
  cloak: [[.2, 1.32, -1.51], [0, 1.11, -.07], 32],
  walk: [[2.3, 1.23, 2], [0, .87, 0], 39],
  run: [[2.6, 1.22, 1.65], [0, .87, 0], 40],
  crouch: [[2.1, 1.15, 2.15], [0, .69, 0], 35],
  armsup: [[1.1, 1.36, 3.25], [0, 1.02, 0], 42],
  sit: [[2.55, 1.16, 1.52], [0, .75, 0], 36],
};
const origin = new THREE.Vector3(), target = new THREE.Vector3();
let level, clip, action;
let repaint = true;
let lastRenderTime, lastDrawCalls = 0;
addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  repaint = true;
});

const mixer = new THREE.AnimationMixer(model);
const speeds = { walk: 1.101, run: 5.025 };
const desired = new THREE.Vector3(), current = new THREE.Vector3();
const worldA = new THREE.Vector3(), worldB = new THREE.Vector3();
const swing = new THREE.Quaternion(), orientation = new THREE.Quaternion(), parent = new THREE.Quaternion();
function pointBone(name, child, x, y, z) {
  const b = bones.get(name), c = bones.get(child);
  b.getWorldPosition(worldA);
  c.getWorldPosition(worldB);
  current.subVectors(worldB, worldA).normalize();
  desired.set(x, y, z).normalize();
  b.getWorldQuaternion(orientation);
  b.parent.getWorldQuaternion(parent);
  swing.setFromUnitVectors(current, desired);
  b.quaternion.copy(parent.invert().multiply(swing).multiply(orientation));
  b.updateWorldMatrix(false, true);
}
function poseFixture() {
  if (view === "armsup") {
    for (const [s, x] of [["L", 1], ["R", -1]]) {
      pointBone(s + "_UpperArm", s + "_Forearm", x * .45, .88, .17);
      pointBone(s + "_Forearm", s + "_Hand", x * .17, .95, .28);
    }
  }
  if (view === "sit" || view === "crouch") {
    const sit = view === "sit";
    for (const [s, x] of [["L", 1], ["R", -1]]) {
      pointBone(s + "_Thigh", s + "_Calf", x * .18, sit ? -.18 : -.65, sit ? 1 : .76);
      pointBone(s + "_Calf", s + "_Foot", x * .06, -1, sit ? -.12 : -.85);
      pointBone(s + "_Foot", s + "_Toe0", x * .08, -.38, 1);
      pointBone(s + "_UpperArm", s + "_Forearm", x * .18, -.95, .28);
      pointBone(s + "_Forearm", s + "_Hand", x * -.07, -.1, 1);
    }
    model.position.y = sit ? -.40 : -.28;
  }
}
const seat = new THREE.Mesh(new THREE.BoxGeometry(.45, .43, .44), ink(color(0xa39886), float(.9)));
seat.position.set(0, .215, -.13);
seat.castShadow = seat.receiveShadow = true;
scene.add(seat);

function show(next, requestedLod) {
  view = next;
  repaint = true;
  const [position, aim, fov] = views[view] ?? views.front;
  origin.fromArray(position);
  target.fromArray(aim);
  if (halvar && view.startsWith("face")) { origin.y += .10; target.y += .10; }
  camera.fov = fov;
  camera.updateProjectionMatrix();
  seat.visible = !silhouette && view === "sit";
  level = requestedLod ?? (["far", "distant"].includes(view) ? "far" : (view.startsWith("face") || view === "jacket" || view === "boots" || view === "cloak") ? "near" : "middle");
  for (const [tag, group] of lods) group.visible = tag === level;
  action?.stop();
  clip = glb.animations.find((c) => c.name === (view === "stairs" ? "walk" : view)) ?? glb.animations.find((c) => c.name === "idle");
  action = mixer.clipAction(clip).reset().play();
}
show(view, query.get("lod") ?? undefined);

const sole = new THREE.Vector3();
function settleFeet() {
  const entry = soles.get(level);
  if (!entry) return;
  const { mesh, contacts } = entry;
  const positions = mesh.geometry.getAttribute("position");
  let groundY = Infinity;
  for (const i of contacts) {
    sole.fromBufferAttribute(positions, i);
    mesh.applyBoneTransform(i, sole);
    sole.applyMatrix4(mesh.matrixWorld);
    groundY = Math.min(groundY, sole.y);
  }
  if (Number.isFinite(groundY)) {
    const floorGap = view === "run" ? Math.min(groundY, 0) : THREE.MathUtils.clamp(groundY, -.085, .085);
    model.position.y -= floorGap;
  }
}
function shapeWeight(name, weight) {
  for (const mesh of faces) {
    const index = mesh.morphTargetDictionary[name];
    if (index !== undefined) mesh.morphTargetInfluences[index] = weight;
  }
}
let frozen = query.has("t") ? Number(query.get("t")) : null;
const first = performance.now();
let shown = 0;
const frame = (seconds) => {
  const shift = (speeds[view] ?? 0) * seconds;
  model.position.set(compare ? .47 : 0, 0, shift);
  secondMixer?.setTime(seconds);
  sun.position.z = sunZ + shift;
  sun.target.position.z = shift;
  camera.position.copy(origin);
  camera.position.z += shift;
  backdrop.position.copy(camera.position);
  camera.lookAt(target.x, target.y, target.z + shift);
  ground.position.z = Math.round(shift / 20) * 20;
  mixer.setTime(seconds % clip.duration);
  model.updateMatrixWorld(true);
  poseFixture();
  model.updateMatrixWorld(true);
  cloak?.update(speeds[view] ?? (view === "stairs" ? 1.1 : 0), false, 1 / 60);
  settleFeet();
  const t = seconds % 4.31;
  const blink = Math.max(0, 1 - Math.abs(t - 2.53) / .096);
  shapeWeight("SquintLeft", .10);
  shapeWeight("SquintRight", .20);
  shapeWeight("BlinkLeft", blink);
  shapeWeight("BlinkRight", blink * .97);
  shapeWeight("JawOpen", query.has("speech") ? Math.max(0, Math.sin(seconds * 13)) * .72 : 0);
  shapeWeight("Viseme_O", query.has("speech") ? Math.max(0, Math.sin(seconds * 6)) * .47 : 0);
  if (silhouette) renderer.render(scene, camera);
  else pipe.render();
};
globalThis.kadeReview = {
  freeze(seconds) { frozen = seconds; },
  light(hour) { setLight(hour); repaint = true; },
  show(next, time = .37, lod) { show(next, lod); frozen = time; },
  async record(seconds) {
    const stream = renderer.domElement.captureStream(30);
    const recorder = new MediaRecorder(stream, { videoBitsPerSecond: 4_000_000, mimeType: "video/webm;codecs=vp8" });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const done = new Promise((resolve) => recorder.onstop = resolve);
    const start = performance.now();
    recorder.start();
    await new Promise((resolve) => {
      function advance(now) {
        frozen = (now - start) / 1000;
        if (frozen >= seconds) resolve(undefined);
        else requestAnimationFrame(advance);
      }
      requestAnimationFrame(advance);
    });
    recorder.stop();
    await done;
    stream.getTracks().forEach((track) => track.stop());
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }));
    });
  },
  get ready() { return lastDrawCalls > 0; },
  backend: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL2 fallback",
};
renderer.setAnimationLoop((now) => {
  const seconds = frozen ?? (now - first) / 1000;
  if (repaint || seconds !== lastRenderTime) {
    frame(seconds);
    lastDrawCalls = renderer.info.render.drawCalls;
    repaint = false;
    lastRenderTime = seconds;
  }
  if (now - shown > 500) {
    shown = now;
    status.textContent = `${view} · ${level} · ${globalThis.kadeReview.backend} · ${lastDrawCalls} scene draws`;
  }
});
