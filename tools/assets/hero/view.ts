import * as T from "three/webgpu";
import { makeLoaders } from "../../../src/world/packed.ts";
import { Hero, HERO_ACTIONS, HERO_SPEEDS } from "../../../src/world/hero.ts";
import type { HeroFrame, HeroAction, HeroActionName, HeroActionState } from "../../../src/world/hero.ts";

const query = new URLSearchParams(location.search);
const angle = document.querySelector<HTMLSelectElement>("#angle")!;
const rate = document.querySelector<HTMLSelectElement>("#rate")!;
const light = document.querySelector<HTMLSelectElement>("#light")!;
const actionPicker = document.querySelector<HTMLSelectElement>("#action")!;
const allowedActions = Object.keys(HERO_ACTIONS) as HeroActionName[];
actionPicker.append(...allowedActions.map(name => new Option(name.replaceAll("_", " "), name)));
const actionTarget = new T.Vector3();
const actionState: HeroActionState = { name: "fight_idle", elapsed: 0, target: actionTarget, steering: 0 };
const status = document.querySelector<HTMLOutputElement>("#status")!;
const renderer = new T.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = T.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new T.Scene();
const sky = new T.HemisphereLight(0xd7e9ff, 0x807060, 1.8);
const sun = new T.DirectionalLight(0xffe0bd, 3.3);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = .018;
sun.shadow.camera.left = sun.shadow.camera.bottom = -5;
sun.shadow.camera.right = sun.shadow.camera.top = 5;
scene.add(sky, sun, sun.target);
const camera = new T.PerspectiveCamera(61, innerWidth / innerHeight, .04, 140);
const asphalt = new T.MeshStandardMaterial({ color: 0x414545, roughness: .94 });
const concrete = new T.MeshStandardMaterial({ color: 0x83837b, roughness: .83 });
const brick = new T.MeshStandardMaterial({ color: 0x674f42, roughness: .87 });
const paint = new T.MeshStandardMaterial({ color: 0xbbb9a2, roughness: .87 });
function box(w: number, h: number, d: number, x: number, y: number, z: number, m: T.Material) {
  const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.receiveShadow = true;
  scene.add(b);
}
box(33, .24, 120, 0, -.12, 35, asphalt);
box(6, .15, 120, 5, .075, 35, concrete);
box(3, 4.2, 120, 9.5, 2.25, 35, brick);
for (let z = -20; z < 92; z += 3) {
  box(.12, .008, 1.1, -2.3, .004, z, paint);
  box(6, .004, .023, 5, .151, z, asphalt);
}
const ground = (x: number) => x >= 2 && x <= 8 ? .15 : 0;
const actions: HeroAction[] = [null, "jump", "stepUp", "stepDown", "landHard", "stumble", "enterCar", "exitCar"];
const frame: HeroFrame = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, grounded: true, wantYaw: 0, look: new T.Vector3(), action: null };
const gaze = frame.look as T.Vector3;
const { gl } = await makeLoaders(renderer, T.DefaultLoadingManager);
const hero = await Hero.load({ gl, scene, base: query.get("base") ?? "/raw/",
  ground: (x, _z, y) => y >= 24 ? 24 : ground(x) });

