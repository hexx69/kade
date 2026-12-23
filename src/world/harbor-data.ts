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
export async function loadHarborData(): Promise<HarborData> {
  const response = await fetch('/harbor/district.json');
  if (!response.ok) throw new Error(`Harbor data: ${response.status}`);
  return response.json() as Promise<HarborData>;
}
