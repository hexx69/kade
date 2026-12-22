import { MATERIAL, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import type { Piece } from "./schema.ts";

const brick = "facade/modular-urban-apartments-facade/";

export function closeStreetHorizon(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  // Extend the road under the far blocks and the masked fence openings. A shallow
  // setback leaves a kerb at the edge of each existing pavement.
  b.put(MESH.PLANE, MATERIAL.ASPHALT, 32, -.155, 32, 153, 1, 148, rgb(86, 80, 69), 0, 0, 0, 0, 0);
  b.put(MESH.PLANE, MATERIAL.PAVEMENT, 57.1, -.012, -7.95, 7.4, 1, 16, rgb(108, 102, 91), 0, 0, 0, 0, 0);
  b.put(MESH.PLANE, MATERIAL.PAVEMENT, 37.29, -.012, -7.7, 4.53, 1, 15.5, rgb(102, 96, 86), 0, 0, 0, 0, 0);
  b.put(MESH.PLANE, MATERIAL.PAVEMENT, 71, -.012, 30.5, 10, 1, 10.9, rgb(107, 101, 89), 0, 0, 0, 0, 0);
  b.put(MESH.PLANE, MATERIAL.PAVEMENT, 70.5, -.012, 11.25, 10.5, 1, 10.35, rgb(111, 103, 89), 0, 0, 0, 0, 0);

  // Staggered roofs let each avenue terminate behind another address. The packed
  // solid bays share the street's atlas and need no window glazing.
  for (const [startX, startZ, yaw, bays, storeys, variant] of [
    [30, -19, 0, 17, 4, "cream-brick"],
    [56, -7, -Math.PI / 2, 4, 3, "red-brick-variation"],
    [76, -19, -Math.PI / 2, 31, 4, "red-brick-variation"],
    [65, 37.9, -Math.PI / 2, 5, 3, "cream-brick"],
    [77.8, 72, Math.PI, 31, 3, "red-brick-variation"],
    [-12, 73, Math.PI / 2, 31, 4, "red-brick-variation"],
    [-13, -18, 0, 15, 4, "red-brick-variation"],
  ] as const) {
    const frame = new Frame(startX, startZ, yaw);
    const facing = yaw + Math.PI;
    for (let bay = 0; bay < bays; bay++) {
      const offset = (bay + .5) * 3;
      const x = frame.x(offset, 0), z = frame.z(offset, 0);
      const height = storeys * 3 - (bay % 6 >= 4 ? 3 : 0);
      model({ name: brick + "wall-standard-standard-01", at: [x, -.17, z], size: [3.03, height, .17],
        rotation: [0, facing, 0], variant, tint: bay % 6 < 2 ? [161, 153, 141] : [133, 127, 119] });
      model({ name: brick + "crown-standard-standard-01", at: [x, height - .39, z],
        size: [3.04, .28, .34], rotation: [0, yaw, 0], tint: [132, 125, 114] });
    }
  }

  // Garage forecourt across the crossing. Leave the existing pedestrian line clear.
  model({ name: "vehicle/covered-car/main", at: [52.28, -.15, 10.36], size: [1.79, 1.41, 4.38],
    rotation: [0, .12, 0], tint: [129, 133, 126], solid: true });
  model({ name: "street/street-lamp-01/main", at: [56.14, .003, 12.65], rotation: [0, -Math.PI / 2, 0] });
  b.light(55.88, 3.69, 12.65, 9, .96, .77, .52, 42, 0, -.48, -.84, -.25, .54);
}

export function backWestSkyline(b: ChunkBuilder, pieces: readonly Piece[]): void {
  // The late sun crosses the west skyline before reaching the east crossing.
  // These buildings are single elevations; close the window apertures from inside.
  const bays = new Map<string, { x: number; z: number; span: number; top: number }>();
  for (const piece of pieces) {
    const [x, y, z] = piece.at;
    if ((x !== -18 && x !== -28) || !piece.name.includes("/wall-") || !piece.size) continue;
    const [span, height] = piece.size;
    const key = x + "/" + z;
    const top = Math.max(bays.get(key)?.top ?? 0, y + height);
    bays.set(key, { x, z, span, top });
  }
  for (const { x, z, span, top } of bays.values()) {
    b.put(MESH.BOX, MATERIAL.BRICK, x - .39, (top - .22) / 2, z, span + .025, top + .12, .22,
      rgb(87, 75, 66), 0, -Math.PI / 2, 0, 0, 1);
  }
}

export function eastCrossing(b: ChunkBuilder, model: (piece: Piece) => boolean): void {
  const wall = new Frame(75.90, 19.95, -Math.PI / 2);
  const paint = MATERIAL.PAINTED_METAL;
  const rust = rgb(215, 102, 57), cream = rgb(249, 226, 170), teal = rgb(88, 157, 134);
  const base = rgb(67, 80, 83);
  // Neighbourhood mural, painted by the bus stop. The line bends around
  // a sunset over the old bridge and leaves the loading address separate.
  b.fbox(wall, paint, 0, 2.52, 0, 9.15, 3.64, .012, base);
  b.fcylV(wall, paint, -2.91, 2.81, .013, 1.91, .016, rust);
  for (const [u, y, width, roll] of [[-3.07, 1.63, 2.35, .32], [-1.14, 2.02, 2.02, .04],
    [.65, 1.82, 1.70, -.26], [2.17, 1.67, 1.52, .09], [3.39, 1.88, 1.03, .32]]) {
    b.fbox(wall, paint, u, y, .016, width, .09, .014, cream, 0, 0, 0, roll);
    b.fbox(wall, paint, u, y - .28, .016, width, .12, .014, teal, 0, 0, 0, roll);
  }
  b.ftext(wall, "KEEP THE", 1.08, 3.23, .026, .48, cream, 0, .026, paint);
  b.ftext(wall, "LIGHT ON", 1.08, 2.63, .026, .58, cream, 0, .028, paint);
  for (const [z, y, span] of [[16.19, .72, 1.21], [23.74, .83, .87]]) model({
    name: "decal/masonry-grime-large", at: [75.874, y, z], size: [span, 1.06, .014], rotation: [0, Math.PI / 2, 0],
  });

  const loading = new Frame(75.88, 26.79, -Math.PI / 2);
  model({ name: "facade/rollershutter-door/main", at: [75.79, .38, 26.79], size: [3.12, 3.06, .16],
    rotation: [0, Math.PI / 2, 0], tint: [151, 157, 138] });
  b.put(MESH.WEDGE, MATERIAL.CONCRETE, 74.55, .115, 26.79, 3.18, .51, 2.46, cream, 0, loading.yaw, 0, 0, 0);
  b.ftext(loading, "RECEIVING", 0, 3.74, .15, .29, cream, 0, .015, paint);
  model({ name: "prop/diner-pendant/main", at: [75.45, 4.23, 26.79], size: [.24, .33, .24],
    tint: [147, 129, 104] });
  b.light(75.2, 4.28, 26.79, 9.7, 1, .72, .45, 33, 0, -.32, -.93, -.18, .57);
  const billboard = new Frame(75.65, 30.65, -Math.PI / 2);
  for (const u of [-1.7, 1.7]) b.fbox(billboard, MATERIAL.METAL, u, 9.57, -.15, .095, 1.38, .10, base);
  b.fbox(billboard, paint, 0, 10.25, 0, 4.6, 1.38, .10, rgb(96, 99, 87));
  b.ftext(billboard, "ODD HOURS", 0, 10.47, .068, .38, rgb(36, 34, 29), 0, .026, paint);
  b.ftext(billboard, "STORAGE", 0, 10.02, .068, .29, rgb(36, 34, 29), 0, .021, paint);

  model({ name: "vehicle/1970s-sedan", aliases: ["vehicle/covered-car/main"], at: [67.35, -.15, 18.54],
    rotation: [0, .28, 0], tint: [124, 143, 132] });
  model({ name: "vehicle/covered-car/main", at: [69.53, -.15, 24.25], rotation: [0, -.12, 0],
    tint: [164, 146, 123] });
  const stop = new Frame(62.68, 26.44, -Math.PI / 2);
  b.fcyl(stop, MATERIAL.METAL, 0, 1.35, 0, .052, 2.7, base);
  b.fbox(stop, paint, 0, 2.51, .02, .60, .46, .036, teal);
  b.ftext(stop, "BUS", 0, 2.52, .044, .19, cream, 0, .016, paint);
  model({ name: "prop/slatted-bench/main", at: [62.83, .004, 27.62], rotation: [0, 0, 0] });

  for (const [x, z, yaw, direction] of [[59.25, 25.97, -Math.PI / 2, -.54], [38.44, 7.71, Math.PI / 2, .54]]) {
    model({ name: "street/street-lamp-01/main", at: [x, .005, z], rotation: [0, yaw, 0] });
    b.light(x + direction * .62, 3.73, z, 12.2, 1, .76, .48, 79, 0, direction, -.84, 0, .54);
  }
  const shop = new Frame(59.15, 10.3, -Math.PI / 2);
  b.fbox(shop, paint, 0, 2.68, .06, 2.04, .38, .07, base);
  b.ftext(shop, "ODD HOURS", 0, 2.68, .102, .22, rgb(223, 165, 106), .62, .014, MATERIAL.NEON);
  b.light(58.93, 2.51, 10.3, 4.8, 1, .58, .31, 13, 0, -.64, -.77, 0, .59);

  for (const [x, z, y, yaw] of [[42.75, -4, 4.45, Math.PI], [48.75, -5.09, 7.46, Math.PI],
    [59.12, 6.1, 4.09, Math.PI / 2], [59.12, 8.85, 6.9, Math.PI / 2]]) {
    b.put(MESH.PLANE, MATERIAL.NEON, x, y, z, .58, 1, .89, rgb(204, 169, 108), .28, yaw, -Math.PI / 2, 0, 0);
  }
}
