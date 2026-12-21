// Where chunks come from. Today they are generated; later an artist-built or pre-baked chunk can arrive from a fetched
// pack through the same interface, and nothing else in the stream worker changes.
import type { WorldChunk } from "../shared/contract.ts";
import { generateChunk } from "./gen/city.ts";
import { computeSpawn } from "./spawn.ts";

export interface ChunkSource {
  /** May be synchronous (generator) or asynchronous (fetch + decode). Returned buffers are owned by the caller. */
  load(cx: number, cz: number): WorldChunk | Promise<WorldChunk>;
  /** Start position and yaw: [x, y, z, yaw]. */
  spawn(): [number, number, number, number] | Promise<[number, number, number, number]>;
  /** True if load() never waits, so the worker may time-slice it tightly. */
  readonly synchronous: boolean;
}

export class GeneratorSource implements ChunkSource {
  readonly synchronous = true;
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  load(cx: number, cz: number): WorldChunk {
    return generateChunk(this.seed, cx, cz).chunk;
  }
  spawn(): [number, number, number, number] {
    return computeSpawn(this.seed);
  }
}
