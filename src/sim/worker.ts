import {
  ACTOR_WORDS, COLLIDER_WORDS, CONTRACT_VERSION, H, INPUT_WORDS, INSTANCE_WORDS, MAX_DYNAMIC,
  NODE_WORDS, SNAP_BYTES, SNAP_CONTROL, SNAP_CONTROL_WORDS, SNAP_HEADER_WORDS,
  SNAP_SLOTS, SNAP_WORDS, TICK_HZ,
} from "../shared/contract";
import type { FromSim, SimExports, ToSim } from "../shared/contract";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const tickMs = 1000 / TICK_HZ;
const maxSteps = 4;
let sim: SimExports;
let input: Int32Array;
let controls: Int32Array;
let snapshots: Uint32Array;
let snapshotFloats: Float32Array;
let wasmBuffer: ArrayBufferLike | undefined;
let wasmInput: Int32Array;
let wasmSnapshot: Uint32Array;
let inputAddress: number;
let snapshotAddress: number;
let started = false;
let paused = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let previous = 0;
let accumulator = 0;
let failed = false;
let initializing: Promise<void> | undefined;

function send(message: FromSim): void {
  scope.postMessage(message);
}

function refreshViews(): void {
  const buffer = sim.memory.buffer;
  if (buffer === wasmBuffer) return;
  wasmInput = new Int32Array(buffer, inputAddress, INPUT_WORDS);
  wasmSnapshot = new Uint32Array(buffer, snapshotAddress, SNAP_WORDS);
  wasmBuffer = buffer;
}

function copyInput(): void {
  refreshViews();
  for (let i = 0; i < INPUT_WORDS; i++) wasmInput[i] = Atomics.load(input, i);
}

async function init(message: Extract<ToSim, { type: "init" }>): Promise<void> {
  if (message.input.byteLength !== INPUT_WORDS * 4 || message.snapshot.byteLength !== SNAP_BYTES) {
    throw new Error("Simulation shared buffer size mismatch");
  }
  const response = await fetch(message.wasmUrl);
  if (!response.ok) throw new Error(`Simulation download failed (${response.status})`);
  let source: WebAssembly.WebAssemblyInstantiatedSource;
  try {
    source = await WebAssembly.instantiateStreaming(response.clone());
  } catch {
    source = await WebAssembly.instantiate(await response.arrayBuffer());
  }
  sim = source.instance.exports as unknown as SimExports;
  const version = sim.sim_contract_version();
  if (version !== CONTRACT_VERSION) {
    throw new Error(`Simulation contract version ${version}, expected ${CONTRACT_VERSION}`);
  }
  sim.sim_init(message.seed);
  inputAddress = sim.sim_input() >>> 0;
  snapshotAddress = sim.sim_snapshot() >>> 0;
  input = new Int32Array(message.input);
  controls = new Int32Array(message.snapshot, 0, SNAP_CONTROL_WORDS);
  snapshots = new Uint32Array(message.snapshot, SNAP_CONTROL_WORDS * 4);
  snapshotFloats = new Float32Array(message.snapshot, SNAP_CONTROL_WORDS * 4);
  send({ type: "ready" });
}

function step(): void {
  copyInput();
  const start = performance.now();
  sim.sim_step();
  const elapsed = performance.now() - start;
  refreshViews();
  const count = wasmSnapshot[H.COUNT];
  if (count > MAX_DYNAMIC) throw new Error("Simulation snapshot exceeds its slot capacity");

  // Advancing by one leaves both the current slot and its predecessor intact.
  const slot = (Atomics.load(controls, SNAP_CONTROL.LATEST) + 1) % SNAP_SLOTS;
  const offset = slot * SNAP_WORDS;
  const words = SNAP_HEADER_WORDS + count * INSTANCE_WORDS;
  for (let i = 0; i < words; i++) snapshots[offset + i] = wasmSnapshot[i];
  snapshotFloats[offset + H.STEP_MS] = elapsed;
  if (reviewFov > 0) snapshotFloats[offset + H.CAM_FOV] = reviewFov;
  if (cinema && !reviewing) {
    snapshotFloats[offset + H.CAM_POS] = cinema.x;
    snapshotFloats[offset + H.CAM_POS + 1] = cinema.y;
    snapshotFloats[offset + H.CAM_POS + 2] = cinema.z;
    snapshotFloats[offset + H.CAM_YAW] = cinema.yaw;
    snapshotFloats[offset + H.CAM_PITCH] = cinema.pitch;
    snapshotFloats[offset + H.CAM_FOV] = cinema.fov;
  }
  Atomics.store(controls, SNAP_CONTROL.LATEST, slot);
  Atomics.add(controls, SNAP_CONTROL.SEQ, 1);
}

