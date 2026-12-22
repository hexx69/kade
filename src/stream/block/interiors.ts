import { MATERIAL as M, MESH } from "../../shared/contract.ts";
import { ChunkBuilder, Frame, rgb } from "../gen/builder.ts";
import type { Piece } from "./schema.ts";

type PlaceMesh = (piece: Piece) => boolean;

const steel = rgb(130, 124, 111);
const enamel = rgb(57, 71, 62);
const red = rgb(123, 45, 31);
const cream = rgb(156, 128, 91);

function glazing(b: ChunkBuilder, frame: Frame, u: number, y: number, span: number, height: number, depth = 0): void {
  // A single sheet avoids reflecting both sides of a thin box at grazing angles.
  b.put(MESH.PLANE, M.GLASS, frame.x(u, depth), y, frame.z(u, depth),
    span, 1, height, rgb(225, 235, 219), 0, frame.yaw, Math.PI / 2, 0, 0);
}

export function apartmentShell(b: ChunkBuilder, at: [number, number, number], size: [number, number, number]): void {
  const [x, y, z] = at, [width, height, depth] = size;
  // Glancing rays can pass behind the reveal of more than one bay. The shell stops those rays inside the building.
  b.put(MESH.BOX, M.CONCRETE, x, y + height / 2, z, width - .72, height - .3, depth - .72,
    rgb(34, 30, 26), 0, 0, 0, 0, 1);
}

export function apartmentWindow(b: ChunkBuilder, window: Piece, loaded: boolean, model: PlaceMesh): void {
  const [x, y, z] = window.at;
  const [width, height] = window.size!;
  const yaw = window.rotation?.[1] ?? 0;
  const room = new Frame(x, z, yaw);
  const key = Math.abs(Math.round(x * 11 + y * 17 + z * 37));
  const furnished = y <= 9.2 && x >= 0 && x <= 62 && z >= 10 && z <= 62 && key % 3 !== 1;
  const style = key % 5 < 2 ? "curtains" : "blinds";
  const interior = furnished && model({
    name: "facade/modular-urban-apartments-facade/window-room-" + style,
    at: [room.x(0, .34), y - .045, room.z(0, .34)],
    size: [width + .12, height + .09, .43],
    rotation: [0, yaw, 0],
  });
  // Pack frames already have transmissive glass. Close shallow rooms even when their trim or decor is unavailable.
  const back = interior ? .56 : .18;
  b.put(MESH.PLANE, M.CONCRETE, room.x(0, back), y + height / 2, room.z(0, back),
    width + .24, 1, height + .29, key % 3 === 0 ? rgb(54, 43, 33) : rgb(31, 31, 30),
    0, yaw, -Math.PI / 2, 0, 0);
  if (!loaded) glazing(b, room, 0, y + height / 2, width, height);
}

const storefront = {
  sill: .55,
  head: 2.84,
  top: 3.62,
};

function windowBand(b: ChunkBuilder, frame: Frame, from: number, to: number, bays: number, model: PlaceMesh): void {
  const span = to - from, centre = (from + to) / 2;
  const { sill, head, top } = storefront;
  b.fbox(frame, M.PAINTED_METAL, centre, sill / 2, -.065, span, sill, .17, enamel);
  b.fbox(frame, M.PAINTED_METAL, centre, (head + top) / 2, -.065, span, top - head, .17, enamel);
  const width = span / bays;
  for (let bay = 0; bay < bays; bay++) {
    const u = from + (bay + .5) * width;
    const loaded = model({
      name: "facade/second-shift/window-bay",
      at: [frame.x(u, .019), sill - .235, frame.z(u, .019)],
      size: [width + .008, head - sill + .28, .16],
      rotation: [0, frame.yaw + Math.PI, 0],
    });
    if (loaded) continue;
    b.fbox(frame, M.METAL, u, sill, .02, width, .055, .26, steel);
    b.fbox(frame, M.METAL, u, head, .02, width, .075, .26, steel);
    b.fbox(frame, M.METAL, u, 2.51, .019, width, .027, .091, steel);
    b.fbox(frame, M.METAL, u - width / 2, (sill + head) / 2, .015, .055, head - sill, .11, steel);
    b.fbox(frame, M.METAL, u + width / 2, (sill + head) / 2, .015, .055, head - sill, .11, steel);
    glazing(b, frame, u, (sill + head) / 2, width, head - sill, -.013);
  }
  b.colBox(frame.x(centre, -.06), top / 2, frame.z(centre, -.06), span / 2, top / 2, .1, frame.yaw);
}