const offset = new T.Vector3(), target = new T.Vector3();
let elapsed = 0, frozen = query.has("still"), reviewDistance = 0;
const cameraName = () => angle.value;
function path(t: number) {
  if (actionPicker.value) {
    const name = actionPicker.value as HeroActionName;
    actionState.name = name;
    actionState.elapsed = t;
    actionState.steering = .8 * Math.sin(t * 3);
    const height = name === "climb_high" ? 2.2 : name === "vault_low" ? 1.05 : .91;
    // Lift seated and swimming poses above the review floor so feet stay visible.
    frame.y = name.startsWith("swim_") ? .58 : name === "car_drive" ? .32 : 0;
    actionTarget.set(name.startsWith("car_") && name !== "car_drive" ? .29 : 0, height + frame.y, .51);
    frame.x = frame.z = frame.vx = frame.vz = frame.yaw = frame.wantYaw = 0;
    frame.grounded = !HERO_ACTIONS[name].offGround;
    frame.action = actionState;
    gaze.set(0, 1.65, 4);
    return;
  }
  frame.action = null;
  frame.grounded = true;
  frame.yaw = 0;
  frame.wantYaw = 0;
  frame.vx = frame.vz = 0;
  if (t < 2) frame.x = frame.z = 0;
  else if (t < 27) {
    const index = Math.min(4, Math.floor((t - 2) / 5));
    frame.x = 0;
    frame.z = 0;
    for (let i = 0; i < index; i++) frame.z += HERO_SPEEDS[i] * 5;
    frame.vz = HERO_SPEEDS[index];
    frame.z += frame.vz * (t - 2 - 5 * index);
  } else if (t < 31) {
    frame.x = 0;
    frame.z = 91.25;
    frame.wantYaw = t < 29 ? Math.PI / 2 : -Math.PI / 2;
  } else if (t < 35) {
    frame.x = 1 + (t - 31) * .75;
    frame.z = 91.25;
    frame.vx = .75;
    frame.action = t > 32.2 && t < 32.5 ? "stepUp" : null;
  } else if (t < 39) {
    frame.x = 4 - (t - 35) * .75;
    frame.z = 91.25;
    frame.vx = -.75;
    frame.action = t > 37.5 && t < 37.8 ? "stepDown" : null;
  } else if (t < 43) {
    frame.x = 1;
    frame.vz = -1.35;
    frame.z = 91 - (t - 39) * 1.35;
  } else {
    frame.x = 0;
    frame.z = 85.6;
    const a = Math.floor((t - 43) / 2);
    frame.action = actions[a % actions.length];
    if (frame.action === "jump") frame.grounded = (t - 43) % 2 > .7;
  }
  frame.y = ground(frame.x);
  if (!frame.grounded) frame.y += Math.sin(Math.min(1, ((t - 43) % 2) / .7) * Math.PI) * .42;
  gaze.set(frame.x + 1.1, 1.63 + frame.y, frame.z + 4);
}

function cameraPose() {
  const view = cameraName(), yaw = hero.root.rotation.y, angle = yaw + (view === "front" ? 0 : view === "side" ? Math.PI / 2 : Math.PI);
  const distance = reviewDistance || (view === "front" ? 1 : view === "side" ? 3.1 : 2.9);
  const selected = actionPicker.value;
  const aimHeight = selected.startsWith("swim_") ? .51 : selected === "car_drive" ? .94 :
    reviewDistance === .8 ? 1.70 : reviewDistance === 2 ? 1.37 : view === "front" ? 1.52 : 1.14;
  target.set(frame.x, frame.y + aimHeight, frame.z);
  offset.set(Math.sin(angle) * distance, view === "back" ? .49 : view === "front" ? .08 : .23, Math.cos(angle) * distance);
  if (reviewDistance === .8) offset.y = .02;
  camera.position.copy(target).add(offset);
  if (view === "back" && reviewDistance === 4) {
    // Match the player camera's shoulder, eye height and loaded pitch at 4 m.
    const horizontal = 4 * Math.cos(.08);
    camera.position.set(frame.x + Math.sin(angle) * horizontal + Math.cos(yaw) * .16,
      frame.y + 1.74 + 4 * Math.sin(.08), frame.z + Math.cos(angle) * horizontal - Math.sin(yaw) * .16);
    camera.rotation.set(-.08, angle, 0, "YXZ");
  } else camera.lookAt(target);
  const fov = view === "back" && reviewDistance === 4 ? 58 : 61;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  sun.target.position.copy(target);
  const mode = light.value;
  sun.position.copy(target).add(offset.set(-4, mode === "evening" ? 2.2 : 7, 5));
  sun.intensity = mode === "day" ? 3.3 : mode === "evening" ? 2.3 : .9;
  sun.color.set(mode === "day" ? 0xffe2c7 : mode === "evening" ? 0xff8d42 : 0xb9ccff);
  sky.intensity = mode === "day" ? 1.8 : mode === "evening" ? 1.1 : .4;
  scene.background = mode === "day" ? daySky : mode === "evening" ? duskSky : nightSky;
}
const daySky = new T.Color(0xaabaC6), duskSky = new T.Color(0x7a6771), nightSky = new T.Color(0x172132);
const sample = (t: number, dt: number) => { path(t); hero.update(dt, frame); };
const reset = () => { hero.hidden = true; hero.hidden = false; };
function draw() {
  cameraPose();
  renderer.render(scene, camera);
}

