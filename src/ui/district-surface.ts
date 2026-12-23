import type { DistrictData, DistrictPoint } from "./district.ts";
import type { CityLayout, MapPoint } from "./map.ts";
import type { HarborData, HarborPoint } from "../world/harbor-data.ts";
import { harborBridges } from "../world/harbor-landmarks.ts";

export type Ring = readonly HarborPoint[];
export interface DistrictSurface {
  readonly name: string;
  readonly bounds: readonly [number, number, number, number];
  readonly land: Ring;
  readonly streets: readonly { rings: readonly Ring[]; colour: string }[];
  readonly lines: readonly Ring[];
  readonly decks?: readonly { ring: Ring; height: number }[];
  readonly buildings: readonly { rings: readonly Ring[]; height: number; base?: number }[];
  readonly labels: readonly { x: number; z: number; name: string }[];
  readonly points: readonly DistrictPoint[];
}
export interface WalkNetwork {
  snap(point: MapPoint): MapPoint | undefined;
  streetAt(point: MapPoint): string;
  route(start: MapPoint, end: MapPoint): readonly MapPoint[];
}

const rectangle = (x0: number, z0: number, x1: number, z1: number): Ring =>
  [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export function harborSurface(data: HarborData): DistrictSurface {
  return {
    name: "Water Street · Brooklyn",
    bounds: data.bounds,
    land: data.land,
    streets: data.roads.map(road => ({ rings: road.rings, colour: "#303944" })),
    lines: data.links.map(link => link.points),
    decks: harborBridges.map(bridge => {
      const a = Math.sin(bridge.yaw), b = Math.cos(bridge.yaw);
      const p = (distance: number, offset: number): HarborPoint =>
        [bridge.x + distance * a + offset * b, bridge.z + distance * b - offset * a];
      return { height: bridge.deck, ring: [
        p(-108, -bridge.width / 2), p(175, -bridge.width / 2),
        p(175, bridge.width / 2), p(-108, bridge.width / 2),
      ] };
    }),
    buildings: data.buildings.map(building => ({ rings: building.rings, height: building.height ?? 15 })),
    labels: [{ x: 414, z: 137, name: "EAST RIVER" }, { x: 476, z: 317, name: "WATER STREET" }],
    points: data.pois.map(poi => ({ ...poi, label: poi.name, kind: "landmark" })),
  };
}

interface Placement {
  x: number;
  y: number;
  z: number;
  ry: number;
  scale: number;
  piece: { box: { min: { x: number; z: number }; max: { x: number; z: number } } };
}
interface StoryCity {
  lay: CityLayout;
  kit: { placed: Map<string, Placement[]>; houses: Record<string, { height: number }> };
  city: { shops: readonly { house: string; x: number; z: number }[] };
  player: { home: readonly number[] };
}

export function storySurface(lay: CityLayout, data: DistrictData): DistrictSurface {
  // Story already exposes the assembled world. Read the placed kit rather than
  // trying to reconstruct the seeded street generator or the variation in asset sizes.
  const world = (globalThis as typeof globalThis & { world?: StoryCity }).world;
  const live = world?.lay === lay ? world : undefined;
  const land = rectangle(-lay.W / 2 - 30, -lay.D / 2 - 27, lay.W / 2 + 30, lay.D / 2 + 13);
  const bounds = [-lay.W / 2 - 30, -lay.D / 2 - 27, lay.W / 2 + 30, lay.D / 2 + 63] as const;
  const buildings: DistrictSurface["buildings"][number][] = [];
  if (live) for (const [name, placements] of live.kit.placed) {
    const house = live.kit.houses[name];
    if (!house) continue;
    for (const { x, y, z, ry, scale, piece } of placements) {
      if (x < bounds[0] || x > bounds[2] || z < bounds[1] || z > lay.D / 2 + 13) continue;
      const { min, max } = piece.box;
      const c = Math.cos(ry), s = Math.sin(ry);
      const ring = rectangle(min.x, min.z, max.x, max.z).map(([u, v]): HarborPoint =>
        [x + (u * c + v * s) * scale, z + (v * c - u * s) * scale]);
      buildings.push({ rings: [ring], height: house.height * scale, base: y });
    }
  }
  if (!buildings.length) for (const building of data.buildings ?? []) {
    buildings.push({ rings: [rectangle(building.x0, building.z0, building.x1, building.z1)], height: 0 });
  }
  const streets: DistrictSurface["streets"][number][] = [
    { rings: [rectangle(-lay.W / 2, -lay.D / 2, lay.W / 2, lay.D / 2)], colour: "#303944" },
    ...lay.blocks.map(block => ({
      rings: [rectangle(block.x0, block.z0, block.x1, block.z1)],
      colour: block.kind === "P" ? "#283e36" : "#222a32",
    })),
  ];
  for (const block of lay.blocks) if (block.kind === "P") {
    const x = (block.x0 + block.x1) / 2 + 4, z = (block.z0 + block.z1) / 2 + 1;
    streets.push({ colour: "#142b38", rings: [Array.from({ length: 40 }, (_, i): HarborPoint => {
      const angle = i * Math.PI / 20;
      const radius = 1 + .16 * Math.sin(2 * angle + 1) + .09 * Math.sin(3 * angle + 4) + .05 * Math.sin(5 * angle);
      return [x + Math.cos(angle) * 25 * radius, z + Math.sin(angle) * 13.5 * radius];
    })] });
  }
  const points: DistrictPoint[] = [...(data.points ?? [])];
  if (!points.length && live) {
    const garage = lay.blocks.find((block): block is CityLayout["blocks"][number] & {
      yard: { x0: number; x1: number; z0: number; z1: number };
    } => block.kind === "G" && "yard" in block)?.yard;
    const [homeX, , homeZ] = live.player.home;
    points.push({ id: "garage", label: "Garage", kind: "garage",
      x: garage ? (garage.x0 + garage.x1) / 2 : homeX, z: garage ? garage.z1 : homeZ });
    const shops = new Map<string, StoryCity["city"]["shops"][number]>();
    const distance = (shop: MapPoint) => Math.hypot(shop.x - homeX, shop.z - homeZ);
    for (const shop of live.city.shops) {
      const existing = shops.get(shop.house);
      if (!existing || distance(shop) < distance(existing)) shops.set(shop.house, shop);
    }
    for (const shop of shops.values()) {
      const label = shop.house.split(/[-_]/).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
      points.push({ id: shop.house, label, kind: "shop", x: shop.x, z: shop.z });
    }
  }
  if (data.ownCar) points.push(data.ownCar);
  const eastWest = data.streets?.eastWest ?? ["Pike Street", "Tallow Street", "Waterfront Drive"];
  const labels = lay.Z.map((z, i) => ({ x: -lay.W / 2 + 38, z, name: eastWest[i] ?? "" }));
  labels.push({ x: lay.W / 4, z: lay.D / 2 + 38, name: "EAST RIVER" });
  return { name: "New York Harbor", bounds, land, streets, lines: [], buildings, labels, points };
}

export function harborNetwork(links: HarborData["links"]): WalkNetwork {
  const nodes: { point: MapPoint; connected: { to: number; metres: number }[] }[] = [];
  const ids = new Map<string, number>();
  const edges: { a: number; b: number; metres: number; street: string }[] = [];
  function node([x, z]: HarborPoint) {
    const key = x + "," + z;
    const existing = ids.get(key);
    if (existing !== undefined) return existing;
    const id = nodes.length;
    ids.set(key, id);
    nodes.push({ point: { x, z }, connected: [] });
    return id;
  }
  for (const { points, name } of links) for (let i = 1; i < points.length; i++) {
    const a = node(points[i - 1]), b = node(points[i]);
    if (a === b) continue;
    const metres = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    edges.push({ a, b, metres, street: name });
    nodes[a].connected.push({ to: b, metres });
    nodes[b].connected.push({ to: a, metres });
  }
  function snap(point: MapPoint) {
    let best = Infinity, match: (typeof edges[number] & { point: MapPoint; t: number }) | undefined;
    for (const edge of edges) {
      const { a, b, metres } = edge, start = nodes[a].point, end = nodes[b].point;
      const dx = end.x - start.x, dz = end.z - start.z;
      const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / (metres * metres)));
      const x = start.x + dx * t, z = start.z + dz * t;
      const distance = (x - point.x) ** 2 + (z - point.z) ** 2;
      if (distance < best) { best = distance; match = { ...edge, point: { x, z }, t }; }
    }
    return match;
  }
  const names: Record<string, string> = {
    "WASHINGTON ST": "Washington Street", "WATER ST": "Water Street",
    "OLD FULTON ST": "Old Fulton Street", "FURMAN ST": "Furman Street",
    "FRONT ST": "Front Street", "MAIN ST": "Main Street", "DOCK ST": "Dock Street",
    "OLD DOCK ST": "Old Dock Street", "NEW DOCK ST": "New Dock Street", "PLYMOUTH ST": "Plymouth Street",
    "BROOKLYN BRIDGE PARK GREENWAY": "Brooklyn Bridge Park", "PEDESTRIAN AND BIKE PATH LINK": "Fulton Ferry landing",
  };
  return {
    streetAt: point => names[snap(point)?.street ?? ""] ?? "DUMBO · Brooklyn",
    snap: point => snap(point)?.point,
    route(start, end) {
      const from = snap(start), to = snap(end);
      if (!from || !to) return [];
      if (from.a === to.a && from.b === to.b) return [from.point, to.point];
      const costs = nodes.map(() => Infinity);
      const previous = nodes.map(() => -1);
      const visited = nodes.map(() => false);
      costs[from.a] = from.t * from.metres;
      costs[from.b] = (1 - from.t) * from.metres;
      for (;;) {
        let next = -1, best = Infinity;
        for (let i = 0; i < nodes.length; i++) if (!visited[i] && costs[i] < best) { next = i; best = costs[i]; }
        if (next === -1 || visited[to.a] && visited[to.b]) break;
        visited[next] = true;
        for (const edge of nodes[next].connected) {
          const cost = best + edge.metres;
          if (cost < costs[edge.to]) { costs[edge.to] = cost; previous[edge.to] = next; }
        }
      }
      const a = costs[to.a] + to.t * to.metres, b = costs[to.b] + (1 - to.t) * to.metres;
      if (!Number.isFinite(Math.min(a, b))) return [];
      const path = [to.point];
      for (let at = a <= b ? to.a : to.b; at !== -1; at = previous[at]) path.push(nodes[at].point);
      path.push(from.point);
      return path.reverse();
    },
  };
}