// Review pictures may ask for a longer lens than the player camera; 0 leaves the sim's own field of view.
let reviewFov = 0;
let reviewing = false;
let cinema: Extract<ToSim, { type: "cinemaCamera" }>["pose"] = null;

function tick(): void {
  timer = undefined;
  if (!started || paused || failed) return;
  try {
    const now = performance.now();
    accumulator = Math.min(accumulator + now - previous, maxSteps * tickMs);
    previous = now;
    const steps = Math.min(maxSteps, Math.floor(accumulator / tickMs));
    for (let count = 0; count < steps; count++) step();
    accumulator -= steps * tickMs;
    timer = setTimeout(tick, Math.max(0, tickMs - accumulator - (performance.now() - now)));
  } catch (error) {
    report(error, true);
  }
}

function resetClock(): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  accumulator = 0;
  previous = performance.now();
  if (started && !paused) timer = setTimeout(tick, tickMs);
}

function upload(buffer: ArrayBuffer): number {
  if (buffer.byteLength === 0) return 0;
  const address = sim.sim_alloc(buffer.byteLength) >>> 0;
  if (!address) throw new Error("Simulation allocation failed");
  new Uint8Array(sim.memory.buffer, address, buffer.byteLength).set(new Uint8Array(buffer));
  return address;
}

function addChunk(message: Extract<ToSim, { type: "chunk" }>): void {
  const { cx, cz, colliders, nodes, edges, actors } = message;
  const nc = colliders.byteLength / (4 * COLLIDER_WORDS);
  const nn = nodes.byteLength / (4 * NODE_WORDS);
  const ne = edges.byteLength / (4 * 2);
  const na = (actors?.byteLength ?? 0) / (4 * ACTOR_WORDS);
  if (![nc, nn, ne, na].every(Number.isInteger) || ![cx, cz].every(Number.isInteger)) {
    throw new Error("Invalid simulation chunk layout");
  }
  let cp = 0;
  let np = 0;
  let ep = 0;
  let ap = 0;
  try {
    cp = upload(colliders);
    np = upload(nodes);
    ep = upload(edges);
    if (actors) ap = upload(actors);
    sim.sim_add_chunk(cx, cz, cp, nc, np, nn, ep, ne);
    sim.sim_set_actors(cx, cz, ap, na);
  } finally {
    if (cp) sim.sim_free(cp, colliders.byteLength);
    if (np) sim.sim_free(np, nodes.byteLength);
    if (ep) sim.sim_free(ep, edges.byteLength);
    if (ap && actors) sim.sim_free(ap, actors.byteLength);
  }
}

function report(error: unknown, fatal: boolean): void {
  if (fatal) {
    failed = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  send({ type: "error", fatal, message: error instanceof Error ? error.message : String(error) });
}

async function receive(message: ToSim): Promise<void> {
  if (failed) return;
  if (message.type === "init") {
    if (!initializing) {
      initializing = init(message);
      await initializing;
    }
    return;
  }
  if (!initializing) throw new Error("Simulation worker has not been initialized");
  await initializing;
  if (failed) return;
  switch (message.type) {
    case "chunk":
      addChunk(message);
      break;
    case "clips": {
      const ptr = upload(message.data);
      try {
        if (sim.sim_load_clips(ptr, message.data.byteLength) !== 1) {
          throw new Error("Simulation rejected the animation clip pack");
        }
      } finally {
        if (ptr) sim.sim_free(ptr, message.data.byteLength);
      }
      break;
    }
    case "dropChunk":
      sim.sim_remove_chunk(message.cx, message.cz);
      break;
    case "start":
      if (started) break;
      copyInput();
      sim.sim_spawn(message.x, message.y, message.z, message.yaw);
      started = true;
      resetClock();
      break;
    case "reviewShot":
      copyInput();
      reviewFov = message.fov ?? 0;
      reviewing = true;
      sim.sim_review(1, message.x, message.y, message.z, message.yaw, message.pitch, message.era, Number(message.subject ?? false));
      step();
      break;
    case "endReview":
      copyInput();
      reviewFov = 0;
      reviewing = false;
      sim.sim_review(0, 0, 0, 0, 0, 0, 0, 0);
      step();
      break;
    case "cinemaCamera":
      cinema = message.pose;
      break;
    case "pause":
      paused = message.paused;
      resetClock();
      break;
  }
}

scope.onmessage = (event: MessageEvent<ToSim>) => {
  void receive(event.data).catch(error => {
    if (failed) return;
    const streamed = event.data.type === "chunk" || event.data.type === "clips";
    report(error, !streamed || error instanceof WebAssembly.RuntimeError);
  });
};
