import {
  ACESFilmicToneMapping, AnimationMixer, Color, DirectionalLight, Group, HemisphereLight, LoopOnce,
  Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, WebGPURenderer,
} from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const scene = new Scene();
scene.background = new Color('#303942');
const camera = new OrthographicCamera();
const closeCamera = new PerspectiveCamera(48, 1, .05, 30);
const sheet = new Group();
scene.add(sheet);
sheet.visible = false;
const samples = [];
let distance = 0;
const cast = [];
const clipLibrary = new Map();
let metadata;
const angles = { front: 0, side: Math.PI / 2, back: Math.PI };
let renderer;
let width = 1, height = 1;
let previous = 0;
let active;
let fixedTime = null;
let focus = '';

function resize() {
  const aspect = width / height;
  const columns = 6;
  const rows = Math.ceil(cast.length / columns);
  const halfY = sheet.visible ? Math.max(2.58, 5.5 / aspect) : focus ? 1.18 : Math.max(rows * 1.13, 6.1 / aspect);
  camera.left = -halfY * aspect;
  camera.right = halfY * aspect;
  camera.top = halfY;
  camera.bottom = -halfY;
  camera.near = .1;
  camera.far = 30;
  camera.position.set(0, 1.55, 10);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  closeCamera.aspect = aspect;
  closeCamera.position.set(0, distance === 1 ? .67 : .68, distance);
  closeCamera.lookAt(0, distance === 1 ? .59 : .27, 0);
  closeCamera.updateProjectionMatrix();
  renderer?.setSize(width, height, false);
}

function frame(now) {
  const delta = Math.min(.05, (now - previous) / 1000);
  previous = now;
  if (fixedTime === null && !sheet.visible) {
    for (const actor of cast) actor.mixer.update(delta);
  }
  renderer.render(scene, distance ? closeCamera : camera);
}

async function start(canvas, base) {
  renderer = new WebGPURenderer({ canvas, antialias: true });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU is required for this review');
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  resize();

  scene.add(new HemisphereLight('#e2efff', '#b8a48a', 1.55));
  const sun = new DirectionalLight('#fff0d7', 2.5);
  sun.position.set(3, 5, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -8;
  sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 5;
  sun.shadow.camera.bottom = -5;
  sun.shadow.normalBias = .018;
  scene.add(sun);

  const loader = new GLTFLoader();
  const [catalog, info, motions] = await Promise.all([
    fetch(base + 'people.json').then(response => response.json()),
    fetch(base + 'motions.json').then(response => response.json()),
    loader.loadAsync(base + 'motions.glb'),
  ]);
  metadata = info;
  for (const animation of motions.animations) clipLibrary.set(animation.name, animation);
  const ground = new PlaneGeometry(1.88, 1.65);
  const stone = new MeshStandardMaterial({ color: '#5d605d', roughness: 1 });
  await Promise.all(Object.keys(catalog).map(async (name, index) => {
    const gltf = await loader.loadAsync(base + name + '.glb');
    const stage = new Group();
    const rows = Math.ceil(Object.keys(catalog).length / 6);
    stage.position.set((index % 6 - 2.5) * 2.02, (rows / 2 - 1 - Math.floor(index / 6)) * 2.12, 0);
    stage.add(gltf.scene);
    const floor = new Mesh(ground, stone);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    stage.add(floor);
    scene.add(stage);
    const near = gltf.scene.getObjectByName('near');
    const far = gltf.scene.getObjectByName('far');
    for (const node of [near, far]) node.traverse(child => {
      if (child.isMesh) {
        child.castShadow = true;
        child.frustumCulled = false;
      }
    });
    far.visible = false;
    cast.push({ name, stage, x: stage.position.x, y: stage.position.y, model: gltf.scene, near, far, mixer: new AnimationMixer(gltf.scene) });
  }));
  const reviewCast = ['woman_3', 'man_3'].map(prefix => cast.find(actor => actor.name === prefix));
  if (reviewCast.every(Boolean)) {
    for (const [row, actor] of reviewCast.entries()) {
      for (let column = 0; column < 6; column++) {
        const stage = actor.stage.clone(false);
        const model = clone(actor.model);
        const floor = actor.stage.children[1].clone();
        stage.position.set((column - 2.5) * 1.8, row ? -2.2 : .29, 0);
        model.rotation.y = column < 3 ? 0 : angles.side;
        stage.add(model, floor);
        sheet.add(stage);
        samples.push({ mixer: new AnimationMixer(model), phase: column % 3 });
      }
    }
  }
  await renderer.compileAsync(scene, camera);
  renderer.setAnimationLoop(frame);
  postMessage({ clips: [...clipLibrary.keys()], backend: 'WebGPU', people: Object.keys(catalog) });
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'resize' || data.type === 'start') {
      width = data.width;
      height = data.height;
      resize();
      if (data.type === 'start') await start(data.canvas, data.base);
      return;
    }
    if (!clipLibrary.has(data.clip)) return;
    fixedTime = data.time;
    focus = data.person;
    sheet.visible = Boolean(data.sheet && samples.length);
    distance = data.distance || 0;
    resize();
    if (sheet.visible) {
      const clip = clipLibrary.get(data.clip);
      const times = data.sampleTimes ?? [0, clip.duration / 2, clip.duration - (metadata[data.clip].loops ? 1 / 30 : 0)];
      for (const sample of samples) {
        sample.mixer.stopAllAction();
        const action = sample.mixer.clipAction(clip);
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
        sample.mixer.setTime(times[sample.phase]);
      }
    }
    for (const actor of cast) {
      actor.stage.visible = !sheet.visible && (!focus || actor.name === focus);
      actor.stage.position.set(focus ? 0 : actor.x, focus ? -.9 : actor.y, 0);
      actor.model.rotation.y = angles[data.angle];
      actor.near.visible = data.lod === 'near';
      actor.far.visible = data.lod === 'far';
      const name = data.clip;
      if (name !== active) {
        actor.mixer.stopAllAction();
        const action = actor.mixer.clipAction(clipLibrary.get(name));
        if (!metadata[name].loops) {
          action.setLoop(LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        action.play();
      }
      if (fixedTime !== null) actor.mixer.setTime(fixedTime);
    }
    active = data.clip;
  } catch (error) {
    postMessage({ error: error.stack || String(error) });
  }
};
