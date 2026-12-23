import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Melt } from "../../../src/world/melt.ts";
import { makeLoaders } from "../../../src/world/packed.ts";

const samples = [
  ["Face", "melt/people/woman_1.glb", "face"],
  ["Car door", "melt/garage/sedan71.glb", "car"],
  ["Brick at 1 m", "tex/brick_wall_001", "brick"],
  ["Asphalt from 1.6 m", "tex/asphalt_02", "road"],
] as const;
type Kind = (typeof samples)[number][2];
const status = document.querySelector("#status")!;
const main = document.querySelector("main")!;
const query = new URLSearchParams(location.search);
for (const [index, [name]] of samples.entries()) {
  const link = document.createElement("a");
  link.href = "?case=" + (index + 1);
  link.textContent = name;
  document.querySelector("nav")!.append(link);
}

async function compare() {
  const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(600, 340);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  await renderer.init();
  const gpu = renderer.backend as typeof renderer.backend & { isWebGPUBackend?: boolean; device: GPUDevice };
  if (!gpu.isWebGPUBackend) throw new Error("This comparison requires the WebGPU backend");
  const adapter = gpu.device.adapterInfo ?? (await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }))?.info;
  const deviceName = [adapter?.vendor, adapter?.architecture, adapter?.device, adapter?.description].join(" ");
  if (query.has("software") && !/swiftshader|software/i.test(deviceName)) {
    throw new Error("The comparison requires the SwiftShader software adapter");
  }
  const manager = new THREE.LoadingManager();
  const packed = await makeLoaders(renderer, manager);
  const originals = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  // Only this comparison fixture needs the unpacked WebP baseline.
  const base = "/baseline/city/melt/";
  const index = await (await fetch(base + "index.json")).json();
  const layers = new Map<string, Promise<THREE.DataArrayTexture>>();
  async function unpack(key: string) {
    const normals = key.endsWith("-n");
    const group = index[normals ? key.slice(0, -2) : key];
    const bytes = new Uint8Array(group.size ** 2 * 4 * group.layers);
    let offset = 0;
    for (const file of normals ? group.normals : group.files) {
      const response = await fetch(base + file);
      if (!response.ok) throw new Error("Missing baseline " + file);
      const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      bytes.set(pixels, offset);
      offset += pixels.length;
      bitmap.close();
    }
    const texture = new THREE.DataArrayTexture(bytes, group.size, group.size, group.layers);
    texture.colorSpace = normals ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  }
  const originalMelt = new Melt((key: string) => {
    if (!layers.has(key)) layers.set(key, unpack(key));
    return layers.get(key)!;
  });
  const packedMelt = new Melt(packed.loadStack);
  const persistent = new Set<THREE.Texture>();
  const images = new THREE.TextureLoader(manager);
  const timings: { file: string; variant: string; loadMs: number; readyMs: number; basisMs: number[]; formats: number[] }[] = [];
  let basisMs: number[] = [];
  let formats = new Set<number>();
  const parse = packed.ktx2.parse.bind(packed.ktx2);
  packed.ktx2.parse = (data, loaded, failed) => {
    const start = performance.now();
    return parse(data, (texture) => {
      basisMs.push(Math.round(performance.now() - start));
      formats.add(texture.format);
      loaded?.(texture);
    }, failed);
  };

  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room);
  room.dispose();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5f6569);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.8;
  scene.add(new THREE.HemisphereLight(0xfff4ee, 0x636f83, 1.35));
  const key = new THREE.DirectionalLight(0xffeddc, 2.6);
  key.position.set(3, 6, 5);
  scene.add(key);
  const target = new THREE.RenderTarget(600, 340, { type: THREE.UnsignedByteType });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  renderer.setRenderTarget(target);
  const camera = new THREE.PerspectiveCamera(34, 600 / 340, 0.001, 2000);
  const selected = query.get("case")?.split(",").map(Number);
  status.textContent = "Rendering on " + (adapter?.description || adapter?.device || adapter?.vendor || "WebGPU");

  async function map(file: string, srgb: boolean, compressed: boolean, flip: boolean) {
    if (compressed) {
      return packed.loadTexture("/city/" + file.replace(/\.[^.]+$/, ".ktx2"), { srgb, repeat: true, anisotropy: 8 });
    }
    const texture = await images.loadAsync("/baseline/city/" + file);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.flipY = flip;
    texture.anisotropy = 8;
    return texture;
  }

  async function model(file: string, kind: Kind, compressed: boolean) {
    if (kind === "brick" || kind === "road") {
      const [color, normal, arm] = await Promise.all([
        map(file + "/diff-1k.jpg", true, compressed, true),
        map(file + "/nor-1k.jpg", false, compressed, true),
        map(file + "/arm-1k.jpg", false, compressed, true),
      ]);
      const size = kind === "road" ? 12 : 1.5;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({
        map: color, normalMap: normal, roughnessMap: arm, roughness: 1, aoMap: arm,
      }));
      if (kind === "road") {
        plane.rotation.x = -Math.PI / 2;
        for (const texture of [color, normal, arm]) texture.repeat.setScalar(size / 3.1);
      }
      return plane;
    }
    const loaded = await (compressed ? packed.gl : originals).loadAsync((compressed ? "/city/" : "/baseline/city/") + file);
    if (file.startsWith("melt/")) {
      const melt = compressed ? packedMelt : originalMelt;
      const group = kind === "face" ? "people" : "cars";
      persistent.add(await melt.stack(group));
      if (group === "people") persistent.add(await melt.stack("people", true));
      const material = kind === "face" ? await melt.person(null)
        : await melt.car(false);
      const glass = melt.glass();
      loaded.scene.traverse((node) => {
        if (node instanceof THREE.Mesh) node.material = /glass/.test(node.material.name) ? glass : material;
      });
    }
    loaded.scene.traverse((node) => {
      if (/^far(?:_|$)/i.test(node.name)) node.visible = false;
    });
    return loaded.scene;
  }

  function frame(object: THREE.Object3D, kind: Kind) {
    object.updateMatrixWorld(true);
    const box = new THREE.Box3();
    object.traverseVisible((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.computeBoundingBox();
        box.union(node.geometry.boundingBox!.clone().applyMatrix4(node.matrixWorld));
      }
    });
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    if (kind === "face") {
      const head = object.getObjectByName("Bip01_Head");
      if (head) head.getWorldPosition(center);
      else center.y = box.max.y - size.y * 0.065;
      center.y += size.y * 0.042;
      const face = new THREE.Vector3(0.14, 0.025, 1).multiplyScalar(size.y * 0.42);
      return { center, position: center.clone().add(face) };
    }
    if (kind === "brick") return { center, position: new THREE.Vector3(0, 0, 1) };
    if (kind === "road") return { center, position: new THREE.Vector3(0, 1.6, 3) };
    center.y = box.min.y + size.y * 0.54;
    return { center, position: new THREE.Vector3(box.max.x + 1.3, center.y + 0.2, center.z + 0.3) };
  }

  for (const [index, [name, file, kind]] of samples.entries()) {
    if (selected && !selected.includes(index + 1)) continue;
    const section = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = name;
    const pair = document.createElement("div");
    section.append(heading, pair);
    main.append(section);
    let view: ReturnType<typeof frame> | undefined;
    for (const compressed of [false, true]) {
      basisMs = [];
      formats = new Set();
      const variant = compressed ? "Packed" : "Original";
      const start = performance.now();
      const object = await model(file, kind, compressed);
      const loadMs = Math.round(performance.now() - start);
      scene.add(object);
      view ??= frame(object, kind);
      camera.position.copy(view.position);
      camera.lookAt(view.center);
      await renderer.compileAsync(scene, camera);
      renderer.render(scene, camera);
      const figure = document.createElement("figure");
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 340;
      const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, canvas.width, canvas.height);
      const image = new ImageData(Uint8ClampedArray.from(pixels), canvas.width, canvas.height);
      canvas.getContext("2d")!.putImageData(image, 0, 0);
      const caption = document.createElement("figcaption");
      caption.textContent = `${variant} · ${loadMs} ms load`;
      figure.append(canvas, caption);
      pair.append(figure);
      timings.push({ file, variant, loadMs, readyMs: Math.round(performance.now() - start), basisMs, formats: [...formats] });
      scene.remove(object);
      const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
      object.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        resources.add(node.geometry);
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
          resources.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) resources.add(value);
        }
        if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
      });
      for (const resource of resources) if (!(resource instanceof THREE.Texture && persistent.has(resource))) resource.dispose();
    }
  }
  for (const texture of persistent) texture.dispose();
  packed.ktx2.dispose();
  target.dispose();
  environment.dispose();
  pmrem.dispose();
  renderer.dispose();
  return { adapter: { vendor: adapter?.vendor, device: adapter?.device, description: adapter?.description }, timings };
}

Object.assign(window, { comparison: compare().catch((error) => {
  status.textContent = error.message;
  console.error(error);
  throw error;
}) });
