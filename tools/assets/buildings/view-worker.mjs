import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attribute, materialColor, normalView, positionView, uniform, vec3 } from 'three/tsl';

THREE.Cache.enabled = true;

const root = '/yard/buildings/';
const loader = new GLTFLoader();
const models = new Map();
const materials = new Map();
const textures = new Map();
const roomLight = uniform(0);

const scene = new THREE.Scene();
const sky = new THREE.HemisphereLight(0xdce9ff, 0x8b7763, 1.65);
const sun = new THREE.DirectionalLight(0xffd6a3, 3.1);
const camera = new THREE.PerspectiveCamera(48, 1, .08, 450);
let renderer;
let buildings;
let queue = Promise.resolve();


async function model(item) {
  if (models.has(item.name)) return models.get(item.name);
  const { scene: mesh } = await loader.loadAsync(root + item.name + '.glb');
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    const source = o.material;
    for (const key of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) {
      const map = source[key];
      if (!map) continue;
      // GLTFLoader owns texture orientation. Share each decoded GPU texture by the URI name.
      const id = map.name || source.name + ':' + key;
      if (!textures.has(id)) textures.set(id, map);
      source[key] = textures.get(id);
      source[key].anisotropy = 8;
    }
    if (!materials.has(source.name)) {
      const body = new THREE.MeshStandardNodeMaterial();
      for (const key of ['color','map','normalMap','normalScale','roughness','roughnessMap','metalness','metalnessMap','transparent','opacity','side']) {
        body[key] = source[key];
      }
      body.name = source.name;
      body.vertexColors = false;
      const rgba = attribute('color', 'vec4');
      const tint = rgba.rgb.mul(rgba.a);
      body.colorNode = materialColor.mul(tint);
      if (source.name === 'nyc_room') {
        body.emissiveNode = rgba.rgb.mul(roomLight).mul(attribute("uv1","vec2").x.smoothstep(.26,.62));
      }
      if (source.name === 'nyc_glass') {
        body.depthWrite = false;
        body.opacityNode = normalView.dot(positionView.negate().normalize()).abs().oneMinus().pow(3).mul(.48).add(.13);
        body.colorNode = tint.mul(vec3(.65,.78,.80));
      }
      materials.set(source.name, body);
    }
    o.material = materials.get(source.name);
    o.castShadow = !source.transparent;
    o.receiveShadow = !source.transparent;
  });
  models.set(item.name, mesh);
  return mesh;
}

function stage(lod, x, z = 0) {
  const model = lod.clone(true);
  model.position.set(x, 0, z);
  contents.add(model);
}

const contents = new THREE.Group();
const path = new THREE.Mesh(new THREE.PlaneGeometry(290, 45), new THREE.MeshStandardMaterial({color: 0x797773, roughness: .94}));
const road = new THREE.Mesh(new THREE.PlaneGeometry(380, 240), new THREE.MeshStandardMaterial({color: 0x565453, roughness: .91}));
for (const floor of [path,road]) {
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true;
}
path.position.set(0,-.012,-17.7);
road.position.set(0,-.115,15);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.normalBias = .035;
sun.shadow.bias = -.00015;
scene.add(contents, sky, sun, sun.target, path, road);

async function render(job) {
  const { width,height,mode,name,light } = job;
  const item = buildings.find((b) => b.name === name) ?? buildings[0];
  const night = light === 'night';
  const m = await model(item);
  contents.clear();
  let label = item.name;
  let limit = 20;
  let cx = 0;
  scene.background = new THREE.Color(night ? 0x243447 : 0xb9c2ca);
  sky.intensity = night ? .65 : 1.55;
  sun.color.set(night ? 0xadc5f9 : 0xffddab);
  sun.intensity = night ? .45 : 3.0;
  roomLight.value = night ? .74 : 0;
  if (mode === 'row') {
    const span = buildings.reduce((sum,b) => sum+b.width+1.25,0);
    let x = -span/2;
    for (const b of buildings) {
      const building = await model(b);
      stage(building.getObjectByName('near'),x+b.width/2);
      x += b.width+1.25;
    }
    camera.position.set(0,1.65,Math.max(27,(span/2+3)/(Math.tan(camera.fov*Math.PI/360)*width/height)));
    camera.lookAt(0,Math.min(10,span*.18),-1.5);
    label = buildings.length + ' buildings · across the street';
    limit = Math.max(20,span*.62);
  } else if (mode === 'lod') {
    for (const [i,lod] of ['near','mid','far'].entries()) stage(m.getObjectByName(lod),(i-1)*(item.width+1.4));
    camera.position.set(0,2.1,Math.max(25,(item.width*1.5+2.0)/(Math.tan(camera.fov*Math.PI/360)*width/height)));
    camera.lookAt(0,item.height*.42,0);
    label += ' · near / mid / far';
    limit = item.width*2.2;
  } else {
    stage(m.getObjectByName('near'),0);
    if (mode === 'pavement') {
      camera.position.set(-item.width*.57,1.65,4);
      camera.lookAt(item.width*.11,4.32,-.22);
    } else if (mode === 'corner') {
      camera.position.set(item.width/2+4,1.65,1.48);
      camera.lookAt(item.width/2,4.10,-item.depth*.42);
      label += ' · return';
    } else if (mode === 'roof') {
      camera.position.set(item.width*.95,item.height+9,-item.depth-7);
      camera.lookAt(0,item.height*.72,-item.depth*.46);
      limit = item.depth+10;
    } else {
      const sign = item.signs[0];
      cx = sign?.position[0] ?? item.doors[0]?.position[0] ?? 0;
      if (sign) {
        const focus = cx-Math.min(1.28,sign.size[0]*.15);
        camera.position.set(focus-.64,1.65,2);
        camera.lookAt(focus,1.56,-1);
      } else {
        camera.position.set(cx-2.7,1.65,4);
        camera.lookAt(cx,1.48,.85);
        label += ' · residential entry';
      }
    }
  }
  const angle = 25*Math.PI/180;
  sun.position.set(cx-32,36*Math.tan(angle),16);
  sun.target.position.set(cx,0,-1);
  const shadow = sun.shadow.camera;
  shadow.left = shadow.bottom = -limit;
  shadow.right = shadow.top = limit;
  shadow.far = 100+limit;
  shadow.updateProjectionMatrix();
  renderer.setSize(width,height,false);
  camera.aspect = width/height;
  camera.updateProjectionMatrix();
  await renderer.compileAsync(scene,camera);
  renderer.render(scene,camera);
  postMessage({ id:job.id, label, mode, name: item.name, webgpu: renderer.backend.isWebGPUBackend === true,
    triangles: renderer.info.render.triangles });
}

self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    if (!data.canvas) {
      await render(data);
      return;
    }
    renderer = new THREE.WebGPURenderer({ canvas:data.canvas, antialias:true });
    await renderer.init();
    if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU did not start');
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = .94;
    renderer.shadowMap.enabled = true;
    const response = await fetch(root+'index.json');
    if (!response.ok) throw new Error('Building index unavailable: '+response.status);
    buildings = await response.json();
    postMessage({ buildings });
  }).catch((error) => {
    postMessage({ id:data.id, error: String(error.stack ?? error) });
  });
};
