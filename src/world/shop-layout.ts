interface ShopShell {
  width: number;
  kind: string;
  shop: string;
  room?: { bounds: readonly number[] };
  doors: readonly { kind: string; position: readonly [number, number, number] }[];
}

type Fixture = readonly [x: number, z: number, width: number, depth: number, height: number];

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
  let buildCounter = true;
  switch (house.shop) {
    case "deli":
      counter = [center - .62, -depth + .94, 2.18, .73, 1.44];
      fixtures.push([right - .8, -depth + .29, 1.28, .42, 1.9]);
      buildCounter = false;
      break;
    case "bar":
      counter = [center, -1.98, 4.08, .69, 1.1];
      buildCounter = false;
      break;
    default: {
      const x = entryX < center ? right - 1.05 : left + 1.05;
      counter = [x, -depth + .52, 1.55, .58, 1.04];
      if (["hardware", "bookshop", "bakery"].includes(house.shop)) {
        // The display shelves share the rear wall, with the service counter alongside.
        fixtures.push([center - .675, -depth + .57, 2.75, .68, 2.25]);
        if (house.shop === "hardware") fixtures.push([center, -1.12, 1.31, .57, .8]);
      }
      if (house.shop === "laundry") fixtures.push([center, -depth + .44, 3.7, .66, 1.1]);
    }
  }
  fixtures.push(counter);
  const [cx, cz, , cd] = counter;
  const service = [cx, .07, cz + cd / 2 + .47] as const;
  return { door, entryX, entryZ, left, right, depth, height, fixtures, counter, buildCounter, service };
}