function cornerDoor(b: ChunkBuilder, frame: Frame, left: number, right: number, model: PlaceMesh): void {
  const width = right - left;
  const centre = (left + right) / 2;
  b.fbox(frame, M.PAINTED_METAL, centre, 3.06, -.075, width, 1.12, .16, enamel);
  if (model({
    name: "facade/second-shift/corner-entry",
    at: [frame.x(centre, .004), .012, frame.z(centre, .004)],
    size: [width, 2.52, .24],
    rotation: [0, frame.yaw + Math.PI, 0],
  })) {
    b.colBox(frame.x(centre, 0), 1.25, frame.z(centre, 0), width / 2, 1.25, .12, frame.yaw);
    return;
  }
  for (const u of [left, right]) b.fbox(frame, M.METAL, u, 1.27, .02, .075, 2.54, .115, steel);
  b.fbox(frame, M.METAL, centre, 2.51, 0, width, .065, .128, steel);
  b.fbox(frame, M.METAL, centre, .024, .03, width, .045, .2, steel);
  // One leaf is staged open into the shop. The other way in stays wide enough for a capsule.
  const leaf = new Frame(frame.x(left, 0), frame.z(left, 0), frame.yaw + 1.42);
  const panel = width - .10;
  b.fbox(leaf, M.PAINTED_METAL, panel / 2, .27, 0, panel, .54, .069, enamel);
  glazing(b, leaf, panel / 2, 1.44, panel, 1.79);
  b.fbox(leaf, M.METAL, panel / 2, 2.36, 0, panel, .078, .08, steel);
  b.fbox(leaf, M.METAL, panel / 2, .54, 0, panel, .045, .069, steel);
  b.fbox(leaf, M.METAL, panel - .03, 1.25, 0, .06, 2.39, .075, steel);
  b.fbox(leaf, M.METAL, panel - .13, 1.06, .06, .047, .26, .051, steel);
}

function canopy(b: ChunkBuilder, frame: Frame, span: number, project: number, model: PlaceMesh): void {
  const bays = Math.ceil(span / 3.6);
  const bay = span / bays;
  for (let i = 0; i < bays; i++) {
    const u = (i + .5) * bay - span / 2;
    const loaded = model({
      name: "facade/second-shift/awning",
      at: [frame.x(u, project / 2), 2.70, frame.z(u, project / 2)],
      size: [bay - .012, .54, project],
      rotation: [0, frame.yaw + Math.PI, 0],
    });
    if (loaded) continue;
    b.fbox(frame, M.CLOTH, u, 3.07, project / 2, bay, .034, project + .04, red, 0, 0, .34);
    b.fbox(frame, M.CLOTH, u, 2.77, project - .02, bay, .21, .032, red);
    b.fbox(frame, M.METAL, u, 2.87, project - .02, bay, .037, .037, steel);
  }
}

