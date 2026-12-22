// Shared renderer context: persistent buffers, bind group layouts, samplers and small helpers for building pipelines.
import { MESH, INSTANCE_WORDS, LIGHT_WORDS } from "../shared/contract.ts";
import type { Quality } from "../shared/contract.ts";
import { BUILTIN_GLASS_MESHES, FRAME, MATERIAL_SLOTS, MAX_LIGHTS, NUM_VIEWS, TOTAL_INSTANCES, VISIBLE_CAPACITY, CLUSTER, wgslHeader, GEOMETRY_STRIDE, VERTEX_CAPACITY, INDEX_CAPACITY, ASSET_MESH_SLOTS, RENDER_DYNAMIC, CLOTH_JOBS, CLOTH_JOB_SIZE, STATIC_CAPACITY, chunkFadeOffset } from "./consts.ts";
import { compile, type Gpu } from "./gpu.ts";
import type { QualityPreset } from "./looks.ts";
import type { Timing } from "./timing.ts";
import type { Targets } from "./targets.ts";
import type { MeshSet } from "./meshes.ts";
import commonWgsl from "./shaders/common.wgsl?raw";

const S_V = GPUShaderStage.VERTEX, S_F = GPUShaderStage.FRAGMENT, S_C = GPUShaderStage.COMPUTE;
export const STAGE = { V: S_V, F: S_F, C: S_C, VF: S_V | S_F, FC: S_F | S_C, VFC: S_V | S_F | S_C, VC: S_V | S_C };

// Compact bind group layout entry: [binding, stages, kind]
export type BglEntry = [number, number, string];
export function makeBgl(device: GPUDevice, label: string, entries: BglEntry[]): GPUBindGroupLayout {
  const list: GPUBindGroupLayoutEntry[] = entries.map(([binding, visibility, kind]) => {
    const e: GPUBindGroupLayoutEntry = { binding, visibility };
    switch (kind) {
      case "ub": e.buffer = { type: "uniform" }; break;
      case "ubd": e.buffer = { type: "uniform", hasDynamicOffset: true }; break;
      case "sr": e.buffer = { type: "read-only-storage" }; break;
      case "sw": e.buffer = { type: "storage" }; break;
      case "t2": e.texture = { sampleType: "float" }; break;
      case "t2u": e.texture = { sampleType: "unfilterable-float" }; break;
      case "t2d": e.texture = { sampleType: "depth" }; break;
      case "t2da": e.texture = { sampleType: "depth", viewDimension: "2d-array" }; break;
      case "t3": e.texture = { sampleType: "float", viewDimension: "3d" }; break;
      case "s": e.sampler = { type: "filtering" }; break;
      case "sc": e.sampler = { type: "comparison" }; break;
      case "sn": e.sampler = { type: "non-filtering" }; break;
      default:
        if (kind.startsWith("st2:")) e.storageTexture = { access: "write-only", format: kind.slice(4) as GPUTextureFormat };
        else if (kind.startsWith("st3:")) e.storageTexture = { access: "write-only", format: kind.slice(4) as GPUTextureFormat, viewDimension: "3d" };
        else throw new Error("bad bgl kind " + kind);
    }
    return e;
  });
  return device.createBindGroupLayout({ label, entries: list });
}

export interface Buffers {
  frame: GPUBuffer; materials: GPUBuffer; instances: GPUBuffer; dynPrev: GPUBuffer; meshInfo: GPUBuffer; lights: GPUBuffer;
  vertex: GPUBuffer; index: GPUBuffer; visible: GPUBuffer; args: GPUBuffer; drawParams: GPUBuffer;
  cullScratch: GPUBuffer;
  sway: GPUBuffer;
  rigs: GPUBuffer;
  cloth: GPUBuffer;
  shelter: GPUBuffer;
  clusterCount: GPUBuffer; clusterIdx: GPUBuffer; lightsView: GPUBuffer; exposure: GPUBuffer;
}

export interface Ctx {
  gpu: Gpu;
  device: GPUDevice;
  header: string;
  quality: Quality;
  q: QualityPreset;
  outW: number; outH: number;
  rw: number; rh: number;
  scale: number;
  b: Buffers;
  meshes: MeshSet;
  samplers: { linear: GPUSampler; cmp: GPUSampler; repeat: GPUSampler };
  bgl: { frame: GPUBindGroupLayout; draw: GPUBindGroupLayout };
  frameBG: GPUBindGroup;
  t: Targets;
  ts: Timing;
  parity: number;
  frameNo: number;
  drawCapacity: number;
  drawCount: number;
  diagnostic: number;
  decals: Uint8Array;
  cards: Uint8Array;
  glazing: Uint8Array;
  drawOffsets: Uint32Array;
  report: (message: string, fatal: boolean) => void;
}