function seek(time: number, step = 1 / 120) {
  reset();
  elapsed = time;
  const from = Math.max(0, time - 2);
  for (let t = from; t < time; t += step) sample(t, Math.min(step, time - t));
  sample(time, Math.min(step, 1 / 120));
  draw();
}
function measure() {
  const rows = [];
  const dt = 1 / 120;
  let total = 0;
  for (const speed of HERO_SPEEDS) {
    reset();
    const slip: number[] = [];
    const origin = [new T.Vector3(), new T.Vector3()];
    const maximum = [0, 0], active = [false, false];
    const testFrame = { ...frame, x: 0, y: 0, z: 0, yaw: 0, wantYaw: 0, vx: 0, vz: speed, action: null, grounded: true, look: null };
    const start = performance.now();
    for (let n = 0; n < 960; n++) {
      testFrame.z = n * speed * dt;
      hero.update(dt, testFrame);
      if (n < 120) continue;
      for (let i = 0; i < 2; i++) {
        const foot = hero.feet[i];
        if (foot.active && !active[i]) {
          origin[i].copy(foot.last);
          maximum[i] = 0;
        }
        if (foot.active) maximum[i] = Math.max(maximum[i], Math.hypot(foot.last.x - origin[i].x, foot.last.z - origin[i].z));
        else if (active[i]) slip.push(maximum[i] * 1000);
        active[i] = foot.active;
      }
    }
    const us = (performance.now() - start) * 1000 / 960;
    total += us;
    slip.sort((a, b) => a - b);
    rows.push({ speed, steps: slip.length, medianMm: +slip[Math.floor(slip.length / 2)].toFixed(1), maxMm: +slip.at(-1)!.toFixed(1), us: +us.toFixed(1) });
  }
  seek(elapsed);
  return { rows, averageUs: +(total / rows.length).toFixed(1) };
}
// Headless Vulkan can render without a composited swapchain. Read back deterministic
// review frames so the capture also exercises the real WebGPU material paths.
let captureCanvas: HTMLCanvasElement | undefined;
async function capture() {
  const w = innerWidth, h = innerHeight;
  const target = new T.RenderTarget(w, h, { depthBuffer: true, type: T.UnsignedByteType });
  target.texture.colorSpace = T.SRGBColorSpace;
  try {
    cameraPose();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h);
    captureCanvas ??= Object.assign(document.createElement("canvas"), {
      style: "position:fixed; inset:0; pointer-events:none",
    });
    if (!captureCanvas.isConnected) document.body.appendChild(captureCanvas);
    captureCanvas.width = w;
    captureCanvas.height = h;
    const rgba = new Uint8ClampedArray(pixels.length);
    if (renderer.backend.constructor.name === "WebGPUBackend") rgba.set(pixels);
    else for (let row = 0; row < h; row++) rgba.set(pixels.subarray(row * w * 4, (row + 1) * w * 4), (h - 1 - row) * w * 4);
    captureCanvas.getContext("2d")!.putImageData(new ImageData(rgba, w, h), 0, 0);
  } finally {
    target.dispose();
    renderer.setRenderTarget(null);
  }
}