export function dinerStorefront(b: ChunkBuilder, model: PlaceMesh): void {
  const front = new Frame(25.55, 30.93, Math.PI);
  const side = new Frame(34.99, 33.79, Math.PI / 2);
  windowBand(b, front, -7.08, 9.44, 6, model);
  windowBand(b, front, -9.44, -8.70, 1, model);
  cornerDoor(b, front, -8.70, -7.08, model);
  windowBand(b, side, -2.875, 2.875, 2, model);
  canopy(b, front, 18.95, 1.31, model);
  canopy(b, side, 5.81, 1.23, model);

  // The return glass faces the service entrance. A kitchen wall cuts off cross-views to the yard.
  b.box(M.CONCRETE, 25.55, 1.81, 41.98, 18.6, 3.61, .13, rgb(83, 67, 51));
  b.box(M.CONCRETE, 24.8, 1.68, 38.55, 12.7, 3.32, .16, rgb(98, 80, 62));
  b.box(M.CONCRETE, 21.14, 1.81, 36.62, .13, 3.6, 3.85, rgb(66, 53, 44));

  // The patrons' seated clips put their shoes level with the counter foot rail.
  const rail = new Frame(26.55, 33.77, 0);
  b.fcylU(rail, M.METAL, 0, .276, 0, .052, 6.45, steel);
  for (const offset of [-2.83, -1.07, 1.04, 2.87]) {
    b.fcylV(rail, M.METAL, offset, .25, -.11, .031, .23, steel);
  }

  // Fit out the back counter above the window sill. The painted brick stays visible between the shelves.
  for (const x of [22.44, 25.44, 28.44, 31.44]) model({
    name: "facade/modular-urban-apartments-facade/wall-standard-standard-01",
    variant: "cream-brick",
    at: [x, .12, 38.36],
    size: [3.01, 3.12, .08],
  });
  b.box(M.PAINTED_METAL, 27.63, .43, 37.82, 7.33, .84, .58, enamel);
  b.box(M.METAL, 27.63, .87, 37.77, 7.39, .043, .69, steel);
  for (const height of [1.59, 2.16]) {
    b.box(M.PAINTED_METAL, 27.8, height, 38.06, 6.56, .062, .49, enamel);
    b.box(M.METAL, 27.8, height + .026, 37.8, 6.56, .035, .02, steel);
  }
  for (const [x, y, yaw] of [[25.1, 1.63, .17], [27.01, 1.63, -.11], [28.05, 2.2, .12], [30.6, 1.63, -.21]]) {
    model({ name: "prop/cardboard-box-01/main", at: [x, y, 37.96], rotation: [0, yaw, 0],
      size: [.29, .24, .22], tint: [138, 119, 94] });
  }
  for (const [x, y] of [[25.77, 2.2], [26.19, 2.2], [29.66, 1.63], [30.1, .9]]) {
    model({ name: "prop/cardboard-box-01/main", at: [x, y, 37.97] });
  }
  model({ name: "prop/diner-coffee-machine/main", at: [28.91, .895, 37.69], rotation: [0, Math.PI, 0] });
  model({ name: "prop/diner-menu-board/main", at: [26.59, .895, 37.84], rotation: [0, .11, 0] });
  for (const [x, y, z, yaw] of [
    [29.37, .895, 37.65, -.31], [29.49, .895, 37.78, 1.09],
    [24.94, 1.194, 33.53, .33], [28.25, 1.194, 33.24, -1.38],
  ]) model({ name: "prop/diner-coffee-cup/main", at: [x, y, z], rotation: [0, yaw, 0] });
  model({ name: "prop/diner-napkin-holder/main", at: [26.99, 1.191, 33.34] });
  model({ name: "prop/diner-pie-stand/main", at: [25.57, 1.191, 33.29], rotation: [0, -.23, 0] });
  b.light(27.41, 2.78, 36.5, 5.3, 1, .68, .42, 28, 0, 0, -.36, .933, .61);

  for (const [x, z] of [[22.0, 32.33], [25.0, 33.05], [28.7, 33.05], [33.17, 32.55]]) {
    const warmPendant = model({ name: "prop/diner-pendant-warm/main", at: [x, 2.28, z] });
    if (warmPendant) b.cable(x, 2.69, z, x, 3.61, z, 0, 1, .013, enamel);
    else if (model({ name: "prop/diner-pendant/main", at: [x, 2.28, z] })) {
      b.sph(M.NEON, x, 2.28, z, .13, rgb(210, 158, 89), 1.1);
    }
    b.light(x, 2.26, z, 5.8, 1, .68, .41, 30, 0, 0, -1, 0, .32);
    b.light(x, 2.17, z, 3.3, 1, .72, .51, 7.5);
  }
  // Low-profile valance light, kept under the canopy so the sign has a warm edge in daylight.
  b.fbox(front, M.NEON, 0, 3.31, .089, 18.75, .031, .03, cream, .95);
  b.fbox(side, M.NEON, 0, 3.31, .087, 5.68, .031, .03, cream, .95);
}
