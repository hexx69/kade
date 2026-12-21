import { CHUNK_SIZE } from "../../shared/contract.ts";
import type { CatalogMesh } from "../../shared/contract.ts";
import type { PlannedMesh } from "./schema.ts";

export type Exhibit = PlannedMesh & { id?: number };
export function exhibitList(planned: PlannedMesh[], catalog: CatalogMesh[]): Exhibit[] {
  const exhibits = new Map<string, Exhibit>();
  for (const model of planned) exhibits.set(model.name, model);
  for (const model of catalog) exhibits.set(model.name, model);
  return Array.from(exhibits.values()).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

export const EXHIBITS_PER_CHUNK = 3;
export function exhibitX(index: number): number {
  return Math.floor(index / EXHIBITS_PER_CHUNK) * CHUNK_SIZE + 10 + index % EXHIBITS_PER_CHUNK * 21;
}