Object.assign(window, {
  heroReview: {
    ready: true,
    webgpu: renderer.backend.constructor.name === "WebGPUBackend",
    async set(options: { time?: number; distance?: number; step?: number; angle?: string; light?: string; rate?: number; mid?: boolean; freeze?: boolean; action?: HeroActionName | "" }) {
      if (options.action !== undefined) actionPicker.value = options.action;
      reviewDistance = options.distance ?? 0;
      if (options.angle) angle.value = options.angle;
      if (options.light) light.value = options.light;
      if (options.rate) rate.value = options.rate < 1 ? ".25" : "1";
      if (options.mid !== undefined) hero.setMid(options.mid);
      frozen = options.freeze ?? options.time !== undefined;
      seek(options.time ?? elapsed, options.step);
      if (frozen) await capture();
      else captureCanvas?.remove();
    },
    measure,
    verifyActions() {
      const seen = [];
      let maxUs = 0;
      for (const name of allowedActions) {
        actionPicker.value = name;
        const clip = HERO_ACTIONS[name];
        let finite = Number.isFinite(clip.contact) && clip.contact >= 0 && clip.contact <= clip.duration;
        reset();
        const start = performance.now();
        for (let i = 0; i <= 120; i++) {
          sample(i * clip.duration / 120, clip.duration / 120);
          for (const f of hero.feet) finite &&= Number.isFinite(f.last.lengthSq());
        }
        maxUs = Math.max(maxUs, (performance.now() - start) * 1000 / 121);
        seen.push({ name, finite, contact: clip.contact });
      }
      actionPicker.value = "";
      return { seen, maxUs: +maxUs.toFixed(1) };
    },
    verifyTransitions() {
      const hand = new T.Vector3();
      const dt = 1 / 15;
      const start = performance.now();
      const savedAction = actionPicker.value;
      actionPicker.value = "";
      reset();
      let finite = true, teleportError = 0;
      for (let i = 0; i < 90; i++) {
        path(18 + i * dt);
        if (i >= 27) frame.y += 24;
        if (i >= 27) frame.x += 18;
        if (i >= 45 && i < 60) {
          actionState.name = "car_get_in";
          actionState.elapsed = (i - 45) * dt;
          frame.action = actionState;
        }
        if (i >= 60) { hero.hidden = i < 75; hero.setMid(i < 80); }
        hero.update(dt, frame);
        if (!hero.hidden) {
          finite &&= Number.isFinite(hero.rightHand(hand).lengthSq()) &&
            Number.isFinite(hero.feet[0].last.lengthSq()) && Number.isFinite(hero.feet[1].last.lengthSq());
          teleportError = Math.max(teleportError, Math.abs(hero.root.position.y - frame.y));
        }
      }
      const us = (performance.now() - start) * 1000 / 90;
      actionPicker.value = savedAction;
      hero.hidden = false;
      hero.setMid(false);
      seek(elapsed);
      return { finite, teleportError, meanUs: +us.toFixed(1) };
    },
    diagnostics: () => ({ size: renderer.domElement.getBoundingClientRect().toJSON(),
      rig: hero.feet.map(f => ({ upper: f.upper, lower: f.lower, offset: f.offset, last: f.last.toArray() })),
      render: renderer.info.render, position: hero.root.position.toArray(),
      gpu: renderer.backend.device?.adapterInfo, meshes: scene.children.length }),
  },
});
status.value = "Playing the gait and action sequence";
actionPicker.addEventListener("change", () => { frozen = false; captureCanvas?.remove(); seek(0); });
document.querySelector("#restart")!.addEventListener("click", () => { frozen = false; captureCanvas?.remove(); seek(0); });
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
let then = performance.now();
await renderer.compileAsync(scene, camera);
seek(0);
renderer.setAnimationLoop(now => {
  const dt = Math.max(.001, Math.min(.05, (now - then) / 1000));
  then = now;
  if (frozen) return;
  {
    const duration = actionPicker.value ? HERO_ACTIONS[actionPicker.value as HeroActionName].duration + .45 : 59;
    elapsed = (elapsed + dt * Number(rate.value)) % duration;
    sample(elapsed, dt * Number(rate.value));
  }
  draw();
});
