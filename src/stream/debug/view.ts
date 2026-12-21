// Top-down 2D view of generated chunks, for inspecting layouts without the renderer.
import { C, CHUNK_SIZE, COLLIDER_WORDS, I, INSTANCE_WORDS, L, LIGHT_WORDS, NODE_WORDS, SHAPE } from "../../shared/contract.ts";
import { generateChunk } from "../gen/city.ts";
import type { GeneratedChunk } from "../gen/city.ts";
import { computeSpawn } from "../spawn.ts";

const canvas = document.getElementById("c") as HTMLCanvasElement;
const g = canvas.getContext("2d")!;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const cache = new Map<string, GeneratedChunk & { ms: number }>();
let cam = { x: 40, z: 40, scale: 5 };
let dpr = 1;

function chunk(seed: number, cx: number, cz: number): GeneratedChunk & { ms: number } {
  const k = seed + ":" + cx + ":" + cz;
  let c = cache.get(k);
  if (!c) {
    const t = performance.now();
    c = { ...generateChunk(seed, cx, cz), ms: performance.now() - t };
    cache.set(k, c);
    if (cache.size > 400) cache.delete(cache.keys().next().value!);
  }
  return c;
}

function resize(): void {
  dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}

const hex = (tint: number, k = 1): string => `rgb(${Math.min(255, (tint & 255) * k) | 0},${Math.min(255, ((tint >> 8) & 255) * k) | 0},${Math.min(255, ((tint >> 16) & 255) * k) | 0})`;

function draw(): void {
  const seed = +$<HTMLInputElement>("seed").value | 0;
  const future = $<HTMLInputElement>("era").checked;
  const mask = future ? 2 : 1;
  const s = cam.scale * dpr, w = canvas.width, h = canvas.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = "#0b0c0f";
  g.fillRect(0, 0, w, h);
  const toX = (x: number): number => w / 2 + (x - cam.x) * s, toY = (z: number): number => h / 2 + (z - cam.z) * s;
  const c0x = Math.floor((cam.x - w / 2 / s) / CHUNK_SIZE) - 1, c1x = Math.floor((cam.x + w / 2 / s) / CHUNK_SIZE) + 1;
  const c0z = Math.floor((cam.z - h / 2 / s) / CHUNK_SIZE) - 1, c1z = Math.floor((cam.z + h / 2 / s) / CHUNK_SIZE) + 1;
  const chunks: GeneratedChunk[] = [];
  if ((c1x - c0x + 1) * (c1z - c0z + 1) <= 144) for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) chunks.push(chunk(seed, cx, cz));
  if ($<HTMLInputElement>("lInst").checked) {
    const items: { y: number; draw: () => void }[] = [];
    for (const c of chunks) {
      const f = new Float32Array(c.chunk.instances), u = new Uint32Array(c.chunk.instances);
      for (let o = 0; o < f.length; o += INSTANCE_WORDS) {
        if (!(u[o + I.FLAGS] & mask)) continue;
        const sx = f[o + I.SCALE], sz = f[o + I.SCALE + 2];
        if (Math.max(sx, sz) * s < 1.2) continue;
        const qy = f[o + I.ROT + 1], qw = f[o + I.ROT + 3];
        const yaw = 2 * Math.atan2(qy, qw);
        const x = f[o], y = f[o + 1], z = f[o + 2];
        const shade = 0.55 + Math.min(0.9, (y + f[o + I.SCALE + 1] / 2) / 60);
        items.push({ y: y + f[o + I.SCALE + 1] / 2, draw: () => {
          g.save();
          g.translate(toX(x), toY(z));
          g.rotate(-yaw);
          g.fillStyle = hex(u[o + I.TINT], shade * (f[o + I.EMISSIVE] > 2 ? 1.6 : 1));
          g.fillRect(-sx * s / 2, -sz * s / 2, sx * s, sz * s);
          g.restore();
        } });
      }
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
  }
  if ($<HTMLInputElement>("lCol").checked) {
    g.strokeStyle = "#f55";
    g.lineWidth = 1;
    for (const c of chunks) {
      const f = new Float32Array(c.chunk.colliders), u = new Uint32Array(c.chunk.colliders);
      for (let o = 0; o < f.length; o += COLLIDER_WORDS) {
        if (!(u[o + C.ERA] & mask) || f[o + C.POS + 1] + f[o + C.HALF + 1] < 0.3 && u[o + C.SHAPE] === SHAPE.BOX) continue;
        if (f[o + C.POS + 1] + f[o + C.HALF + 1] <= 0.01) continue;
        if (u[o + C.SHAPE] === SHAPE.CYLINDER) { g.beginPath(); g.arc(toX(f[o]), toY(f[o + 2]), f[o + C.HALF] * s, 0, 7); g.stroke(); continue; }
        const yaw = 2 * Math.atan2(f[o + C.ROT + 1], f[o + C.ROT + 3]);
        g.save(); g.translate(toX(f[o]), toY(f[o + 2])); g.rotate(-yaw);
        g.strokeRect(-f[o + C.HALF] * s, -f[o + C.HALF + 2] * s, 2 * f[o + C.HALF] * s, 2 * f[o + C.HALF + 2] * s);
        g.restore();
      }
    }
  }
  if ($<HTMLInputElement>("lGraph").checked) {
    g.strokeStyle = "#3f8"; g.fillStyle = "#3f8";
    for (const c of chunks) {
      const nf = new Float32Array(c.chunk.nodes), ne = new Uint32Array(c.chunk.edges);
      g.beginPath();
      for (let i = 0; i < ne.length; i += 2) { g.moveTo(toX(nf[ne[i] * NODE_WORDS]), toY(nf[ne[i] * NODE_WORDS + 2])); g.lineTo(toX(nf[ne[i + 1] * NODE_WORDS]), toY(nf[ne[i + 1] * NODE_WORDS + 2])); }
      g.stroke();
      for (let i = 0; i < nf.length; i += NODE_WORDS) g.fillRect(toX(nf[i]) - 1.5, toY(nf[i + 2]) - 1.5, 3, 3);
    }
  }
  if ($<HTMLInputElement>("lLight").checked) {
    for (const c of chunks) {
      const f = new Float32Array(c.chunk.lights), u = new Uint32Array(c.chunk.lights);
      for (let o = 0; o < f.length; o += LIGHT_WORDS) {
        if (!(u[o + L.ERA] & mask)) continue;
        const col = `rgb(${f[o + L.COLOR] * 255 | 0},${f[o + L.COLOR + 1] * 255 | 0},${f[o + L.COLOR + 2] * 255 | 0})`;
        g.strokeStyle = col; g.globalAlpha = 0.35;
        g.beginPath(); g.arc(toX(f[o]), toY(f[o + 2]), f[o + L.RANGE] * s, 0, 7); g.stroke();
        g.globalAlpha = 1; g.fillStyle = col; g.fillRect(toX(f[o]) - 3, toY(f[o + 2]) - 3, 6, 6);
      }
    }
  }
  // Chunk borders, spawn.
  g.strokeStyle = "#ffffff30"; g.lineWidth = 1;
  for (let cx = c0x; cx <= c1x + 1; cx++) { g.beginPath(); g.moveTo(toX(cx * CHUNK_SIZE), 0); g.lineTo(toX(cx * CHUNK_SIZE), h); g.stroke(); }
  for (let cz = c0z; cz <= c1z + 1; cz++) { g.beginPath(); g.moveTo(0, toY(cz * CHUNK_SIZE)); g.lineTo(w, toY(cz * CHUNK_SIZE)); g.stroke(); }
  const sp = computeSpawn(seed);
  g.fillStyle = "#ff0"; g.beginPath(); g.arc(toX(sp[0]), toY(sp[2]), 5, 0, 7); g.fill();
  g.strokeStyle = "#ff0"; g.beginPath(); g.moveTo(toX(sp[0]), toY(sp[2])); g.lineTo(toX(sp[0] - Math.sin(sp[3]) * 6), toY(sp[2] - Math.cos(sp[3]) * 6)); g.stroke();
}

