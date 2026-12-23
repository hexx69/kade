import { CompressedArrayTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace } from "three/webgpu";
import type { LoadingManager, WebGPURenderer } from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

interface TextureOptions {
  srgb: boolean;
  repeat?: boolean | readonly [number, number];
  anisotropy?: number;
}

export async function makeLoaders(renderer: WebGPURenderer, manager: LoadingManager, base = "/city/") {
  await renderer.init();
  // GLTFLoader uses the worker-backed decoder when it exposes decodeGltfBufferAsync.
  MeshoptDecoder.useWorkers(1);
  const ktx2 = new KTX2Loader(manager)
    .setTranscoderPath(base + "basis/")
    .setWorkerLimit(2)
    .detectSupport(renderer);

  const gl = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  async function loadTexture(path: string, { srgb, repeat = false, anisotropy = 1 }: TextureOptions) {
    const texture = await ktx2.loadAsync(path);
    texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    if (repeat) {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      if (repeat !== true) texture.repeat.set(...repeat);
    }
    texture.anisotropy = anisotropy;
    return texture;
  }

  const stacks = new Map<string, Promise<CompressedArrayTexture>>();
  function loadStack(group: "cars" | "people" | "people-n" | "trees" | "props") {
    const cached = stacks.get(group);
    if (cached) return cached;
    const pending = loadTexture(`${base}melt/${group}.ktx2`, {
      srgb: group !== "people-n",
      repeat: true,
      anisotropy: 4,
    }).then((texture) => {
      if (!(texture instanceof CompressedArrayTexture)) {
        texture.dispose();
        throw new Error(`Expected a compressed array for ${group}`);
      }
      return texture;
    }).catch((error) => {
      stacks.delete(group);
      throw error;
    });
    stacks.set(group, pending);
    return pending;
  }

  async function preloadTextures() {
    const textures = new Map<string, Awaited<ReturnType<typeof loadTexture>>>();
    const response = await fetch(base + "textures.json", { cache: "no-cache" });
    // Older city builds have no packed texture manifest.
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("json")) return textures;
    const entries = Object.entries(await response.json() as Record<string, { path: string; srgb: boolean }>);
    let next = 0;
    async function preload() {
      while (next < entries.length) {
        const [name, { path, srgb }] = entries[next++];
        textures.set(name, await loadTexture(base + path, { srgb }));
      }
    }
    await Promise.all([preload(), preload()]);
    return textures;
  }

  return { gl, loadTexture, loadStack, preloadTextures, ktx2 };
}