export function shaderSource(ctx: { header: string }, ...parts: string[]): string {
  return ctx.header + "\n" + commonWgsl + "\n" + parts.join("\n");
}

export async function module(ctx: { device: GPUDevice; header: string }, label: string, ...parts: string[]): Promise<GPUShaderModule> {
  return compile(ctx.device, label, shaderSource(ctx, ...parts));
}

export function computePipeline(ctx: Ctx, label: string, mod: GPUShaderModule, entry: string, layouts: GPUBindGroupLayout[]): Promise<GPUComputePipeline> {
  return ctx.device.createComputePipelineAsync({
    label, layout: ctx.device.createPipelineLayout({ label, bindGroupLayouts: layouts }), compute: { module: mod, entryPoint: entry },
  });
}

export const VERTEX_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: GEOMETRY_STRIDE,
  attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x3" },
    { shaderLocation: 1, offset: 12, format: "snorm16x4" },
    { shaderLocation: 2, offset: 20, format: "float32x2" },
    { shaderLocation: 3, offset: 28, format: "uint32" },
    { shaderLocation: 4, offset: 32, format: "snorm8x4" },
    { shaderLocation: 5, offset: 36, format: "unorm8x4" },
    { shaderLocation: 6, offset: 40, format: "uint8x4" },
    { shaderLocation: 7, offset: 44, format: "unorm8x4" },
  ],
};

export function createBuffers(device: GPUDevice, meshes: MeshSet, drawCapacity:number): Buffers {
  const mk = (label: string, size: number, usage: number) => device.createBuffer({ label, size: Math.max(16, size), usage });
  const S = GPUBufferUsage;
  const debugCopy=import.meta.env.DEV ? S.COPY_SRC : 0;
  const b: Buffers = {
    frame: mk("frame", FRAME.bytes, S.UNIFORM | S.COPY_DST),
    materials: mk("materials", MATERIAL_SLOTS * 32, S.UNIFORM | S.COPY_DST),
    instances: mk("instances", TOTAL_INSTANCES * INSTANCE_WORDS * 4, S.STORAGE | S.COPY_DST | debugCopy),
    dynPrev: mk("dynPrev", RENDER_DYNAMIC * INSTANCE_WORDS * 4, S.STORAGE | S.COPY_DST),
    meshInfo: mk("meshInfo", drawCapacity * 48 + ASSET_MESH_SLOTS * 48, S.STORAGE | S.COPY_DST),
    lights: mk("lights", MAX_LIGHTS * LIGHT_WORDS * 4, S.STORAGE | S.COPY_DST),
    vertex: mk("vertex", VERTEX_CAPACITY * GEOMETRY_STRIDE, S.VERTEX | S.COPY_DST),
    index: mk("index", INDEX_CAPACITY * 4, S.INDEX | S.COPY_DST),
    visible: mk("visible", VISIBLE_CAPACITY * 4, S.STORAGE | debugCopy),
    args: mk("args", (NUM_VIEWS + 1) * drawCapacity * 20, S.STORAGE | S.INDIRECT | S.COPY_SRC | S.COPY_DST),
    drawParams: mk("drawParams", NUM_VIEWS * drawCapacity * 256, S.UNIFORM | S.COPY_DST),
    shelter: mk("rain shelter heights",2*64*64*4,S.STORAGE),
    cloth: mk("loose cloth vertex offsets",CLOTH_JOBS*CLOTH_JOB_SIZE*32,S.STORAGE),
    rigs: mk("renderer rig references",RENDER_DYNAMIC*32,S.STORAGE|S.COPY_DST),
    sway: mk("dynamic sway springs",RENDER_DYNAMIC*80,S.STORAGE),
    cullScratch: mk("cull offsets and bucket assignments",chunkFadeOffset(drawCapacity)+STATIC_CAPACITY*4,S.STORAGE|S.COPY_DST|debugCopy),
    clusterCount: mk("clusterCount", CLUSTER.X * CLUSTER.Y * CLUSTER.Z * 4, S.STORAGE),
    clusterIdx: mk("clusterIdx", CLUSTER.X * CLUSTER.Y * CLUSTER.Z * CLUSTER.MAX_LIGHTS_PER * 4, S.STORAGE),
    lightsView: mk("lightsView", MAX_LIGHTS * 16, S.STORAGE),
    exposure: mk("exposure", 32, S.STORAGE | S.COPY_DST),
  };
  const source = new Uint8Array(meshes.vertices);
  const vertices = new Uint8Array((source.byteLength / 20) * GEOMETRY_STRIDE);
  for (let i = 0; i < source.byteLength / 20; i++) vertices.set(source.subarray(i*20, (i+1)*20), i*GEOMETRY_STRIDE);
  device.queue.writeBuffer(b.vertex, 0, vertices);
  device.queue.writeBuffer(b.index, 0, meshes.indices as Uint32Array<ArrayBuffer>);
  const info = new ArrayBuffer(drawCapacity * 48);
  const f = new Float32Array(info), u = new Uint32Array(info), i = new Int32Array(info);
  meshes.infos.forEach((m, k) => {
    u[k * 12] = m.indexCount; u[k * 12 + 1] = m.firstIndex; i[k * 12 + 2] = m.baseVertex; f[k * 12 + 3] = m.radius;
    f[k * 12 + 4] = m.center[0]; f[k * 12 + 5] = m.center[1]; f[k * 12 + 6] = m.center[2];
  });
  for(let i=0;i<BUILTIN_GLASS_MESHES.length;i++) {
    const mesh=BUILTIN_GLASS_MESHES[i], base=(MESH.COUNT+i)*12;
    u.copyWithin(base,mesh*12,mesh*12+12);
    u[base+11]=u[base];
  }
  device.queue.writeBuffer(b.meshInfo, 0, info);
  device.queue.writeBuffer(b.exposure, 0, new Float32Array([1, 1, 0, 0, 0, 0, 0, 0]));
  return b;
}

