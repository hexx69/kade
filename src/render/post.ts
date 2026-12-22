import { computePipeline, makeBgl, module, STAGE, type BglEntry, type Ctx } from "./ctx.ts";
import { HDR_FORMAT } from "./targets.ts";
import { PASS } from "./timing.ts";
import taaCode from "./shaders/taa.wgsl?raw";
import bloomCode from "./shaders/bloom.wgsl?raw";
import exposureCode from "./shaders/exposure.wgsl?raw";
import compositeCode from "./shaders/composite.wgsl?raw";
import type { Voxels } from "./voxel.ts";
import voxelGrid from "./shaders/voxel-grid.wgsl?raw";
import voxelReflection from "./shaders/voxel-reflection.wgsl?raw";
import probeSample from "./shaders/probe-sample.wgsl?raw";
import screenCode from "./shaders/screen.wgsl?raw";
import { Lens } from "./lens.ts";

interface Pass<T> { layout: GPUBindGroupLayout; pipeline: T }
type Raster = Pass<GPURenderPipeline>;
type Compute = Pass<GPUComputePipeline>;
const clear = { r: 0, g: 0, b: 0, a: 0 };

export class Post {
  private readonly c: Ctx;
  private readonly voxels: Voxels;
  private screen?: Compute;
  private lens?: Lens;
  get hasScreen(): boolean { return this.screen!==undefined; }
  get hasLens(): boolean { return this.lens!==undefined; }
  private bloom!: Raster;
  private down!: Raster;
  private up!: Raster;
  private exposure!: Compute;
  private composite!: Raster;
  private screenBG: GPUBindGroup[] = [];
  private bloomBG: GPUBindGroup[] = [];
  private levelBG: GPUBindGroup[] = [];
  private exposureBG: GPUBindGroup[] = [];
  private compositeBG: GPUBindGroup[] = [];
  private bloomD: GPURenderPassDescriptor[] = [];
  private upD: GPURenderPassDescriptor[] = [];
  private output: GPURenderPassColorAttachment = { view: undefined!, clearValue: clear, loadOp: "clear", storeOp: "store" };
  private outputD: GPURenderPassDescriptor[] = [];
  private screenD: GPUComputePassDescriptor = { label: "screen" };
  private exposureD: GPUComputePassDescriptor = { label: "exposure" };

  private constructor(c: Ctx, voxels: Voxels) { this.c = c; this.voxels = voxels; }

  static async create(c: Ctx, voxels: Voxels, step: (label: string) => void): Promise<Post> {
    const p = new Post(c, voxels), d = c.device;
    const F = STAGE.F, C = STAGE.C;
    const raster = async (entry: string, shader: Promise<GPUShaderModule>, entries: BglEntry[], format = HDR_FORMAT, add = false, history = false): Promise<Raster> => {
      const m = await shader;
      const layout = makeBgl(d, entry, entries);
      const blend = add ? { color: {srcFactor: "one", dstFactor: "one"}, alpha: {} } as const : undefined;
      const pipeline = await d.createRenderPipelineAsync({
        label: entry, layout: d.createPipelineLayout({bindGroupLayouts: [c.bgl.frame, layout]}),
        vertex: { module: m, entryPoint: "vs_full" },
        fragment: { module: m, entryPoint: entry, targets: history ? [{format:HDR_FORMAT},{format}] : [{ format, blend }] },
      });
      step(entry);
      return { layout, pipeline };
    };
    const compute = async (entry: string, code: string, entries: BglEntry[]): Promise<Compute> => {
      const layout = makeBgl(d, entry, entries);
      const m = await module(c, entry, code);
      const pipeline = await computePipeline(c, entry, m, entry, [c.bgl.frame, layout]);
      step(entry);
      return { layout, pipeline };
    };
    const bloomShader = module(c, "bloom", bloomCode);
    const bloomEntries: BglEntry[] = [[0,F,"t2"],[1,F,"sr"]];
    [p.screen, p.bloom, p.down, p.up, p.exposure, p.composite, p.lens] = await Promise.all([
      compute("screen", voxelGrid + "\n" + screenCode + "\n" + probeSample + "\n" + voxelReflection, [[0,C,"t2d"],[1,C,"t2"],[2,C,"t2"],[3,C,"t2"],[4,C,"st2:rgba16float"],[5,C,"st2:rgba16float"],[6,C,"st2:rgba16float"],[7,C,"sr"],[8,C,"sr"],[9,C,"sr"],[10,C,"sr"]]).catch(e=>{c.report("Ambient occlusion and reflections disabled: "+String(e),false);return undefined;}),
      raster("fs_down0", bloomShader, bloomEntries),
      raster("fs_down", bloomShader, bloomEntries),
      raster("fs_up", bloomShader, bloomEntries, HDR_FORMAT, true),
      compute("expose", exposureCode, [[0,C,"t2"],[1,C,"sw"]]),
      raster("fs_composite",module(c,"temporal present",taaCode,compositeCode),
        [[0,F,"t2"],[1,F,"t2d"],[2,F,"t2"],[3,F,"t2"],[4,F,"t2"],[5,F,"sr"],[6,F,"t2"]],c.gpu.format,false,true),
      Lens.create(c).catch(error=>{c.report("Depth of field disabled: "+String(error),false);return undefined;}),
    ]);
    p.rebuild();
    return p;
  }

