import { MATERIAL, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import type { Piece } from "./schema.ts";

function kerbRun(b: ChunkBuilder, frame: Frame, width: number): void {
  const joints = Math.ceil(width / 1.17);
  const length = width / joints;
  for (let i = 0; i < joints; i++) {
    const shade = 98 + (i * 13 % 17);
    b.put(MESH.BEVEL_BOX, MATERIAL.CONCRETE, frame.x((i + .5) * length, 0), -.07,
      frame.z((i + .5) * length, 0), length - .011, .153, .17, rgb(shade + 9, shade + 6, shade),
      0, frame.yaw, 0, 0, 0);
  }
}

function sidewalkKerbs(b: ChunkBuilder, paving: Piece, roadX: number, roadZ: number): void {
  const [x, , z] = paving.at;
  const [width, , depth] = paving.size!;
  const east = x > roadX, south = z > roadZ;
  const xEdge = x + width / 2 * (east ? -1 : 1);
  const zEdge = z + depth / 2 * (south ? -1 : 1);
  const xStart = x - width / 2;
  const zStart = z + depth / 2;
  kerbRun(b, new Frame(xStart, zEdge, 0), width);
  kerbRun(b, new Frame(xEdge, zStart, Math.PI / 2), depth);
}


export function streetKerbs(b: ChunkBuilder, pieces: readonly Piece[]): void {
  const roads = pieces.filter((piece) => piece.name === "ground/asphalt" && piece.size);
  const avenue = roads.find(({size}) => size![0] < size![2]);
  const street = roads.find(({size}) => size![0] > size![2]);
  if (!avenue || !street) return;
  for (const paving of pieces) {
    if (paving.name === "ground/pavement" && paving.size) sidewalkKerbs(b, paving, avenue.at[0], street.at[2]);
  }
}

export function westLoadingDock(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  const yaw = -Math.PI / 2;
  const facade = "facade/modular-urban-apartments-facade/";
  for (let bay = 0; bay < 6; bay++) {
    const z = 14 + bay * 3;
    const upper = bay >= 3 ? 3 : 6;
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
    if (bay >= 1 && bay <= 4) model({
      name: "facade/rollershutter-door/main",
      at: [-3.11, -.15, z],
      size: [2.56, 2.74, .16],
      rotation: [0, yaw, 0],
    });
  }
  // The drive to the loading dock continues behind the fenced playable road.
  b.box(MATERIAL.ASPHALT, -1.85, -.34, 21.2, 3.7, .37, 18.5, rgb(73, 71, 65));

  // A low rear extension closes the bright slit at pavement height before the taller block.
  for (const x of [2.78, 5.79, 8.80]) {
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
  b.box(MATERIAL.CONCRETE, 5.78, 5.44, 10.22, 9.05, .2, 3.25, rgb(58, 53, 48));
  b.box(MATERIAL.PAVEMENT, 5.64, -.2, 12.86, 9.43, .38, 3.13, rgb(104, 97, 88));
}

export function closeServiceCut(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  b.cable(38.58, 3.59, 35.94, 38.88, 3.73, 35.94, .022, 3, .014, rgb(47, 39, 30));
  b.put(MESH.PLANE, MATERIAL.ASPHALT, 38.13, .004, 35.2, .43, 1, 7, rgb(83, 75, 63), 0, -.022, 0, 0, 0);
  for (const x of [36.5, 39.5]) model({
    name: "facade/modular-urban-apartments-facade/wall-standard-standard-01",
    at: [x, -.10, 60.1],
    size: [3.01, 2.91, .12],
    rotation: [0, 0, 0],
  });
}
