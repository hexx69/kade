// World passes: GPU culling, light clustering, shadow cascades, depth/normal/velocity prepass, main HDR pass.
import { MESH } from "../shared/contract.ts";
import { CLUSTER } from "./consts.ts";
import { computePipeline, makeBgl, module, STAGE, VERTEX_LAYOUT, type Ctx } from "./ctx.ts";
import { PASS } from "./timing.ts";
import { HDR_FORMAT } from "./targets.ts";
import cullWgsl from "./shaders/cull.wgsl?raw";
import lightsWgsl from "./shaders/lights.wgsl?raw";
import geomWgsl from "./shaders/geom.wgsl?raw";
import surfaceWgsl from "./shaders/surface.wgsl?raw";
import prepassWgsl from "./shaders/prepass.wgsl?raw";
import mainWgsl from "./shaders/main.wgsl?raw";

export class WorldPasses {
  private reset!: GPUComputePipeline; private cull!: GPUComputePipeline;
  private prep!: GPUComputePipeline; private assign!: GPUComputePipeline;
  private shadowPipe!: GPURenderPipeline; private prepassPipe!: GPURenderPipeline;
  private mainPipe!: GPURenderPipeline; private skyPipe!: GPURenderPipeline;
  private cullBGL: GPUBindGroupLayout; private lightBGL: GPUBindGroupLayout; readonly shadeBGL: GPUBindGroupLayout;
  private cullBG!: GPUBindGroup; private lightBG!: GPUBindGroup; private shadeBG!: GPUBindGroup; private drawBG!: GPUBindGroup;
  private dCull: GPUComputePassDescriptor; private dLights: GPUComputePassDescriptor;
  private dShadow: GPURenderPassDescriptor[] = [];
  private dPre!: GPURenderPassDescriptor; private dMain!: GPURenderPassDescriptor;

  private constructor(private c: Ctx) {
    const d = c.device;
    this.cullBGL = makeBgl(d, "cull", [[0, STAGE.C, "sw"], [1, STAGE.C, "sw"], [2, STAGE.C, "t2u"]]);
    this.lightBGL = makeBgl(d, "lights", [[0, STAGE.C, "sw"], [1, STAGE.C, "sw"], [2, STAGE.C, "sw"]]);
    this.shadeBGL = makeBgl(d, "shade", [[0, STAGE.F, "sr"], [1, STAGE.F, "sr"], [2, STAGE.F, "t2da"], [3, STAGE.F, "t2u"], [4, STAGE.F, "t2u"]]);
    this.dCull = { label: "cull" };
    this.dLights = { label: "lights" };
  }

