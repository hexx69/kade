// @ts-nocheck
// Standalone hound review stage. The material and print pass come from ink.ts.
import * as THREE from "three/webgpu";
import { Fn, abs, cameraPosition, color, dot, float, floor, fract, hash, length, log2, max, mix, mrt, mx_noise_float, normalGeometry, normalView, normalWorld, output, pass, positionGeometry, positionWorld, screenCoordinate, screenSize, screenUV, select, smoothstep, texture, vec2, vec3, vec4, renderOutput } from "three/tsl";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import basisJS from "../node_modules/three/examples/jsm/libs/basis/basis_transcoder.js?url";
import basisWasm from "../node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm?url";

const query = new URLSearchParams(location.search);
const view = query.get("view") ?? "side";
const silhouette = query.has("silhouette");
const distance = view === "far" ? 15 : view === "head" ? .68 : 3;
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance", forceWebGL: query.has("webgl") });
renderer.setPixelRatio(Number(query.get("res") ?? Math.min(devicePixelRatio, 1.5)));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd8c5a6);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, .1, 100);
const target = new THREE.Vector3(.035, .42, 0);
const angle = view === "front" ? Math.PI / 2 : view === "back" ? -Math.PI / 2 :
  view === "far" || view === "sit" ? .32 : 0;
camera.position.set(Math.sin(angle) * distance, query.has("level") ? .42 : .72, Math.cos(angle) * distance);
if (view === "head") {
  target.set(.421, .78, 0);
  camera.position.set(.421 + distance * .56, .90, distance * .83);
}
camera.lookAt(target);
const sun = new THREE.DirectionalLight(0xffffff, Math.PI);
sun.position.set(.53, 1.57, 2.27);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: .1, far: 5 });
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = .0015;
sun.shadow.bias = -.0003;
scene.add(sun, sun.target);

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

const deck = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2),
  ink({ base: color(0xd8c5a6), tone: mx_noise_float(positionWorld.xz.mul(1.3)).mul(.12).add(.94) }));
deck.receiveShadow = true;
deck.visible = !silhouette;
scene.add(deck);
const backdrop = new THREE.Mesh(new THREE.SphereGeometry(72, 32, 16),
  unlit(color(0xe4d5ba), { side: THREE.BackSide, depthWrite: false }));
scene.add(backdrop);

const manager = new THREE.LoadingManager().setURLModifier(url => {
  if (url.endsWith("/basis_transcoder.js")) return basisJS;
  if (url.endsWith("/basis_transcoder.wasm")) return basisWasm;
  return url;
});
const ktx = new KTX2Loader(manager).setTranscoderPath("./").detectSupport(renderer);
const glb = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx).loadAsync("./hound.glb");
ktx.dispose();
const dog = glb.scene;
const lod = query.get("lod") ?? (view === "far" ? "2" : "0");
dog.traverse((object) => {
  if (/^Hound_LOD[012]$/.test(object.name)) object.visible = object.name === "Hound_LOD" + lod;
  if (!object.isMesh) return;
  object.castShadow = true;
  object.receiveShadow = true;
  object.frustumCulled = false;
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  const printMaterials = materials.map((source) => {
    if (silhouette) return unlit(vec3(.008));
    const base = source.map ? texture(source.map).rgb : color(source.color);
    const tone = source.map ? smoothstep(.025, .53, dot(base, vec3(.3, .6, .1))).mul(.68).add(.32) : float(1);
    return ink({ base, tone, space: positionGeometry, facing: normalGeometry, width: .045,
      side: THREE.DoubleSide });
  });
  object.material = Array.isArray(object.material) ? printMaterials : printMaterials[0];
});
scene.add(dog);

