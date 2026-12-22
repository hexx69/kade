/// <reference lib="webworker" />
import { ACTOR_WORDS, C, CHUNK_SIZE, COLLIDER_WORDS, I, INSTANCE_WORDS } from "../shared/contract.ts";
import type { CatalogMesh, FromStream, ToStream, WorldChunk } from "../shared/contract.ts";
import type { ChunkSource } from "./source.ts";
import { chunkDistance, wantedChunks } from "./wanted.ts";
import type { Want } from "./wanted.ts";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromStream, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);

const SLICE_MS = 4;
const HYSTERESIS = 1.5;
const READY_RADIUS = 2;
const LATE_INTERVAL = 1000;
const MAX_DEFERRAL = 20000;
let factory: (seed: number) => ChunkSource;
const key = (cx: number, cz: number): string => cx + "," + cz;

type GuardRecords = Pick<WorldChunk, "instances" | "colliders" | "actors">;
interface Resident {
  cx: number;
  cz: number;
  revision: number;
  previous?: GuardRecords;
  candidate?: { revision: number; chunk: WorldChunk };
  staleSince?: number;
}
const loaded = new Map<string, Resident>(), failures = new Set<string>();
const meshExtents = new Map<number, [number, number]>();
let source: ChunkSource | undefined;
let radius = 3, revision = 0;
let guardUpdates = false, deferNear = false, assetRevision: number | undefined;
let nextLateBuild = 0, nextLateDelivery = 0, retryTimer: ReturnType<typeof setTimeout> | undefined;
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

function nearbyRecords(buffer: ArrayBuffer | undefined, stride: number, kind: "instance" | "collider" | "actor"): Map<string, number> {
  const records = new Map<string, number>();
  if (!buffer) return records;
  const f = new Float32Array(buffer), u = new Uint32Array(buffer);
  for (let o = 0; o + stride <= f.length; o += stride) {
    let x = f[o], z = f[o + 2], radius = .5;
    if (kind === "collider") {
      x = f[o + C.POS];
      z = f[o + C.POS + 2];
      radius = Math.hypot(f[o + C.HALF], f[o + C.HALF + 2]);
    } else if (kind === "instance") {
      x = f[o + I.POS];
      z = f[o + I.POS + 2];
      const extent = meshExtents.get(u[o + I.MESH]);
      const sx = f[o + I.SCALE], sz = f[o + I.SCALE + 2];
      radius = Math.hypot((extent?.[0] ?? .5) * sx, (extent?.[1] ?? .5) * sz);
    }
    // Include the object's bounds and a margin for camera movement between
    // focus reports. A nearby change on either side of the camera is held.
    const reach = 7.2 + radius, dx = x - fx, dz = z - fz;
    if (dx * dx + dz * dz > reach * reach) continue;
    const record = u.subarray(o, o + stride).join(",");
    records.set(record, (records.get(record) ?? 0) + 1);
  }
  return records;
}

function changedNearby(prior: GuardRecords, next: WorldChunk): boolean {
  const compare = (oldBuffer: ArrayBuffer | undefined, newBuffer: ArrayBuffer | undefined, stride: number,
    kind: "instance" | "collider" | "actor"): boolean => {
    const before = nearbyRecords(oldBuffer, stride, kind);
    const after = nearbyRecords(newBuffer, stride, kind);
    if (before.size !== after.size) return true;
    for (const [record, count] of before) if (after.get(record) !== count) return true;
    return false;
  };
  return compare(prior.instances, next.instances, INSTANCE_WORDS, "instance")
    || compare(prior.colliders, next.colliders, COLLIDER_WORDS, "collider")
    || compare(prior.actors, next.actors, ACTOR_WORDS, "actor");
}

function retainMeshExtents(meshes: readonly CatalogMesh[]): void {
  for (const { id, min, max } of meshes) if (!meshExtents.has(id)) {
    meshExtents.set(id, [Math.max(Math.abs(min[0]), Math.abs(max[0])), Math.max(Math.abs(min[2]), Math.abs(max[2]))]);
  }
}

function deliver(c: WorldChunk, builtRevision: number, externalRevision = assetRevision, fade = false): void {
  const { cx, cz } = c;
  const resident: Resident = { cx, cz, revision: builtRevision };
  if (guardUpdates) resident.previous = { instances: c.instances.slice(0), colliders: c.colliders.slice(0), actors: c.actors?.slice(0) };
  loaded.set(key(cx, cz), resident);
  const transfer: Transferable[] = [c.instances, c.lights, c.colliders, c.nodes, c.edges];
  if (c.actors) transfer.push(c.actors);
  post({ type: "chunk", chunk: c, assetRevision: externalRevision, fade }, transfer);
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
  clearTimeout(retryTimer);
  let retryAt = Infinity;
  try {
    while (dirty || cursor < queue.length) {
      if (dirty) rebuild();
      const t0 = performance.now();
      while (cursor < queue.length && performance.now() - t0 < SLICE_MS) {
        const { cx, cz } = queue[cursor++];
        const id = key(cx, cz), builtRevision = revision, externalRevision = assetRevision;
        const prior = loaded.get(id);
        if (failures.has(id) || prior?.revision === builtRevision) continue;
        try {
          const late = deferNear && prior !== undefined;
          let chunk = prior?.candidate?.revision === builtRevision ? prior.candidate.chunk : undefined;
          if (!chunk) {
            if (late && performance.now() < nextLateBuild) {
              retryAt = Math.min(retryAt, nextLateBuild);
              continue;
            }
            if (late) nextLateBuild = performance.now() + LATE_INTERVAL;
            const result = source.load(cx, cz);
            chunk = result instanceof Promise ? await result : result;
          }
          if (builtRevision !== revision || chunkDistance(fx, fz, cx, cz) > radius + HYSTERESIS) continue;
          let fade = false;
          if (late) {
            prior.candidate = { revision: builtRevision, chunk };
            const now = performance.now();
            prior.staleSince ??= now;
            const deadline = prior.staleSince + MAX_DEFERRAL;
            fade = prior.previous !== undefined && changedNearby(prior.previous, chunk);
            if ((fade && now < deadline) || now < nextLateDelivery) {
              retryAt = Math.min(retryAt, Math.max(fade ? deadline : now, nextLateDelivery));
              continue;
            }
            nextLateDelivery = now + LATE_INTERVAL;
          }
          deliver(chunk, builtRevision, externalRevision, fade);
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
  } finally {
    pumping = false;
    if (Number.isFinite(retryAt)) {
      retryTimer = setTimeout(() => {
        dirty = true;
        void pump();
      }, Math.max(0, retryAt - performance.now()));
    }
  }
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
      if ((deferNear && [...loaded.values()].some(chunk => chunk.revision !== revision))
          || Math.hypot(fx - planX, fz - planZ) >= CHUNK_SIZE / 16) {
        dirty = true;
        failures.clear();
        void pump();
      }
      break;
    case "assetCatalog":
      if (!source) return;
      const changed = source.setCatalog(data.meshes);
      if (!changed && data.revision === assetRevision) return;
      deferNear = guardUpdates && data.deferNear === true;
      assetRevision = data.revision;
      if (guardUpdates) retainMeshExtents(data.meshes);
      revision++;
      if (deferNear) for (const chunk of loaded.values()) chunk.staleSince ??= performance.now();
      dirty = true;
      failures.clear();
      void pump();
      break;
  }
}

export function startStream(create: (seed: number) => ChunkSource, guardLateChanges = false): void {
  factory = create;
  guardUpdates = guardLateChanges;
  ctx.onmessage = handle;
}
