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
