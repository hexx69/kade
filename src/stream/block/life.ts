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

    // The barber's chair keeps the lower window open. Grocery and repair stock
    // sit against the shallow backing, where they read from the opposite kerb.
    for (const height of [.62, 1.17, 1.82]) {
      if (title === "SPLIT ENDS") continue;
      b.box(M.PAINTED_METAL, window, height, 12.04, 2.50, .042, .23, paint);
      const items = title === "WHOLE DEBTS"
        ? ["stacked-drinks", height < 1 ? "fruit-crate" : "stacked-drinks"]
        : ["repair-phone", "repair-cables"];
      items.forEach((name, i) => model({
        name: "prop/" + name + "/main", at: [window + i * .83 - .52, height + .022, 12.07],
        rotation: [0, i ? -.18 : .12, 0],
      }));
      model({ name: "prop/cardboard-box-01/main", at: [window - 1.03, height + .025, 12.07],
        size: [.26, .22, .22], rotation: [0, .08, 0], tint: windowTint });
    }
    b.light(window, 2.29, 12.59, 4.2, title === "WHOLE DEBTS" ? .79 : 1, .81, .56, 17,
      0, 0, -.66, .75, .22);
    b.light(window, 2.24, 12.27, 2.20, 1, .84, .60, 12);
  }
  model({ name: "prop/barber-chair/main", at: [11.63, .015, 11.96], rotation: [0, .67, 0] });
  model({ name: "prop/barber-pole/main", at: [13.48, 1.67, 12.56] });
  model({ name: "prop/barber-mirror-shelf/main", at: [12.38, .87, 11.92], rotation: [0, Math.PI, 0] });
  for (const [x, z, yaw] of [[22.84, 13.18, .22], [23.15, 13.28, -.42], [24.65, 13.14, .63]]) {
    model({ name: "prop/flower-bucket/main", at: [x, .005, z], rotation: [0, yaw, 0], solid: true });
  }
  model({ name: "prop/crate/main", at: [23.44, .005, 13.29], rotation: [0, .09, 0], solid: true });
  model({ name: "prop/fruit-crate/main", aliases: ["prop/crate/main"], at: [24.30, .005, 13.30], rotation: [0, -.18, 0], solid: true });
  model({ name: "prop/milk-crate/main", at: [24.29, .356, 13.30], rotation: [0, .12, 0] });
  model({ name: "prop/cardboard-box-01/main", at: [22.65, .005, 13.47], rotation: [0, -.28, 0], solid: true });
}

function groundMark(model: PlaceMesh, name: string, x: number, y: number, z: number, w: number, d: number, yaw = 0): void {
  model({ name: "decal/" + name, at: [x, y, z], size: [w, d, .018], rotation: [Math.PI / 2, yaw, 0] });
}

export function kerbLife(b: ChunkBuilder, model: PlaceMesh): void {
  model({ name: "street/parking-meter/main", at: [27.1, .006, 26.12], rotation: [0, .91, 0] });
  model({ name: "street/metered-parking-sign/main", at: [27.51, .006, 26.21], rotation: [0, .17, 0] });
  model({ name: "prop/trashbag/main", at: [35.92, .005, 28.04], size: [.36, .38, .45], rotation: [0, 1.11, 0] });
  groundMark(model, "ground-stain", 38.34, .007, 26.19, 1.51, .60, -.11);
  groundMark(model, "concrete-crack", 34.72, .005, 15.58, 1.8, 1.1, 2.03);
  groundMark(model, "concrete-crack", 26.55, .005, 26.68, 1.4, .72, -.70);
  groundMark(model, "leaf-litter", 23.44, .006, 13.77, 1.11, .59, .42);

  // Soil and grit sit flush where the packed tree meets the old pavement.
  for (const [x, z, w, d, yaw] of [[26.86, 28.91, 1.08, 1.15, .02], [36.82, 14.36, 1.12, .76, -.04], [25.52, 15.98, 1.15, .79, .08]]) {
    if (!model({ name: "street/tree-pit/main", at: [x, -.049, z], size: [w, .053, d], rotation: [0, yaw, 0] })) {
      groundMark(model, "ground-stain", x, .006, z, w, d, yaw);
    }
    groundMark(model, "leaf-litter", x + .27, .009, z - .12, w + .67, d + .52, yaw + .27);
  }
  model({ name: "street/street-lamp-01/main", at: [53.98, .003, 24.94], rotation: [0, -Math.PI / 2, 0] });
  b.light(53.69, 3.70, 24.94, 14.2, .95, .77, .50, 91, 0, -.52, -.72, -.46, .47);

  // Faded paint connects the path graph across the north arm of the avenue.
  for (let stripe = 0; stripe < 10; stripe++) {
    const shade = 138 + stripe * 17 % 23;
    b.put(MESH.PLANE, M.CONCRETE, 41.04 + stripe * 1.31, -.147, 15.11 + stripe * .021,
      .43, 1, 1.95, rgb(shade + 9, shade + 7, shade), 0, .018, 0, 0, 0);
  }
  model({ name: "street/street-lamp-01/main", at: [40.04, .005, 14.95], rotation: [0, Math.PI / 2, 0],
    collision: { offset: [0, 0, 0], size: [.24, 2.1, .24] } });
  b.light(40.36, 3.70, 14.95, 12.5, 1, .74, .48, 79, 0, .42, -.61, .67, .65);
  b.light(40.36, 3.63, 14.95, 5.9, 1, .72, .48, 12);
  b.light(36.82, 2.86, 28.62, 7.7, 1, .53, .27, 27, 0, .46, -.74, -.49, .44);
  model({ name: "prop/slatted-bench/main", at: [39.46, .003, 15.94], rotation: [0, -2.95, 0], solid: true });
  model({ name: "street/kerb-inlet/main", at: [37.63, -.35, 25.53], rotation: [0, Math.PI, 0] });

  // Cinder Street runs nearly parallel to the afternoon light. Plant the
  // casters west of the open strip of road, close to the north kerb.
  model({ name: "plant/tree-small-02/main", at: [25.52, .004, 16.02], size: [4.85, 5.91, 5.12],
    rotation: [0, 1.12, 0], collision: { offset: [0, 0, 0], size: [.33, 2.2, .33] } });
}

export function yardLife(b: ChunkBuilder, model: PlaceMesh): void {
  b.put(MESH.PLANE, M.CONCRETE, 25.54, .001, 52.56, 18.71, 1, 12.42, rgb(118, 105, 91));
  for (const [x, z, width, depth, yaw] of [[27.78, 54.46, 3.61, 2.31, .11], [30.25, 54.14, 2.18, 2.94, -.16], [28.38, 52.81, 2.83, 1.29, -.065]]) {
    groundMark(model, "ground-stain", x, .008, z, width, depth, yaw);
    groundMark(model, "concrete-crack", x + .61, .009, z - .37, width * .71, depth * .43, yaw - .21);
  }
  for (const [x, z, yaw] of [[26.45, 56.94, .36], [33.38, 56.91, -.84], [32.93, 58.56, .12], [27.94, 58.46, -.29]]) {
    groundMark(model, "leaf-litter", x, .008, z, 1.45, .63, yaw);
    model({ name: "plant/weed-plant-02/main", at: [x, .005, z], size: [.82, .062, .24], rotation: [0, yaw, 0] });
  }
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
    b.put(MESH.CYLINDER, M.NEON, x, y, z, .036, .059, .036, rgb(217, 177, 104), .35);
  }
  b.light(29.11, 2.39, 57.23, 4.65, 1, .65, .27, 18);
}
