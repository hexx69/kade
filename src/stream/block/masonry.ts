import type { Piece } from "./schema.ts";

const brick = "facade/modular-urban-apartments-facade/";
const sections = [
  { x: 7.77, z: 30.75, yaw: 0, height: 11.57 },
  { x: 16.10, z: 30.73, yaw: 0, height: 11.57 },
  { x: 34.93, z: 12.45, yaw: Math.PI, height: 20.62 },
];

export function finishMasonry(piece: Piece): Piece {
  if (!piece.name.startsWith("facade/modular-") || piece.material !== "BRICK") return piece;
  const [x, , z] = piece.at;
  if (z < 12.55 && x >= 10.35 && x <= 35.04) {
    return { ...piece, variant: "stained-plaster", tint: [216, 209, 186] };
  }
  if (x >= 7.79 && x < 16.16 && z >= 30.78 && z < 60.4) {
    return { ...piece, variant: "cream-brick", tint: [193, 197, 179] };
  }
  return piece;
}

export function dressMasonry(model: (piece: Piece) => boolean): void {
  for (const {x, z, yaw, height} of sections) {
    for (let base = .15; base < height; base += 3) model({
      name: brick + "wall-pier-standard-01",
      at: [x, base, z],
      size: [.29, Math.min(3.02, height - base), .20],
      rotation: [0, yaw, 0],
      tint: [145, 130, 108],
    });
  }
  for (const [x, z, yaw] of [[3.113, 30.33, 0], [14.75, 30.35, 0], [33.45, 12.91, Math.PI]]) {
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
