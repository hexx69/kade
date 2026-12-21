// Art review of the streamed static city. The normal game supplies these camera headers from the sim.
import { ERA, H, S, SNAP_BYTES, SNAP_CONTROL, SNAP_CONTROL_WORDS, SNAP_SLOTS, SNAP_WORDS, STATS_WORDS } from "../../shared/contract.ts";
import type { FromRender, FromStream, ToRender, ToStream } from "../../shared/contract.ts";
import { reviewPose } from "../review.ts";

const seed = Number(new URLSearchParams(location.search).get("seed") ?? 1) >>> 0;
let index = Number(new URLSearchParams(location.search).get("review") ?? 1);
const canvas = document.querySelector<HTMLCanvasElement>("#c")!;
const panel = document.querySelector<HTMLElement>("#panel")!;
panel.textContent = "Loading static review";
const snapshot = new SharedArrayBuffer(SNAP_BYTES), stats = new SharedArrayBuffer(STATS_WORDS * 4);
const control = new Int32Array(snapshot, 0, SNAP_CONTROL_WORDS);
const floats = new Float32Array(snapshot), words = new Uint32Array(snapshot), timings = new Float32Array(stats);
const stream = new Worker(new URL("../city-worker.ts", import.meta.url), { type: "module" });
const renderer = new Worker(new URL("../../render/worker.ts", import.meta.url), { type: "module" });
let spawn: [number, number, number, number] | undefined, renderReady = false, started = false;
let pose: ReturnType<typeof reviewPose> | undefined;
let time = 0;
const send = (message: ToRender, transfer: Transferable[] = []) => renderer.postMessage(message, transfer);
const request = (message: ToStream) => stream.postMessage(message);

function shot(n: number): void {
  index = n;
  if (spawn) pose = reviewPose(n, seed, spawn);
}

function tick(now: number): void {
  if (pose) {
    const slot = (Atomics.load(control, SNAP_CONTROL.LATEST) + 1) % SNAP_SLOTS;
    const o = SNAP_CONTROL_WORDS + slot * SNAP_WORDS;
    words[o + H.TICK] = ++time;
    floats[o + H.TIME] = now / 1000;
    words[o + H.ERA] = pose.era;
    floats[o + H.ERA_BLEND] = pose.era === ERA.PRESENT ? 0 : 1;
    floats[o + H.PLAYER_POS] = pose.x;
    floats[o + H.PLAYER_POS + 1] = pose.y;
    floats[o + H.PLAYER_POS + 2] = pose.z;
    floats[o + H.CAM_POS] = pose.x;
    floats[o + H.CAM_POS + 1] = pose.y;
    floats[o + H.CAM_POS + 2] = pose.z;
    floats[o + H.CAM_YAW] = pose.yaw;
    floats[o + H.CAM_PITCH] = pose.pitch;
    floats[o + H.CAM_FOV] = 50 * Math.PI / 180;
    Atomics.store(control, SNAP_CONTROL.LATEST, slot);
    Atomics.add(control, SNAP_CONTROL.SEQ, 1);
  }
  requestAnimationFrame(tick);
}

function start(): void {
  if (started || !spawn || !renderReady) return;
  started = true;
  panel.hidden = true;
  shot(index);
  requestAnimationFrame(tick);
  send({ type: "start" });
}

renderer.onmessage = ({ data }: MessageEvent<FromRender>) => {
  if (data.type === "ready") { renderReady = true; start(); }
  if (data.type === "error") { panel.hidden = false; panel.textContent = data.message; console.error(data.message); }
};
stream.onmessage = ({ data }: MessageEvent<FromStream>) => {
  if (data.type === "ready") { spawn = data.spawn; start(); }
  if (data.type === "chunk") {
    const { cx, cz, instances, lights } = data.chunk;
    send({ type: "chunk", cx, cz, instances, lights }, [instances, lights]);
  }
  if (data.type === "error") { panel.hidden = false; panel.textContent = data.message; console.error(data.message); }
};
Object.assign(globalThis, { worldReview: {
  shot,
  stats: () => ({ started, fps: timings[S.FPS], gpuMs: timings[S.GPU_MS], visible: timings[S.VISIBLE], pose }),
} });
const offscreen = canvas.transferControlToOffscreen();
send({ type: "init", canvas: offscreen, width: innerWidth, height: innerHeight, snapshot, stats, quality: "high" }, [offscreen]);
request({ type: "init", seed, radius: 3 });