  rebuild(): void {
    const c = this.c, t = c.t;
    this.lens?.rebuild();
    const group = (layout: GPUBindGroupLayout, ...resources: GPUBindingResource[]) =>
      c.device.createBindGroup({ layout, entries: resources.map((resource, binding) => ({ binding, resource })) });
    const desc = (view: GPUTextureView, loadOp: GPULoadOp = "clear"): GPURenderPassDescriptor =>
      ({ colorAttachments: [{ view, clearValue: clear, loadOp, storeOp: "store" }] });
    const expo = { buffer: c.b.exposure };
    for (let i = 0; i < 2; i++) {
      const hist = t.taaView[i ^ 1], cur = t.taaView[i];
      if(this.screen) this.screenBG[i] = group(this.screen.layout, t.depthView, t.nrView, hist, t.velView, t.aoView, t.ssrView, t.bounceView, {buffer:this.voxels.grid}, {buffer:this.voxels.probes[i]}, {buffer:c.b.clusterCount}, {buffer:c.b.clusterIdx});
      this.bloomBG[i]=group(this.bloom.layout,hist,expo);
      this.exposureBG[i]=group(this.exposure.layout,t.hdrView,expo);
      this.compositeBG[i]=group(this.composite.layout,t.hdrView,t.depthView,t.velView,hist,t.bloomView[0],expo,this.lens?.view??t.aoView);
      this.outputD[i]={
        colorAttachments:[{view:cur,clearValue:clear,loadOp:"clear",storeOp:"store"},this.output],
        timestampWrites:c.ts.both[PASS.composite],
      };
    }
    for (let i = 0; i < t.bloomView.length; i++) {
      this.bloomD[i] = desc(t.bloomView[i]);
      this.upD[i] = desc(t.bloomView[i], "load");
      this.levelBG[i] = group(this.down.layout, t.bloomView[i], expo);
    }
    this.bloomD[0].timestampWrites = c.ts.begin[PASS.bloom];
    this.upD[0].timestampWrites = c.ts.end[PASS.bloom];
    this.screenD.timestampWrites = c.ts.both[PASS.ssr];
    this.exposureD.timestampWrites = c.ts.both[PASS.exposure];
  }

  encodeEffects(enc: GPUCommandEncoder): void {
    if(!this.screen) return;
    const c = this.c;
    const p = enc.beginComputePass(this.screenD);
    p.setPipeline(this.screen.pipeline);
    p.setBindGroup(0, c.frameBG);
    p.setBindGroup(1, this.screenBG[c.parity]);
    const div=c.scale<.68?24:16;
    p.dispatchWorkgroups(Math.ceil(c.rw/div),Math.ceil(c.rh/div));
    p.end();
  }

  private draw(enc: GPUCommandEncoder, desc: GPURenderPassDescriptor, pass: Raster, bg: GPUBindGroup): void {
    const p = enc.beginRenderPass(desc);
    p.setPipeline(pass.pipeline);
    p.setBindGroup(0, this.c.frameBG);
    p.setBindGroup(1, bg);
    p.draw(3);
    p.end();
  }

  encodeFinish(enc: GPUCommandEncoder, bloom: boolean, lens: boolean): void {
    const c = this.c, i = c.parity;
    const e = enc.beginComputePass(this.exposureD);
    e.setPipeline(this.exposure.pipeline);
    e.setBindGroup(0, c.frameBG);
    e.setBindGroup(1, this.exposureBG[i]);
    e.dispatchWorkgroups(1);
    e.end();
    if(bloom) {
      this.draw(enc,this.bloomD[0],this.bloom,this.bloomBG[i]);
      for(let m=1;m<c.q.bloomMips;m++) this.draw(enc,this.bloomD[m],this.down,this.levelBG[m-1]);
      for(let m=c.q.bloomMips-1;m>0;m--) this.draw(enc,this.upD[m-1],this.up,this.levelBG[m]);
    }
    if(lens)this.lens?.encode(enc);
    this.output.view = c.gpu.context.getCurrentTexture().createView();
    this.draw(enc, this.outputD[i], this.composite, this.compositeBG[i]);
  }
}