  static async create(c: Ctx, step: (label: string) => void): Promise<WorldPasses> {
    const w = new WorldPasses(c);
    const d = c.device;
    const [mCull, mLights, mGeomShadow, mPre, mMain] = await Promise.all([
      module(c, "cull", cullWgsl), module(c, "lights", lightsWgsl),
      module(c, "shadow", geomWgsl), module(c, "prepass", geomWgsl, surfaceWgsl, prepassWgsl),
      module(c, "main", geomWgsl, surfaceWgsl, mainWgsl),
    ]);
    const frame = c.bgl.frame, draw = c.bgl.draw;
    const geomLayout = d.createPipelineLayout({ label: "geom", bindGroupLayouts: [frame, draw] });
    const mainLayout = d.createPipelineLayout({ label: "main", bindGroupLayouts: [frame, draw, w.shadeBGL] });
    const prim: GPUPrimitiveState = { topology: "triangle-list", cullMode: "back", frontFace: "ccw" };
    const jobs: Promise<void>[] = [];
    const run = <T>(label: string, p: Promise<T>, set: (v: T) => void) => jobs.push(p.then((v) => { set(v); step(label); }));
    run("cull", computePipeline(c, "cull-reset", mCull, "reset", [frame, w.cullBGL]), (v) => (w.reset = v));
    run("cull", computePipeline(c, "cull", mCull, "cull", [frame, w.cullBGL]), (v) => (w.cull = v));
    run("lights", computePipeline(c, "lights-prep", mLights, "prep", [frame, w.lightBGL]), (v) => (w.prep = v));
    run("lights", computePipeline(c, "lights-assign", mLights, "assign", [frame, w.lightBGL]), (v) => (w.assign = v));
    run("shadows", d.createRenderPipelineAsync({
      label: "shadow", layout: geomLayout,
      vertex: { module: mGeomShadow, entryPoint: "vs_shadow", buffers: [VERTEX_LAYOUT] },
      primitive: { ...prim, cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
    }), (v) => (w.shadowPipe = v));
    run("prepass", d.createRenderPipelineAsync({
      label: "prepass", layout: geomLayout,
      vertex: { module: mPre, entryPoint: "vs_main", buffers: [VERTEX_LAYOUT] },
      fragment: { module: mPre, entryPoint: "fs_prepass", targets: [{ format: "rgba16float" }, { format: "rg16float" }] },
      primitive: prim,
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
    }), (v) => (w.prepassPipe = v));
    run("main", d.createRenderPipelineAsync({
      label: "main", layout: mainLayout,
      vertex: { module: mMain, entryPoint: "vs_main", buffers: [VERTEX_LAYOUT] },
      fragment: { module: mMain, entryPoint: "fs_main", targets: [{ format: HDR_FORMAT }] },
      primitive: prim,
      depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
    }), (v) => (w.mainPipe = v));
    run("sky", d.createRenderPipelineAsync({
      label: "sky", layout: mainLayout,
      vertex: { module: mMain, entryPoint: "vs_sky" },
      fragment: { module: mMain, entryPoint: "fs_sky", targets: [{ format: HDR_FORMAT }] },
      primitive: { topology: "triangle-list" },
      depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
    }), (v) => (w.skyPipe = v));
    await Promise.all(jobs);
    w.rebuild();
    return w;
  }

  /** Bind groups and pass descriptors that reference size/quality dependent textures. */
  rebuild(): void {
    const c = this.c, d = c.device, t = c.t, b = c.b;
    this.cullBG = d.createBindGroup({ label: "cull", layout: this.cullBGL, entries: [
      { binding: 0, resource: { buffer: b.visible } }, { binding: 1, resource: { buffer: b.args } }, { binding: 2, resource: t.hizAll },
    ] });
    this.lightBG = d.createBindGroup({ label: "lights", layout: this.lightBGL, entries: [
      { binding: 0, resource: { buffer: b.clusterCount } }, { binding: 1, resource: { buffer: b.clusterIdx } }, { binding: 2, resource: { buffer: b.lightsView } },
    ] });
    this.shadeBG = d.createBindGroup({ label: "shade", layout: this.shadeBGL, entries: [
      { binding: 0, resource: { buffer: b.clusterCount } }, { binding: 1, resource: { buffer: b.clusterIdx } },
      { binding: 2, resource: t.shadowAll }, { binding: 3, resource: t.aoView }, { binding: 4, resource: t.ssrView },
    ] });
    this.drawBG = d.createBindGroup({ label: "draw", layout: c.bgl.draw, entries: [
      { binding: 0, resource: { buffer: b.visible } }, { binding: 1, resource: { buffer: b.drawParams, size: 16 } },
    ] });
    this.dShadow = [];
    for (let i = 0; i < 3; i++) {
      this.dShadow.push({
        label: "shadow" + i,
        colorAttachments: [],
        depthStencilAttachment: { view: t.shadowLayer[i], depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" },
      });
    }
    this.dPre = {
      label: "prepass",
      colorAttachments: [
        { view: t.nrView, clearValue: { r: 0, g: 1, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" },
        { view: t.velView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" },
      ],
      depthStencilAttachment: { view: t.depthView, depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" },
      timestampWrites: c.ts.both[PASS.prepass],
    };
    this.dMain = {
      label: "main",
      colorAttachments: [{ view: t.hdrView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" }],
      depthStencilAttachment: { view: t.depthView, depthReadOnly: true },
      timestampWrites: c.ts.both[PASS.main],
    };
  }

  encodeCull(enc: GPUCommandEncoder, total: number): void {
    const c = this.c;
    this.dCull.timestampWrites = c.ts.both[PASS.cull];
    const p = enc.beginComputePass(this.dCull);
    p.setBindGroup(0, c.frameBG);
    p.setBindGroup(1, this.cullBG);
    p.setPipeline(this.reset);
    p.dispatchWorkgroups(1);
    p.setPipeline(this.cull);
    p.dispatchWorkgroups(Math.max(1, Math.ceil(total / 64)));
    p.end();
  }

  encodeLights(enc: GPUCommandEncoder, lightCount: number): void {
    const c = this.c;
    this.dLights.timestampWrites = c.ts.both[PASS.lights];
    const p = enc.beginComputePass(this.dLights);
    p.setBindGroup(0, c.frameBG);
    p.setBindGroup(1, this.lightBG);
    p.setPipeline(this.prep);
    p.dispatchWorkgroups(Math.max(1, Math.ceil(lightCount / 64)));
    p.setPipeline(this.assign);
    p.dispatchWorkgroups(Math.ceil((CLUSTER.X * CLUSTER.Y * CLUSTER.Z) / 64));
    p.end();
  }

  private drawView(p: GPURenderPassEncoder, view: number): void {
    const c = this.c;
    for (let m = 0; m < MESH.COUNT; m++) {
      const k = view * MESH.COUNT + m;
      p.setBindGroup(1, this.drawBG, c.drawOffsets, k, 1);
      p.drawIndexedIndirect(c.b.args, k * 20);
    }
  }

  /** `mask` bit i set = cascade i is rendered this frame. */
  encodeShadows(enc: GPUCommandEncoder, mask: number): void {
    const c = this.c;
    let first = -1, last = -1;
    for (let i = 0; i < c.q.cascades; i++) if (mask & (1 << i)) { if (first < 0) first = i; last = i; }
    for (let i = 0; i < c.q.cascades; i++) {
      if (!(mask & (1 << i))) continue;
      const desc = this.dShadow[i];
      desc.timestampWrites = first === last ? c.ts.both[PASS.shadow] : i === first ? c.ts.begin[PASS.shadow] : i === last ? c.ts.end[PASS.shadow] : undefined;
      const p = enc.beginRenderPass(desc);
      p.setPipeline(this.shadowPipe);
      p.setBindGroup(0, c.frameBG);
      p.setVertexBuffer(0, c.b.vertex);
      p.setIndexBuffer(c.b.index, "uint32");
      this.drawView(p, i + 1);
      p.end();
    }
  }

  encodePrepass(enc: GPUCommandEncoder): void {
    const c = this.c;
    const p = enc.beginRenderPass(this.dPre);
    p.setPipeline(this.prepassPipe);
    p.setBindGroup(0, c.frameBG);
    p.setVertexBuffer(0, c.b.vertex);
    p.setIndexBuffer(c.b.index, "uint32");
    p.setViewport(0, 0, c.rw, c.rh, 0, 1);
    p.setScissorRect(0, 0, c.rw, c.rh);
    this.drawView(p, 0);
    p.end();
  }

  encodeMain(enc: GPUCommandEncoder): void {
    const c = this.c;
    const p = enc.beginRenderPass(this.dMain);
    p.setViewport(0, 0, c.rw, c.rh, 0, 1);
    p.setScissorRect(0, 0, c.rw, c.rh);
    p.setBindGroup(0, c.frameBG);
    p.setBindGroup(2, this.shadeBG);
    p.setPipeline(this.mainPipe);
    p.setVertexBuffer(0, c.b.vertex);
    p.setIndexBuffer(c.b.index, "uint32");
    this.drawView(p, 0);
    p.setPipeline(this.skyPipe);
    p.setBindGroup(1, this.drawBG, c.drawOffsets, 0, 1);
    p.draw(3);
    p.end();
  }
}
