import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import { MATERIAL, MESH } from "../../shared/contract.ts";
import type { Piece } from "./schema.ts";

const brick = "facade/modular-urban-apartments-facade/";
const sections = [
  { x: 7.77, z: 30.75, yaw: 0, height: 11.57 },
  { x: 16.10, z: 30.73, yaw: 0, height: 11.57 },
  { x: 34.93, z: 12.45, yaw: Math.PI, height: 20.62 },
];

export function finishMasonry(piece: Piece): Piece {
  if (!piece.name.startsWith("facade/modular-") || piece.material !== "BRICK") return piece;
  const [x, y, z] = piece.at;
  const variant = Math.abs(Math.round(x * 17 + y * 97 + z * 23)) % 5 < 2 ? "-variation" : "";
  if (z < 12.55 && x >= 10.35 && x <= 35.04) {
    return { ...piece, variant: "stained-plaster" + variant, tint: [216, 209, 186] };
  }
  if (x >= 7.79 && x < 16.16 && z >= 30.78 && z < 60.4) {
    return { ...piece, variant: "cream-brick" + variant, tint: [193, 197, 179] };
  }
  return variant ? { ...piece, variant: "red-brick-variation" } : piece;
}

export function dressMasonry(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  // The grocery's old ad wraps around the end wall facing the avenue.
  const returnWall = new Frame(34.99, 10.88, Math.PI / 2);
  b.ftext(returnWall, "WHOLE DEBTS", 0, 2.09, .044, .28, rgb(118, 104, 82), 0, .007, MATERIAL.CONCRETE);
  b.ftext(returnWall, "FRESH BREAD", 0, 1.70, .045, .16, rgb(130, 116, 94), 0, .006, MATERIAL.CONCRETE);
  model({ name: "decal/masonry-grime-large", at: [35.048, 1.32, 10.92],
    size: [2.34, 1.44, .018], rotation: [0, -Math.PI / 2, 0] });
  model({ name: "decal/yard-night-bus-poster", at: [35.047, .68, 10.17],
    size: [.32, .48, .018], rotation: [0, -Math.PI / 2, 0] });
  for (const {x, z, yaw, height} of sections) {
    for (let base = .15; base < height; base += 3) model({
      name: brick + "wall-pier-standard-01",
      at: [x, base, z],
      size: [.29, Math.min(3.02, height - base), .20],
      rotation: [0, yaw, 0],
      tint: [145, 130, 108],
    });
  }
  for (const [x, y, z, w, h, yaw, kind] of [
    [24.03, 17.47, 12.44, 3.04, 1.34, Math.PI, "masonry-grime-large"],
    [31.68, 17.62, 12.44, 3.54, 1.32, Math.PI, "masonry-grime-large"],
    [28.73, 10.22, 12.45, 1.29, 3.01, Math.PI, "masonry-leak-large"],
    [22.65, 6.91, 12.44, .93, 2.86, Math.PI, "masonry-leak-large"],
    [20.42, 3.15, 12.45, .94, .52, Math.PI, "masonry-repair-large"],
    [27.14, .93, 12.44, 1.10, .52, Math.PI, "masonry-tag"],
    [35.71, 1.14, 12.45, .72, .46, Math.PI, "masonry-plaster-crack"],
    [12.24, 7.81, 30.77, 2.65, 1.19, 0, "masonry-grime-large"],
    [9.94, 5.01, 30.77, .37, 1.5, 0, "masonry-rust-run"],
    [12.19, 2.86, 30.77, .31, 1.33, 0, "masonry-rust-run"],
    [8.74, .59, 30.77, .78, .46, 0, "masonry-repair-large"],
  ] as const) model({ name: "decal/" + kind, at: [x,y,z], size: [w,h,.018], rotation: [0,yaw,0] });

  // Distant practicals sit behind selected panes and make a sparse pattern across storeys.
  for (const [x, y, z, yaw] of [
    [11.89, 4.64, 12.33, Math.PI], [21.13, 7.55, 12.33, Math.PI],
    [27.29, 10.46, 12.33, Math.PI], [33.45, 4.64, 12.33, Math.PI],
    [14.97, 13.34, 12.33, Math.PI], [30.37, 16.26, 12.33, Math.PI],
    [6.29, 4.37, 30.85, 0], [11.97, 7.27, 30.83, 0],
    [14.75, 10.18, 30.83, 0], [3.11, 13.01, 30.85, 0],
  ]) {
    b.put(MESH.PLANE, MATERIAL.NEON, x, y, z, .61, 1, .68, rgb(156, 128, 83),
      .29, yaw, Math.PI / 2, 0);
  }
  for (const [x, z, yaw] of [[3.113, 30.33, 0], [14.75, 30.35, 0]]) {
    model({
      name: brick + "stoop-three-tread",
      at: [x, .012, z],
      rotation: [0, yaw, 0],
    });
  }
  for (const [x, z, yaw, height] of [
    [13.37, 30.63, 0, 11.13],
    [8.03, 30.64, 0, 8.4],
    [28.85, 12.51, Math.PI, 15.95],
    [34.77, 12.54, Math.PI, 19.95],
  ]) {
    const length = 2;
    for (let base = .23; base < height; base += length) {
      model({
        name: "facade/modular-pipes/pipe-thin-200cm-metal",
        at: [x, base, z],
        size: [Math.min(length, height - base), .073, .073],
        rotation: [0, yaw, Math.PI / 2],
      });
    }
  }
}
