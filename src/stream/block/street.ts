import { MATERIAL, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import type { Piece } from "./schema.ts";

function kerbRun(b: ChunkBuilder, frame: Frame, width: number, facesPositive: boolean, model: (piece: Piece) => boolean): void {
  const joints = Math.ceil(width / 1.17);
  const length = width / joints;
  for (let i = 0; i < joints; i++) {
    const shade = 98 + (i * 13 % 17);
    const x = frame.x((i + .5) * length, 0), z = frame.z((i + .5) * length, 0);
    const packed = model({
      name: "facade/modular-urban-apartments-facade/base-standard-01",
      at: [x, -.147, z], size: [length - .011, .153, .17],
      rotation: [0, frame.yaw + (facesPositive ? Math.PI : 0), 0],
      tint: [shade + 73, shade + 69, shade + 62],
    });
    if (!packed) b.put(MESH.BEVEL_BOX, MATERIAL.CONCRETE, x, -.07, z, length - .011, .153, .17,
      rgb(shade + 9, shade + 6, shade), 0, frame.yaw, 0, 0, 0);
  }
}

function sidewalkKerbs(b: ChunkBuilder, paving: Piece, roadX: number, roadZ: number, model: (piece: Piece) => boolean): void {
  const [x, , z] = paving.at;
  const [width, , depth] = paving.size!;
  const east = x > roadX, south = z > roadZ;
  const xEdge = x + width / 2 * (east ? -1 : 1);
  const zEdge = z + depth / 2 * (south ? -1 : 1);
  const xStart = x - width / 2;
  const zStart = z + depth / 2;
  kerbRun(b, new Frame(xStart, zEdge, 0), width, !south, model);
  kerbRun(b, new Frame(xEdge, zStart, Math.PI / 2), depth, !east, model);
}


export function streetKerbs(b: ChunkBuilder, pieces: readonly Piece[], model: (piece: Piece) => boolean): void {
  const roads = pieces.filter((piece) => piece.name === "ground/asphalt" && piece.size);
  const avenue = roads.find(({size}) => size![0] < size![2]);
  const street = roads.find(({size}) => size![0] > size![2]);
  if (!avenue || !street) return;
  for (const paving of pieces) {
    if (paving.name === "ground/pavement" && paving.size) sidewalkKerbs(b, paving, avenue.at[0], street.at[2], model);
  }
}

export function westFence(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  const kit = "street/modular-chainlink-fence/modular-chainlink-fence-";
  const x = 3.42, ground = -.15, gate = 19.65, bay = 1.99, gateBay = 1;
  const northJamb = gate - gateBay / 2, southJamb = gate + gateBay / 2;
  const northEnd = northJamb - 3 * bay, southEnd = southJamb + 4 * bay;
  const rotation: [number, number, number] = [0, -Math.PI / 2, 0];

  // Use the packed wire dimensions. The gaps between each 1.914 m panel
  // and the 1.99 m centres land inside the posts.
  for (const [start, bays] of [[northEnd, 3], [southJamb, 4]]) {
    for (let i = 0; i <= bays; i++) {
      const z = start + i * bay;
      model({ name: kit + "post", at: [x, ground, z], rotation });
      if (i < bays) model({ name: kit + "double", at: [x, ground + .06, z + bay / 2], rotation,
        tint: i % 2 === 0 ? [180, 174, 153] : [163, 173, 166] });
    }
  }
  const loaded = model({ name: kit + "door-gate", at: [x, ground + .08, gate], rotation, tint: [181, 171, 154] });
  if (loaded) b.colBox(x, ground + 1.15, (northEnd + southEnd) / 2, .085, 1.15, (southEnd - northEnd) / 2);
}

export function westLoadingDock(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  const yaw = -Math.PI / 2;
  const facade = "facade/modular-urban-apartments-facade/";
  for (let bay = 0; bay < 8; bay++) {
    const z = 14 + bay * 3;
    const upper = bay >= 6 ? 9 : bay >= 3 ? 3 : 6;
    for (let y = 0; y <= upper; y += 3) {
      model({
        name: facade + "wall-standard-standard-01",
        at: [-3.32, y - .18, z],
        size: [3.01, 3.02, .14],
        rotation: [0, yaw, 0],
      });
    }
    model({
      name: facade + "crown-standard-standard-01",
      at: [-3.22, upper + 2.73, z],
      size: [3.01, .55, .48],
      rotation: [0, yaw, 0],
    });
    if (bay === 1 || bay === 4) model({
      name: "facade/rollershutter-door/main",
      at: [-3.11, -.15, z],
      size: [2.56, bay === 1 ? 2.74 : 2.37, .16],
      rotation: [0, yaw, 0],
      tint: bay === 1 ? [131, 116, 92] : [102, 123, 113],
    });
    if (bay === 2) model({
      name: facade + "door-centered-large-01",
      at: [-3.11, -.15, z + .16],
      size: [1.75, 2.55, .16],
      rotation: [0, yaw, 0],
      tint: [126, 105, 86],
    });
    if (bay === 5 || bay === 7) model({
      name: "decal/masonry-leak-large",
      at: [-3.316, 2.31, z],
      size: [1.49, 3.01, .018],
      rotation: [0, yaw, 0],
    });
    if (bay === 3) model({
      name: "street/modular-chainlink-fence/modular-chainlink-fence-door-gate",
      at: [-3.05, -.15, z],
      rotation: [0, yaw, 0],
      tint: [122, 119, 104],
    });
  }
  // The drive to the loading dock continues behind the fenced playable road.
  b.box(MATERIAL.ASPHALT, -1.85, -.34, 21.2, 3.7, .37, 18.5, rgb(73, 71, 65));

  // A low rear extension closes the bright slit at pavement height before the taller block.
  for (const x of [-3.24, -.23, 2.78, 5.79, 8.80, 11.81]) {
    for (const y of [0, 2.77]) {
      model({
        name: facade + "wall-standard-standard-01",
        at: [x, y - .10, 11.79],
        size: [3.02, 2.79, .13],
        rotation: [0, Math.PI, 0],
      });
    }
    model({
      name: facade + "crown-standard-standard-01",
      at: [x, 5.26, 11.86],
      size: [3.02, .41, .47],
      rotation: [0, Math.PI, 0],
    });
  }
  model({
    name: facade + "wall-standard-standard-01",
    at: [-3.33, -.18, 11.41],
    size: [2.23, 3.02, .16],
    rotation: [0, yaw, 0],
  });
  b.box(MATERIAL.CONCRETE, 5.78, 5.44, 10.22, 9.05, .2, 3.25, rgb(58, 53, 48));
  b.box(MATERIAL.PAVEMENT, 5.64, -.2, 12.86, 9.43, .38, 3.13, rgb(104, 97, 88));
}

export function closeNorthAvenue(model: (piece: Piece) => boolean): void {
  const kit = "facade/modular-urban-apartments-facade/";
  for (let bay = 0; bay < 7; bay++) {
    const x = 39.75 + bay * 3;
    const z = bay < 2 ? -4.1 : -5.2;
    const storeys = bay < 2 ? 2 : 3;
    const variant = bay < 2 ? "cream-brick" : "red-brick-variation";
    for (let storey = 0; storey < storeys; storey++) {
      const y = storey * 3;
      model({ name: kit + "wall-standard-standard-01", at: [x, y, z], size: [3.03, 3.02, .12],
        rotation: [0, Math.PI, 0], variant });
      if (storey < 1) continue;
      model({ name: kit + "window-centered-small-01", at: [x, y + .65, z + .064], size: [1.1, 1.91, .15],
        rotation: [0, Math.PI, 0], tint: [111, 102, 97] });
    }
    model({ name: kit + "crown-standard-standard-01", at: [x, storeys * 3 - .24, z],
      size: [3.02, .35, .4], rotation: [0, Math.PI, 0], variant });
  }
  for (let bay = 0; bay < 7; bay++) model({
    name: "street/modular-chainlink-fence/modular-chainlink-fence-double",
    at: [41.35 + bay * 1.9, -.15, 2.95], rotation: [0, Math.PI, 0],
  });
}

export function closeServiceCut(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  const escape = "facade/modular-fire-escape/modular-fire-escape-";
  for (const [part, x, y, z, width, height, depth] of [
    ["platform-bottom", 38.45, 2.82, 51.02, 2.72, .54, .85],
    ["railing-bottom", 38.33, 3.19, 51.02, 2.65, .84, .84],
    ["ladder-bottom", 38.41, 2.14, 52.29, .46, 1.56, .22],
  ] as const) model({ name: escape + part, at: [x, y, z], size: [width, height, depth],
    rotation: [0, Math.PI / 2, 0], tint: [115, 102, 88] });
  for (const [z, y0, y1] of [[54.21, .13, 3.92], [46.36, .86, 3.68]]) {
    const x = 38.80;
    b.cyl(MATERIAL.METAL, x, (y0 + y1) / 2, z, .089, y1 - y0, rgb(133, 115, 95));
    for (const y of [y0 + .33, y1 - .29]) b.box(MATERIAL.METAL, x + .045, y, z, .19, .064, .16, rgb(101, 92, 81));
  }
  for (const [name, y, z, w, h] of [
    ["yard-night-bus-poster", 1.02, 49.46, .53, .82], ["fly-poster", 1.08, 50.15, .31, .53],
    ["masonry-leak-large", 1.03, 54.22, 1.22, 2.36], ["masonry-grime-large", .16, 56.34, 2.43, .72],
    ["fly-poster", 1.22, 57.25, .42, .63], ["masonry-tag", .84, 46.81, .93, .38],
  ] as const) model({ name: "decal/" + name, at: [38.90, y, z], size: [w, h, .018], rotation: [0, Math.PI / 2, 0] });
  model({ name: "prop/metal-trash-can/main", variant: "dirty", at: [38.39, .004, 55.42],
    size: [.46, .76, .48], rotation: [0, .31, 0], solid: true });
  model({ name: "prop/trashbag/main", at: [38.35, .006, 55.82], size: [.34, .33, .31] });

  b.cable(38.58, 3.59, 35.94, 38.88, 3.73, 35.94, .022, 3, .014, rgb(47, 39, 30));
  b.put(MESH.PLANE, MATERIAL.ASPHALT, 38.13, .004, 35.2, .43, 1, 7, rgb(83, 75, 63), 0, -.022, 0, 0, 0);
  for (const x of [36.5, 39.5]) model({
    name: "facade/modular-urban-apartments-facade/wall-standard-standard-01",
    at: [x, -.10, 60.1],
    size: [3.01, 2.91, .12],
    rotation: [0, 0, 0],
  });
}
