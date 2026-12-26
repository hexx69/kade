// @ts-nocheck
// The models and pictures the game draws, and the one loader for their compressed textures.
import * as THREE from "three/webgpu";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import basisJS from "three/examples/jsm/libs/basis/basis_transcoder.js?url";
import basisWasm from "three/examples/jsm/libs/basis/basis_transcoder.wasm?url";
import crabURL from "../../../lab/public/crab.glb?url";
import houndURL from "../../../lab/public/hound.glb?url";
import halvarURL from "../../../lab/public/halvar.glb?url";
import modelURL from "../../../lab/public/kade.glb?url";
import leavesURL from "../assets/leaves.webp?url";
import hoodURL from "../assets/guard-hood.bin?url";
import movesURL from "../assets/moves.bin?url";
import tonesURL from "../assets/tones.webp?url";
import sandURL from "../assets/sand-ink.webp?url";
import wheatURL from "../assets/wheat.webp?url";
import stubbleURL from "../assets/wheat-ground.webp?url";
import townURL from "../assets/town.glb?url";
import { createDogModel } from "./dog.ts";
import { createFigures } from "./figure.ts";
import { createTown } from "./town.ts";

import { createLifeView } from "./life.ts";
import residentMale from "../assets/life/male.glb?url";
import residentFemale from "../assets/life/female.glb?url";
import residentMotion from "../assets/life/motion.bin?url";

const coastFiles = import.meta.glob<string>(["../assets/coast/*.{glb,webp}", "../assets/surface/*.webp"], { eager: true, query: "?url", import: "default" });
export const FILES = { sand: sandURL, wheat: wheatURL, stubble: stubbleURL, residentMale, residentFemale, residentMotion, crab: crabURL, kade: modelURL, halvar: halvarURL, moves: movesURL, hood: hoodURL, hound: houndURL, town: townURL, tones: tonesURL, leaves: leavesURL, ...Object.fromEntries(Object.entries(coastFiles).map(([path, url]) => [path.split("/").pop(), url])) };

class GameTextures extends KTX2Loader {
  parse(buffer, onLoad, onError) {
    return super.parse(buffer, (map) => {
      // Devices without a supported block format expand Basis to RGBA. Start at a
      // smaller existing mip on those devices to keep resident texture memory bounded.
      if (map.format === THREE.RGBAFormat) {
        while (Math.max(map.image.width, map.image.height) > 1536 && map.mipmaps.length > 1) {
          map.mipmaps.shift();
          Object.assign(map.image, { width: map.mipmaps[0].width, height: map.mipmaps[0].height });
        }
      }
      onLoad?.(map);
    }, onError);
  }
}

export async function loadModels(renderer, world, files) {
  const ktx = new GameTextures();
  ktx.manager = new THREE.LoadingManager().setURLModifier((url) =>
    url.endsWith("basis_transcoder.js") ? basisJS : url.endsWith("basis_transcoder.wasm") ? basisWasm : url);
  ktx.detectSupport(renderer);
  ktx.setWorkerLimit(2);
  // Decode the town alongside the actors while keeping only one actor group in flight.
  const actors = async () => {
    try {
      const figures = await createFigures(world, files, ktx);
      const dog = await createDogModel(world, files.hound, ktx);
      return [figures, dog] as const;
    } finally {
      ktx.dispose();
    }
  };
  const [town, [figures, dog]] = await Promise.all([createTown(world, files), actors()]);
  return [figures, dog, town, await createLifeView(world, files)] as const;
}