const main = pass(scene, camera, { samples: renderer.backend.isWebGPUBackend ? 4 : 0 }); main.setMRT(mrt({ output, albedo: vec4(1), shape: UNLIT }));
const light = main.getTextureNode("output"), albedo = main.getTextureNode("albedo"), shape = main.getTextureNode("shape"), depth = main.getTextureNode("depth");
const far = (q) => { const z = depth.sample(q).r; return float(.1 * 100).div(float(100).sub(z.mul(100 - .1))); };
const print = Fn(() => {
  const q = screenUV, px = vec2(1).div(screenSize), A = albedo.sample(q), S = shape.sample(q), lit = light.sample(q).r, solid = smoothstep(.2, .5, length(S.xyz)), z = far(q);
  const e = px.mul(1.1), z1 = far(q.add(vec2(e.x, 0))), z2 = far(q.sub(vec2(e.x, 0))), z3 = far(q.add(vec2(0, e.y))), z4 = far(q.sub(vec2(0, e.y)));
  const bend = abs(z1.add(z2).sub(z.mul(2))).add(abs(z3.add(z4).sub(z.mul(2)))).div(z), n1 = shape.sample(q.add(e)).xyz, n2 = shape.sample(q.sub(e)).xyz, n3 = shape.sample(q.add(e.mul(vec2(1, -1)))).xyz, n4 = shape.sample(q.add(e.mul(vec2(-1, 1)))).xyz;
  const line = max(smoothstep(.012, .045, bend), smoothstep(.45, 1.0, length(n1.sub(n2)).add(length(n3.sub(n4)))).mul(.72)).mul(mix(1, .45, smoothstep(3, 15, z)));
  const day = smoothstep(.10, .17, lit), half = smoothstep(.58, .22, lit), t = A.a, h = S.a;
  const lightSide = A.rgb.mul(mix(.10, 1.04, t)).mul(half.mul(h).mul(.70).oneMinus()), ground = A.rgb.mul(.034).add(vec3(.0035, .0036, .0085)), scratch = A.rgb.mul(.15).mul(h).mul(smoothstep(.35, .9, t)), dark = max(ground.mul(t.mul(.9).add(.35)), scratch);
  const inked = mix(mix(dark, lightSide, day), vec3(.006, .005, .012), line.mul(.94)), flatCol = A.rgb, c = mix(flatCol, inked, solid);
  const p = screenCoordinate, g1 = hash(floor(p.x).add(floor(p.y).mul(4099))).sub(.5), g2 = mx_noise_float(vec3(p.div(1.7), 1)), g3 = mx_noise_float(vec3(p.div(5), 4)), grain = g1.mul(.09).add(g2.mul(.13)).add(g3.mul(.05)).mul(mix(1.25, .62, solid));
  return vec4(max(c.mul(grain.add(1)).add(grain.mul(.006)), 0), 1);
})();
const pipe = new THREE.RenderPipeline(renderer); pipe.outputColorTransform = false; pipe.outputNode = fxaa(renderOutput(print, THREE.NoToneMapping, THREE.SRGBColorSpace));

const names = { walk: "Walk", trot: "Trot", gallop: "Gallop", sit: "Sit", sniff: "Sniff", up: "Look up" };
const clip = THREE.AnimationClip.findByName(glb.animations, names[view] ?? "Stand");
const mixer = new THREE.AnimationMixer(dog);
mixer.clipAction(clip).play();
const phase = query.has("phase") ? Number(query.get("phase")) : null;
const label = document.querySelector("#fps");
label.textContent = clip.name + (view === "far" ? " · 15 m" : view === "head" ? " · Head" : " · 3 m");
const start = performance.now();
const speed = { walk: 1.2, trot: 3, gallop: 11 }[view] ?? 0;
const cameraX = camera.position.x;
const sunX = sun.position.x;
let redraw = true;
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  redraw = true;
});
globalThis.hound = {
  backend: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL2 fallback",
  pose: phase => {
    mixer.setTime(clip.duration * phase);
    redraw = true;
  },
  duration: clip.duration,
  lod,
  frames: 0,
  adapter: renderer.backend.device?.adapterInfo?.description,
};
renderer.setAnimationLoop((now) => {
  if (phase === null) {
    const seconds = (now - start) / 1000;
    mixer.setTime(seconds);
    const travel = seconds * speed;
    dog.position.x = travel;
    deck.position.x = travel;
    backdrop.position.x = travel;
    camera.position.x = cameraX + travel;
    sun.position.x = sunX + travel;
    sun.target.position.x = travel;
  }
  if (phase !== null && !redraw && globalThis.hound.frames >= 3) return;
  pipe.render();
  redraw = false;
  globalThis.hound.frames++;
});
if (phase !== null) globalThis.hound.pose(phase);
