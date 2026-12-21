/// <reference lib="webworker" />
// Stream worker: decides which chunks should exist around the player, gets them from a ChunkSource, and posts them (with
// transferables) to the main thread, which routes them to the sim and the renderer. It never loads more than a few
// milliseconds of work between yields, so focus updates are always handled promptly.
import type { FromStream, ToStream, WorldChunk } from "../shared/contract.ts";
import { GeneratorSource } from "./source.ts";
import type { ChunkSource } from "./source.ts";
import { chunkDistance, wantedChunks } from "./wanted.ts";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromStream, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

const SLICE_MS = 4; // generation budget between yields
const HYSTERESIS = 1.5; // chunks beyond the load radius before a chunk is dropped
const READY_RADIUS = 2; // chunks that must be delivered before the first "ready"

let source: ChunkSource | null = null;
let seed = 0;
let radius = 3;
let fx = 0, fz = 0;
let planX = 1e9, planZ = 1e9; // where the queue was last planned
let loaded = new Set<number>();
const failed = new Set<number>();
let queue: { cx: number; cz: number }[] = [];
let queueDirty = true;
let pumping = false;
let readySent = false;
let spawn: [number, number, number, number] = [0, 0, 0, 0];

const key = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const unkey = (k: number): [number, number] => [Math.floor(k / 65536) - 32768, (k % 65536) - 32768];

function rebuildQueue(): void {
  queue = wantedChunks(fx, fz, radius).filter((w) => !loaded.has(key(w.cx, w.cz)) && !failed.has(key(w.cx, w.cz)));
  queueDirty = false;
  planX = fx; planZ = fz;
}

function dropFar(): void {
  for (const k of loaded) {
    const [cx, cz] = unkey(k);
    if (chunkDistance(fx, fz, cx, cz) > radius + HYSTERESIS) {
      loaded.delete(k);
      post({ type: "dropChunk", cx, cz });
    }
  }
}

function deliver(c: WorldChunk): void {
  loaded.add(key(c.cx, c.cz));
  post({ type: "chunk", chunk: c }, [c.instances, c.lights, c.colliders, c.nodes, c.edges]);
}

function checkReady(): void {
  if (readySent) return;
  for (const w of wantedChunks(fx, fz, Math.min(radius, READY_RADIUS))) if (!loaded.has(key(w.cx, w.cz))) return;
  readySent = true;
  post({ type: "ready", spawn });
}

async function pump(): Promise<void> {
  if (pumping || !source) return;
  pumping = true;
  try {
    for (;;) {
      if (queueDirty) { dropFar(); rebuildQueue(); }
      if (!queue.length) break;
      const t0 = performance.now();
      while (queue.length && performance.now() - t0 < SLICE_MS) {
        const w = queue.shift()!;
        if (loaded.has(key(w.cx, w.cz))) continue;
        try {
          const c = await source.load(w.cx, w.cz);
          deliver(c);
        } catch (e) {
          failed.add(key(w.cx, w.cz));
          post({ type: "error", message: `chunk ${w.cx},${w.cz}: ${e instanceof Error ? e.message : String(e)}`, fatal: false });
        }
        if (queueDirty) break; // focus moved: reorder before doing more
      }
      checkReady();
      // Let focus messages and the rest of the event loop run. A real timer, not a microtask, so messages get through.
      await new Promise<void>((r) => setTimeout(r, 0));
    }
    checkReady();
  } finally {
    pumping = false;
  }
}

ctx.onmessage = (ev: MessageEvent<ToStream>): void => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      const reconfigure = source !== null;
      if (reconfigure && m.seed !== seed) {
        for (const k of loaded) { const [cx, cz] = unkey(k); post({ type: "dropChunk", cx, cz }); }
        loaded = new Set();
        failed.clear();
        source = null;
      }
      seed = m.seed;
      radius = m.radius;
      if (!source) {
        source = new GeneratorSource(seed);
        Promise.resolve(source.spawn()).then((s) => {
          spawn = s;
          if (!reconfigure) { fx = s[0]; fz = s[2]; }
          queueDirty = true;
          void pump();
        }).catch((e) => post({ type: "error", message: `spawn: ${e instanceof Error ? e.message : String(e)}`, fatal: true }));
      } else {
        queueDirty = true;
        void pump();
      }
    } else if (m.type === "focus") {
      fx = m.x; fz = m.z;
      const moved = Math.hypot(fx - planX, fz - planZ);
      // Re-plan only when the nearest chunk could change; a few metres do not matter at 64 m per chunk.
      if (moved > 4 || queueDirty) { queueDirty = true; void pump(); }
    }
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e), fatal: true });
  }
};