let mouse = { x: 0, z: 0 };
function info(): void {
  const seed = +$<HTMLInputElement>("seed").value | 0;
  const cx = Math.floor(mouse.x / CHUNK_SIZE), cz = Math.floor(mouse.z / CHUNK_SIZE);
  const c = chunk(seed, cx, cz), k = c.counts;
  $("info").textContent = `chunk ${cx},${cz}  cursor ${mouse.x.toFixed(1)}, ${mouse.z.toFixed(1)}\n` +
    `generated in ${c.ms.toFixed(2)} ms\n2026: ${k.present} inst, ${k.lightsP} lights\n2226: ${k.future} inst, ${k.lightsF} lights\n` +
    `stored ${k.instances}, colliders ${k.colliders}, nodes ${k.nodes}, edges ${k.edges}`;
}

let down = false, last = { x: 0, y: 0 };
canvas.addEventListener("pointerdown", (e) => { down = true; last = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointerup", () => { down = false; });
canvas.addEventListener("pointermove", (e) => {
  mouse = { x: cam.x + (e.clientX - innerWidth / 2) / cam.scale, z: cam.z + (e.clientY - innerHeight / 2) / cam.scale };
  if (down) { cam.x -= (e.clientX - last.x) / cam.scale; cam.z -= (e.clientY - last.y) / cam.scale; last = { x: e.clientX, y: e.clientY }; }
  frame();
});
canvas.addEventListener("wheel", (e) => { e.preventDefault(); cam.scale = Math.max(0.4, Math.min(40, cam.scale * Math.exp(-e.deltaY * 0.0015))); frame(); }, { passive: false });
document.addEventListener("keydown", (e) => { if (e.key === "e" || e.key === "E") { const el = $<HTMLInputElement>("era"); el.checked = !el.checked; frame(); } });
for (const id of ["seed", "era", "lInst", "lCol", "lGraph", "lLight"]) $(id).addEventListener("input", frame);
addEventListener("resize", () => { resize(); frame(); });

let queued = false;
function frame(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); info(); });
}
// Test hooks for automation.
Object.assign(globalThis, { worldTest: { setView(x: number, z: number, scale: number, future = false): void { cam = { x, z, scale }; $<HTMLInputElement>("era").checked = future; frame(); } } });
resize();
frame();
