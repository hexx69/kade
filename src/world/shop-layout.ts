interface ShopShell {
  width: number;
  kind: string;
  shop: string;
  room?: { bounds: readonly number[] };
  doors: readonly { kind: string; position: readonly [number, number, number] }[];
}

type Fixture = readonly [x: number, z: number, width: number, depth: number, height: number];

// The shipped grocery's island fills the aisle between the front wall and checkout.
// Its materials are batched with the rest of the room, so trim only this volume.
export const groceryIsland = { left: -.74, right: 1.77, back: -2.04, front: -1.04, height: 1.45 };

/** Building-local coordinates shared by the shell, the counter and sale reach. */
export function shopLayout(house: ShopShell) {
  const door = house.doors.findIndex(d => d.kind === "shop");
  if (door < 0) return;
  const [entryX, , entryZ] = house.doors[door].position;
  const left = house.room?.bounds[0] ?? -house.width / 2 + .30;
  const right = house.room?.bounds[1] ?? house.width / 2 - (house.kind === "commercial" || house.kind === "corner" ? .32 : 1.91);
  const depth = house.room?.bounds[3] ?? (house.kind === "corner" ? 3.5 : right - left > 7 ? 3.42 : 3.17);
  const height = house.room?.bounds[4] ?? 2.4;
  const center = (left + right) / 2;
  const fixtures: Fixture[] = [];
  let counter: Fixture;
  let display: Fixture | undefined;
  let buildCounter = true;
  switch (house.shop) {
    case "deli":
      counter = [center - .62, -1.96, 2.18, .65, 1.05];
      fixtures.push([-1.42,-2.97,3.63,.36,2.16], [left+.22,-1.38,.40,1.62,2.15],
        [right-.34,-1.19,.66,1.32,2.15], [right-.15,-2.46,.29,1.14,2.15]);
      display = [right - 1.40, -1.70, 1.10, .40, .87];
      break;
    case "bar":
      counter = [center, -1.98, 4.08, .69, 1.1];
      buildCounter = false;
      break;
    case "hardware":
      counter = [left + 1.05, -depth + .99, 1.55, .58, 1.04];
      fixtures.push([center - .675, -depth + .57, 2.75, .68, 2.25], [center, -1.12, 1.31, .57, .8]);
      display = [right - 1.23, -depth + .30, 1.78, .55, 1.82];
      break;
    default: {
      const x = entryX < center ? right - 1.05 : left + 1.05;
      counter = [x, -depth + .52, 1.55, .58, 1.04];
      if (house.shop === "bookshop" || house.shop === "bakery") {
        // The display shelves share the rear wall, with the service counter alongside.
        fixtures.push([center - .675, -depth + .57, 2.75, .68, 2.25]);
      }
      if (house.shop === "laundry") fixtures.push([center, -depth + .44, 3.7, .66, 1.1]);
    }
  }
  if (display) fixtures.push(display);
  fixtures.push(counter);
  const [cx, cz, , cd] = counter;
  const service = [cx, .07, cz + cd / 2 + .47] as const;
  const clerk = [cx, .07, house.shop === "deli" ? -2.54 : (cz - cd / 2 - depth) / 2] as const;
  return { door, entryX, entryZ, left, right, depth, height, fixtures, counter, display, buildCounter, service, clerk };
}
