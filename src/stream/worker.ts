/// <reference lib="webworker" />
import { CHUNK_SIZE } from "../shared/contract.ts";
import type { FromStream, ToStream, WorldChunk } from "../shared/contract.ts";
import type { ChunkSource } from "./source.ts";
import { chunkDistance, wantedChunks } from "./wanted.ts";
import type { Want } from "./wanted.ts";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromStream, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

const SLICE_MS = 4;
const HYSTERESIS = 1.5;
const READY_RADIUS = 2;
let factory: (seed: number) => ChunkSource;
const key = (cx: number, cz: number): string => cx + "," + cz;

interface Resident { cx: number; cz: number; revision: number }
const loaded = new Map<string, Resident>(), failures = new Set<string>();
let source: ChunkSource | undefined;
let radius = 3, revision = 0;
let fx = 0, fz = 0, planX = Infinity, planZ = Infinity;
let queue: Want[] = [], cursor = 0, dirty = true, pumping = false;
let readySent = false, spawn: [number, number, number, number] | undefined;

function rebuild(): void {
  for (const [id, chunk] of loaded) {
    if (chunkDistance(fx, fz, chunk.cx, chunk.cz) <= radius + HYSTERESIS) continue;
    loaded.delete(id);
    post({ type: "dropChunk", cx: chunk.cx, cz: chunk.cz });
  }
  const missing = wantedChunks(fx, fz, radius).filter(({ cx, cz }) => !loaded.has(key(cx, cz)));
  const stale = Array.from(loaded.values())
    .filter((chunk) => chunk.revision !== revision)
    .map(({ cx, cz }) => ({ cx, cz, d: chunkDistance(fx, fz, cx, cz) }))
    .sort((a, b) => a.d - b.d);
  queue = missing.concat(stale);
  cursor = 0;
  planX = fx;
  planZ = fz;
  dirty = false;
}

function deliver(c: WorldChunk, builtRevision: number): void {
  const { cx, cz } = c;
  loaded.set(key(cx, cz), { cx, cz, revision: builtRevision });
  const transfer: Transferable[] = [c.instances, c.lights, c.colliders, c.nodes, c.edges];
  if (c.actors) transfer.push(c.actors);
  post({ type: "chunk", chunk: c }, transfer);
}

function checkReady(): void {
  if (readySent || !spawn) return;
  for (const w of wantedChunks(spawn[0], spawn[2], Math.min(radius, READY_RADIUS))) {
    if (!loaded.has(key(w.cx, w.cz))) return;
  }
  readySent = true;
  post({ type: "ready", spawn });
}

async function pump(): Promise<void> {
  if (pumping || !source || !spawn) return;
  pumping = true;
  try {
    while (dirty || cursor < queue.length) {
      if (dirty) rebuild();
      const t0 = performance.now();
      while (cursor < queue.length && performance.now() - t0 < SLICE_MS) {
        const { cx, cz } = queue[cursor++];
        const id = key(cx, cz), builtRevision = revision;
        if (failures.has(id) || loaded.get(id)?.revision === builtRevision) continue;
        try {
          const result = source.load(cx, cz);
          const chunk = result instanceof Promise ? await result : result;
          if (chunkDistance(fx, fz, cx, cz) <= radius + HYSTERESIS) deliver(chunk, builtRevision);
        } catch (cause) {
          failures.add(id);
          const urgent = !readySent && chunkDistance(fx, fz, cx, cz) <= READY_RADIUS;
          post({ type: "error", message: `Chunk ${cx},${cz} could not load. ${String(cause)}`, fatal: urgent });
          if (urgent) return;
        }
        if (dirty) break;
      }
      checkReady();
      if (dirty || cursor < queue.length) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  } finally { pumping = false; }
}

async function init(seed: number, requestedRadius: number): Promise<void> {
  if (source) return;
  radius = Math.max(1, requestedRadius);
  source = factory(seed);
  await source.prepare?.();
  spawn = await source.spawn();
  fx = spawn[0]; fz = spawn[2];
  await pump();
}

function handle(message: MessageEvent<ToStream>): void {
  const { data } = message;
  switch (data.type) {
    case "init":
      void init(data.seed, data.radius).catch((cause) => post({ type: "error", message: `Spawn unavailable. ${String(cause)}`, fatal: true }));
      break;
    case "focus":
      if (!readySent || !Number.isFinite(data.x) || !Number.isFinite(data.z)) return;
      fx = data.x; fz = data.z;
      if (Math.hypot(fx - planX, fz - planZ) >= CHUNK_SIZE / 16) {
        dirty = true;
        failures.clear();
        void pump();
      }
      break;
    case "assetCatalog":
      if (!source?.setCatalog(data.meshes)) return;
      revision++;
      dirty = true;
      failures.clear();
      void pump();
      break;
  }
}

export function startStream(create: (seed: number) => ChunkSource): void {
  factory = create;
  ctx.onmessage = handle;
}
