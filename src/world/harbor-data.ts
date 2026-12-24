/** Offline NYC-derived geometry in local metres, +x east, +z south. */
export type HarborPoint = [number, number];
export interface HarborPolygon { id: string; rings: HarborPoint[][]; height?: number | null; ground?: number | null }
export interface HarborLink { id: string; name: string; points: HarborPoint[]; kind: string; levels: string[] }
export interface HarborData {
  bounds: [number, number, number, number]; spawn: { x: number; z: number; heading: number };
  pois: { id: string; name: string; x: number; z: number }[];
  land: HarborPoint[];
  buildings: HarborPolygon[]; roads: HarborPolygon[]; shore: HarborPoint[][]; links: HarborLink[];
}

/** Drop polygon seams across public links so a mapped crossing stays open on foot. */
export function harborCrossesLink(links: HarborData["links"], [ax, az]: HarborPoint, [bx, bz]: HarborPoint): boolean {
  const dx = bx - ax, dz = bz - az;
  const length = Math.hypot(dx, dz);
  if (!length) return false;
  for (const { points } of links) for (let i = 1; i < points.length; i++) {
    const [px, pz] = points[i - 1], [qx, qz] = points[i];
    const before = (px - ax) * dz - (pz - az) * dx, after = (qx - ax) * dz - (qz - az) * dx;
    if (before * after > 0 || before === after) continue;
    const t = before / (before - after);
    const along = ((px + (qx - px) * t - ax) * dx + (pz + (qz - pz) * t - az) * dz) / length;
    // A crossing at a shared endpoint needs clearance on both kerb pieces.
    if (along >= -.75 && along <= length + .75) return true;
  }
  return false;
}

/** Pave the surveyed links without moving the walk network or its waypoints. */
export function harborPromenade(links: HarborData["links"]): HarborPoint[] | undefined {
  const west = links.find(link => link.id === "174065")?.points;
  const east = links.find(link => link.id === "174066")?.points;
  const join = west?.at(-1);
  if (!west || !east || !join || join[0] !== east[0]?.[0] || join[1] !== east[0]?.[1]) return;
  const points = [...west, ...east.slice(1)];
  const edge = (offset: number) => points.map(([x, z], i): HarborPoint => {
    const [ax, az] = points[Math.max(0, i - 1)];
    const [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(bx - ax, bz - az);
    return length ? [x - (bz - az) * offset / length, z + (bx - ax) * offset / length] : [x, z];
  });
  return [...edge(2.45), ...edge(-2.45).reverse()];
}

export async function loadHarborData(): Promise<HarborData> {
  const response = await fetch('/harbor/district.json');
  if (!response.ok) throw new Error(`Harbor data: ${response.status}`);
  return response.json() as Promise<HarborData>;
}
