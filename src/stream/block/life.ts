import { MATERIAL as M, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import type { Piece } from "./schema.ts";

type PlaceMesh = (piece: Piece) => boolean;
const apartments = "facade/modular-urban-apartments-facade/";
const shopKit = "facade/second-shift/";
const shops = [
  { x: 13.43, window: 11.89, door: 14.97, title: "SPLIT ENDS", line: "HAIR BY THE HOUR", tint: [102, 51, 36] as const },
  { x: 22.67, window: 24.21, door: 21.13, title: "WHOLE DEBTS", line: "GROCERY + FLOWERS", tint: [102, 139, 94] as const },
  { x: 31.91, window: 33.45, door: 30.37, title: "FIX IT AGAIN", line: "SMALL APPLIANCES", tint: [83, 103, 114] as const },
];

export function shopOpening(piece: Piece): boolean {
  const [x, y, z] = piece.at;
  return y < .6 && z >= 12.3 && z < 12.5
    && shops.some(shop => x === shop.window || x === shop.door)
    && /\/(?:wall-(?:door|window)|door|window)-centered-/.test(piece.name);
}

export function northShops(b: ChunkBuilder, model: PlaceMesh): void {
  for (const { x, window, door, title, line, tint } of shops) {
    const paint = rgb(tint[0], tint[1], tint[2]);
    const frame = new Frame(x, 12.46, 0);
    const windowTint: [number, number, number] = [tint[0] + 118, tint[1] + 94, tint[2] + 86];
    model({
      name: shopKit + "window-bay", at: [window, .34, 12.40], size: [3.09, 2.22, .17],
      rotation: [0, Math.PI, 0], tint: windowTint,
    });
    model({
      name: shopKit + "corner-entry", at: [door, .014, 12.40], size: [1.32, 2.54, .20],
      rotation: [0, Math.PI, 0], tint: windowTint,
    });
    for (const offset of [-1.11, 1.11]) model({
      name: apartments + "wall-standard-standard-01",
      at: [door + offset, .015, 12.35], size: [.91, 2.54, .08],
      rotation: [0, Math.PI, 0], variant: "cream-brick",
    });
    b.box(M.PAINTED_METAL, window, .165, 12.36, 3.09, .33, .19, paint);
    b.fbox(frame, M.PAINTED_METAL, 0, 2.76, .029, 6.18, .43, .13, paint);
    b.ftext(frame, title, 0, 2.82, .102, .21, rgb(234, 216, 172), 0, .021, M.CONCRETE);
    b.ftext(frame, line, 0, 2.64, .104, .085, rgb(220, 206, 167), 0, .01, M.CONCRETE);
    model({
      name: shopKit + "awning", at: [window, 2.29, 12.91], size: [3.15, .31, 1.07],
      rotation: [0, Math.PI, 0], tint: windowTint,
    });

    // Goods sit against the existing shop-depth backing, above the sill.
    for (const height of [.62, 1.17, 1.82]) {
      b.box(M.PAINTED_METAL, window, height, 12.04, 2.50, .042, .23, paint);
      for (const [offset, name, yaw] of [
        [-.82, "prop/cardboard-box-01/main", .08],
        [-.29, "prop/cardboard-box-01/main", -.12],
        [.62, "prop/cardboard-box-01/main", .20],
      ] as const) {
        if (title === "SPLIT ENDS" && (height > 1.08 || offset < 0)) continue;
        model({
          name, at: [window + offset, height + .025, 12.07],
          size: offset < 0 ? [.28, .25, .22] : [.34, .34, .23],
          rotation: [0, yaw, 0], tint: windowTint,
        });
      }
    }
    b.light(window, 2.29, 12.59, 4.2, title === "WHOLE DEBTS" ? .79 : 1, .81, .56, 17,
      0, 0, -.66, .75, .22);
    b.light(window, 2.24, 12.27, 2.20, 1, .84, .60, 12);
  }
  model({ name: "prop/diner-stool/main", at: [11.83, .012, 12.13], size: [.50, .66, .42] });
  model({ name: "prop/diner-stool/main", at: [12.67, .012, 12.12], size: [.50, .66, .42] });
  model({ name: "prop/crate/main", at: [23.44, .005, 13.29], rotation: [0, .09, 0], solid: true });
  model({ name: "prop/crate/main", at: [24.30, .005, 13.30], rotation: [0, -.18, 0], solid: true });
  model({ name: "prop/milk-crate/main", at: [24.29, .356, 13.30], rotation: [0, .12, 0] });
  model({ name: "prop/cardboard-box-01/main", at: [22.65, .005, 13.47], rotation: [0, -.28, 0], solid: true });
}

function groundMark(model: PlaceMesh, name: string, x: number, y: number, z: number, w: number, d: number, yaw = 0): void {
  model({ name: "decal/" + name, at: [x, y, z], size: [w, d, .018], rotation: [Math.PI / 2, yaw, 0] });
}

export function kerbLife(b: ChunkBuilder, model: PlaceMesh): void {
  model({ name: "street/parking-meter/main", at: [27.1, .006, 26.12], rotation: [0, .91, 0] });
  model({ name: "street/metered-parking-sign/main", at: [27.51, .006, 26.21], rotation: [0, .17, 0] });
  model({ name: "prop/newspaper-box/main", at: [36.95, .005, 15.81], rotation: [0, -2.91, 0], solid: true });
  model({ name: "prop/trashbag/main", at: [35.92, .005, 28.04], size: [.36, .38, .45], rotation: [0, 1.11, 0] });
  groundMark(model, "ground-stain", 38.34, .007, 26.19, 1.51, .60, -.11);
  groundMark(model, "concrete-crack", 34.72, .005, 15.58, 1.8, 1.1, 2.03);
  groundMark(model, "concrete-crack", 26.55, .005, 26.68, 1.4, .72, -.70);
  groundMark(model, "leaf-litter", 23.44, .006, 13.77, 1.11, .59, .42);

  // Soil and grit sit flush where the packed tree meets the old pavement.
  for (const [x, z, w, d, yaw] of [[26.86, 28.91, 1.08, 1.15, .02], [37.31, 16.05, 1.12, .76, -.04]]) {
    groundMark(model, "ground-stain", x, .006, z, w, d, yaw);
    groundMark(model, "leaf-litter", x + .27, .009, z - .12, w + .67, d + .52, yaw + .27);
  }
  model({ name: "street/street-lamp-01/main", at: [53.98, .003, 24.94], rotation: [0, -Math.PI / 2, 0] });
  b.light(53.69, 3.70, 24.94, 13.2, .95, .77, .50, 76, 0, -.52, -.72, -.46, .29);
}

export function yardLife(b: ChunkBuilder, model: PlaceMesh): void {
  b.put(MESH.PLANE, M.CONCRETE, 25.54, .001, 52.56, 18.71, 1, 12.42, rgb(118, 105, 91));
  b.put(MESH.PLANE, M.ASPHALT, 28.74, .002, 54.4, 5.4, 1, 3.55, rgb(132, 122, 111), 0, .02);
  model({ name: "prop/laundry-line/main", at: [25.1, .02, 57.85], rotation: [0, -.17, 0] });
  model({ name: "prop/metal-trash-can/main", variant: "dirty", at: [33.41, .01, 57.37], rotation: [0, .95, 0] });
  model({ name: "prop/milk-crate/main", at: [32.9, .014, 56.98], rotation: [0, .27, 0] });
  model({ name: "prop/cardboard-box-01/main", at: [33.23, .014, 56.7], rotation: [0, -.39, 0] });
  model({ name: "decal/yard-night-bus-poster", at: [31.19, .69, 58.901], size: [.36, .54, .018] });
  model({ name: "decal/masonry-tag", at: [32.12, .40, 58.902], size: [.75, .34, .018] });
  for (const [y, z, width, height, name] of [
    [3.31, 51.13, 3.56, 2.09, "masonry-leak-large"],
    [3.67, 56.02, 3.66, 1.79, "masonry-grime-large"],
    [.12, 54.15, 2.53, 1.51, "masonry-grime-large"],
    [1.13, 56.75, .87, .46, "masonry-tag"],
    [1.51, 53.84, .91, .53, "masonry-repair-large"],
    [1.13, 52.98, .35, .53, "yard-night-bus-poster"],
  ] as const) model({
    name: "decal/" + name, at: [16.084, y, z], size: [width, height, .018],
    rotation: [0, -Math.PI / 2, 0],
  });
  groundMark(model, "ground-stain", 25.53, .007, 57.15, 3.31, 1.91, .23);
  groundMark(model, "concrete-crack", 30.51, .006, 52.9, 2.06, 1.53, -.21);
  groundMark(model, "ground-stain", 32.4, .006, 57.64, 3.22, .73, .10);
  groundMark(model, "leaf-litter", 34.27, .007, 55.61, .81, 3.8, -.02);
  b.cable(25.85, 2.91, 57.6, 34.95, 2.70, 56.55, .39, 16, .014, rgb(51, 43, 33));
  for (let i = 0; i < 11; i++) {
    const t = (i + 1) / 12;
    const x = 25.85 + t * 9.1, y = 2.871 - .21 * t - .39 * 4 * t * (1 - t), z = 57.6 - t * 1.05;
    b.put(MESH.SPHERE, M.NEON, x, y, z, .043, .071, .043, rgb(217, 177, 104), .35);
  }
  b.light(29.11, 2.39, 57.23, 4.65, 1, .65, .27, 18);
}