/** Fills the indirect arguments and the per-draw parameters once; the GPU only ever rewrites instanceCount. */
export function initDraws(ctx: Ctx): void {
  const n = NUM_VIEWS * ctx.drawCapacity;
  const args = new Uint32Array((n + ctx.drawCapacity) * 5);
  const argsI = new Int32Array(args.buffer);
  const params = new Uint32Array(n * 64); // 256 bytes each
  for (let v = 0; v < NUM_VIEWS; v++) for (let m = 0; m < ctx.drawCapacity; m++) {
    const k = v * ctx.drawCapacity + m;
    const info = ctx.meshes.infos[m];
    args[k * 5] = info?.indexCount ?? 0; args[k * 5 + 1] = 0; args[k * 5 + 2] = info?.firstIndex ?? 0; argsI[k * 5 + 3] = info?.baseVertex ?? 0;
    args[k * 5 + 4] = 0;
    params[k * 64] = k;
    params[k * 64 + 1] = v;
    const builtInGlass=BUILTIN_GLASS_MESHES[m-MESH.COUNT];
    if(builtInGlass===MESH.BOX || builtInGlass===MESH.BEVEL_BOX)params[k*64+2]=1;
    ctx.drawOffsets[k] = k * 256;
  }
  for(let i=0;i<BUILTIN_GLASS_MESHES.length;i++) {
    const info=ctx.meshes.infos[BUILTIN_GLASS_MESHES[i]];
    const at=(n+MESH.COUNT+i)*5;
    args[at]=info.indexCount; args[at+2]=info.firstIndex; argsI[at+3]=info.baseVertex;
  }
  ctx.device.queue.writeBuffer(ctx.b.args, 0, args);
  ctx.device.queue.writeBuffer(ctx.b.drawParams, 0, params);
}

export function createLayouts(device: GPUDevice, b: Buffers, samplers: Ctx["samplers"]) {
  const frame = makeBgl(device, "frame", [
    [0, STAGE.VFC, "ub"], [1, STAGE.VFC, "ub"], [2, STAGE.VFC, "sr"], [3, STAGE.VC, "sr"], [4, STAGE.C, "sr"], [5, STAGE.FC, "sr"],
    [6, STAGE.VFC, "s"], [7, STAGE.FC, "sc"], [8, STAGE.FC, "s"],
  ]);
  const draw = makeBgl(device, "draw", [[0, STAGE.V, "sr"], [1, STAGE.VF, "ubd"], [2,STAGE.V,"sr"],[3,STAGE.V,"sr"],[4,STAGE.V,"sr"],[5,STAGE.V,"sr"]]);
  const frameBG = device.createBindGroup({
    label: "frame", layout: frame, entries: [
      { binding: 0, resource: { buffer: b.frame } },
      { binding: 1, resource: { buffer: b.materials } },
      { binding: 2, resource: { buffer: b.instances } },
      { binding: 3, resource: { buffer: b.dynPrev } },
      { binding: 4, resource: { buffer: b.meshInfo } },
      { binding: 5, resource: { buffer: b.lights } },
      { binding: 6, resource: samplers.linear },
      { binding: 7, resource: samplers.cmp },
      { binding: 8, resource: samplers.repeat },
    ],
  });
  return { frame, draw, frameBG };
}

export function createSamplers(device: GPUDevice): Ctx["samplers"] {
  return {
    linear: device.createSampler({ label: "linear", magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge", addressModeW: "clamp-to-edge" }),
    cmp: device.createSampler({ label: "cmp", magFilter: "linear", minFilter: "linear", compare: "greater-equal", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" }),
    repeat: device.createSampler({ label: "repeat", magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" }),
  };
}

export function headerFor(drawCapacity:number):string { return wgslHeader(drawCapacity); }
