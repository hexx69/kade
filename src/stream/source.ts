// Where chunks come from. Today they are generated; later an artist-built or pre-baked chunk can arrive from a fetched
// pack through the same interface, and nothing else in the stream worker changes.
import { MESH_ASSET_BASE } from "../shared/contract.ts";
import type { CatalogMesh, WorldChunk } from "../shared/contract.ts";
import { generateChunk } from "./gen/city.ts";
import { computeSpawn } from "./spawn.ts";

export interface ChunkSource {
  /** May be synchronous (generator) or asynchronous (fetch + decode). Returned buffers are owned by the caller. */
  load(cx: number, cz: number): WorldChunk | Promise<WorldChunk>;
  /** Start position and yaw: [x, y, z, yaw]. */
  spawn(): [number, number, number, number] | Promise<[number, number, number, number]>;
  prepare?(): Promise<void>;
  setCatalog(meshes: CatalogMesh[]): boolean;
}

export class GeneratorSource implements ChunkSource {
  private seed: number;
  private catalog = new Map<string, CatalogMesh>();
  constructor(seed: number) {
    this.seed = seed;
  }
  setCatalog(meshes: CatalogMesh[]): boolean {
    const next = new Map<string, CatalogMesh>();
    for (const mesh of meshes) {
      if (mesh.id < MESH_ASSET_BASE || !Number.isInteger(mesh.id) || !mesh.name
          || mesh.min.length !== 3 || mesh.max.length !== 3
          || !mesh.min.every((min, i) => Number.isFinite(min) && Number.isFinite(mesh.max[i]) && mesh.max[i] > min)) continue;
      next.set(mesh.name, mesh);
    }
    if (next.size === this.catalog.size && Array.from(next.values()).every((mesh) => this.catalog.get(mesh.name)?.id === mesh.id)) return false;
    this.catalog = next;
    return true;
  }
  load(cx: number, cz: number): WorldChunk {
    return generateChunk(this.seed, cx, cz, this.catalog).chunk;
  }
  spawn(): [number, number, number, number] {
    return computeSpawn(this.seed);
  }
}
