import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Melt } from "../../../src/world/melt.ts";
import { makeLoaders } from "../../../src/world/packed.ts";

const samples = [
  ["Woman 1", "melt/people/woman_1.glb", "face"],
  ["Man 1", "melt/people/man_1.glb", "face"],
  ["Woman 2", "melt/people/woman_2.glb", "face"],
  ["Man 2", "melt/people/man_2.glb", "face"],
  ["Polestar", "melt/garage/polestar.glb", "car"],
  ["Fiat 126", "melt/garage/fiat126.glb", "car"],
  ["Sedan 71", "melt/garage/sedan71.glb", "car"],
  ["Large tree", "melt/kit/trees.glb", "tree"],
  ["Medium tree", "melt/kit/trees.glb", "tree"],
  ["Orchard Deli", "buildings/orchard-deli.glb", "house"],
  ["Alder Brownstone", "buildings/alder-brownstone.glb", "house"],
  ["Road", "tex/asphalt_02", "surface"],
  ["Brick", "tex/brick_wall_001", "surface"],
  ["Grass", "tex/leafy_grass", "surface"],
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
  const manager = new THREE.LoadingManager();
  const packed = await makeLoaders(renderer, manager);
  const originals = new GLTFLoader(manager);
  const originalMelt = new Melt("/yard/");
  await originalMelt.start();
  const packedMelt = new Melt("/yard-packed/");
  packedMelt.stack = (group: "cars" | "people" | "trees" | "props", normals = false) =>
    packed.loadStack(normals && group === "people" ? "people-n" : group);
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
  const camera = new THREE.PerspectiveCamera(34, 600 / 340, 0.001, 2000);
  const houseMaterials = await fetch("/yard/buildings/materials.json").then((reply) => reply.json());
  const selected = query.get("case")?.split(",").map(Number);
  status.textContent = "Rendering on " + (adapter?.description || adapter?.device || adapter?.vendor || "WebGPU");

  async function map(file: string, srgb: boolean, compressed: boolean, flip: boolean) {
    if (compressed) {
      return packed.loadTexture("/yard-packed/" + file.replace(/\.[^.]+$/, ".ktx2"), { srgb, repeat: true, anisotropy: 8 });
    }
    const texture = await images.loadAsync("/yard/" + file);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.flipY = flip;
    texture.anisotropy = 8;
    return texture;
  }

  async function model(file: string, kind: Kind, compressed: boolean, index: number) {
    if (kind === "surface") {
      const [color, normal, arm] = await Promise.all([
        map(file + "/diff.jpg", true, compressed, true),
        map(file + "/nor-1k.jpg", false, compressed, true),
        map(file + "/arm-1k.jpg", false, compressed, true),
      ]);
      return new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({
        map: color, normalMap: normal, roughnessMap: arm, roughness: 1, aoMap: arm,
      }));
    }
    const loaded = await (compressed ? packed.gl : originals).loadAsync((compressed ? "/yard-packed/" : "/yard/") + file);
    if (file.startsWith("melt/")) {
      const melt = compressed ? packedMelt : originalMelt;
      const group = kind === "face" ? "people" : kind === "car" ? "cars" : "trees";
      persistent.add(await melt.stack(group));
      if (group === "people") persistent.add(await melt.stack("people", true));
      const material = kind === "face" ? await melt.person(null)
        : kind === "car" ? await melt.car(false) : await melt.tree(true);
      const glass = melt.glass();
      loaded.scene.traverse((node) => {
        if (node instanceof THREE.Mesh) node.material = /glass/.test(node.material.name) ? glass : material;
      });
    }
    if (kind === "tree") {
      const treeName = index === 7 ? "Tree_EZTree0Large" : "Tree_EZTree0Medium010";
      const tree = loaded.scene.getObjectByName(treeName);
      if (!tree) throw new Error("Could not find " + treeName);
      tree.parent!.updateWorldMatrix(true, false);
      tree.applyMatrix4(tree.parent!.matrixWorld);
      return tree;
    }
    loaded.scene.traverse((node) => {
      if (/^far(?:_|$)/i.test(node.name)) node.visible = false;
    });
    if (kind !== "house") return loaded.scene;
    const materials = new Set<THREE.MeshStandardMaterial>();
    loaded.scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
      }
    });
    await Promise.all(Array.from(materials, async (material) => {
      const spec = houseMaterials[material.name];
      if (!spec) return;
      const picture = (name: string | null, srgb: boolean) =>
        name ? map("buildings/tex/" + name, srgb, compressed, false) : Promise.resolve(null);
      [material.map, material.normalMap, material.roughnessMap] = await Promise.all([
        picture(spec.map, true), picture(spec.normal, false), picture(spec.arm, false),
      ]);
      material.normalScale.setScalar(spec.strength ?? 1);
      material.roughness = 1;
    }));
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
    const direction = kind === "surface" ? new THREE.Vector3(0, -0.3, 1) : new THREE.Vector3(0.46, 0.26, 1);
    const distance = Math.max(size.y, size.x / 1.7, size.z / 1.5) * (kind === "surface" ? 1.45 : 2);
    return { center, position: center.clone().addScaledVector(direction.normalize(), distance) };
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
      const object = await model(file, kind, compressed, index);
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
      canvas.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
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
