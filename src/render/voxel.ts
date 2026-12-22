import { computePipeline, makeBgl, module, STAGE, type Ctx } from "./ctx.ts";
import { PASS } from "./timing.ts";
import grid from "./shaders/voxel-grid.wgsl?raw";
import build from "./shaders/voxel-build.wgsl?raw";
import shelterSource from "./shaders/shelter.wgsl?raw";
import trace from "./shaders/voxel-trace.wgsl?raw";

export class Voxels {
  readonly grid: GPUBuffer;
  readonly probes: GPUBuffer[];
  private readonly c: Ctx;
  private readonly build?: GPUComputePipeline;
  private readonly shelter?: GPUComputePipeline;
  private readonly shelterGroup?: GPUBindGroup;
  private readonly trace?: GPUComputePipeline;
  private readonly gridBG?: GPUBindGroup;
  private readonly traceBG: GPUBindGroup[]=[];
  private readonly buildPass: GPUComputePassDescriptor = { label: "voxelize" };
  private readonly tracePass: GPUComputePassDescriptor = { label: "trace irradiance" };

  private constructor(c: Ctx, buffer: GPUBuffer, probes: GPUBuffer[], builder?: GPUComputePipeline, tracer?: GPUComputePipeline, shelter?: GPUComputePipeline) {
    this.c = c; this.grid = buffer; this.probes = probes; this.build = builder; this.trace = tracer;
    if(!builder || !tracer || !shelter) return;
    const resource = { buffer };
    this.shelter=shelter;
    this.shelterGroup=c.device.createBindGroup({layout:shelter.getBindGroupLayout(1),entries:[
      {binding:0,resource},{binding:1,resource:{buffer:c.b.shelter}},
    ]});
    this.gridBG = c.device.createBindGroup({layout:builder.getBindGroupLayout(1), entries:[
      {binding:0,resource},{binding:1,resource:{buffer:c.b.cullScratch}},
    ]});
    this.traceBG = probes.map((current,i) => c.device.createBindGroup({layout:tracer.getBindGroupLayout(1), entries:[
      {binding:0,resource}, {binding:1,resource:{buffer:probes[i^1]}}, {binding:2,resource:{buffer:current}},
    ]}));
  }

  static async create(c: Ctx, progress: (label: string) => void): Promise<Voxels> {
    const d = c.device, storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const buffer = d.createBuffer({ label:"voxel occupancy",size:2*64*20*64*4, usage:storage });
    const probes = Array.from({length:2}, () => d.createBuffer({label:"irradiance lobes",size:2*16*5*16*6*16,
      usage:storage | GPUBufferUsage.COPY_SRC}));
    const buildLayout = makeBgl(d,"voxelize",[[0,STAGE.C,"sw"],[1,STAGE.C,"sr"]]);
    const traceLayout = makeBgl(d,"trace irradiance",[[0,STAGE.C,"sr"],[1,STAGE.C,"sr"],[2,STAGE.C,"sw"]]);
    const shelterLayout=makeBgl(d,"rain shelter",[[0,STAGE.C,"sr"],[1,STAGE.C,"sw"]]);
    try {
    const [bm,tm,sm] = await Promise.all([module(c,"voxelize",grid,build), module(c,"irradiance",grid,trace),module(c,"roof exposure",grid,shelterSource)]);
    const [bp,tp,sp] = await Promise.all([
      computePipeline(c,"voxelize",bm,"voxelize",[c.bgl.frame,buildLayout]),
      computePipeline(c,"irradiance",tm,"probeTrace",[c.bgl.frame,traceLayout]),
      computePipeline(c,"roof exposure",sm,"mapShelter",[c.bgl.frame,shelterLayout]),
    ]);
    progress("Voxel irradiance");
    return new Voxels(c,buffer,probes,bp,tp,sp);
    } catch(e) {
      c.report("Voxel irradiance disabled: "+String(e),false);
      return new Voxels(c,buffer,probes);
    }
  }

  encode(enc: GPUCommandEncoder, count: number, reset: boolean, probeCount: number): void {
    if(!this.build || !this.trace || !this.shelter) return;
    const c = this.c;
    if (!reset && probeCount === 0) {
      const current = this.probes[c.parity];
      enc.copyBufferToBuffer(this.probes[c.parity ^ 1], 0, current, 0, current.size);
      return;
    }
    this.buildPass.timestampWrites=c.ts.begin[PASS.irradiance];
    this.tracePass.timestampWrites=reset?c.ts.end[PASS.irradiance]:c.ts.both[PASS.irradiance];
    if (reset) {
      enc.clearBuffer(this.grid);
      enc.clearBuffer(this.probes[0]);
      enc.clearBuffer(this.probes[1]);
      const pass = enc.beginComputePass(this.buildPass);
      pass.setPipeline(this.build);
      pass.setBindGroup(0,c.frameBG);
      pass.setBindGroup(1,this.gridBG!);
      pass.dispatchWorkgroups(Math.max(1, Math.ceil(count/64)));
      pass.end();
      const roof=enc.beginComputePass();
      roof.setPipeline(this.shelter);
      roof.setBindGroup(0,c.frameBG);
      roof.setBindGroup(1,this.shelterGroup!);
      roof.dispatchWorkgroups(8,8,2);
      roof.end();
    }
    const pass = enc.beginComputePass(this.tracePass);
    pass.setPipeline(this.trace);
    pass.setBindGroup(0,c.frameBG);
    pass.setBindGroup(1,this.traceBG[c.parity]);
    pass.dispatchWorkgroups(40);
    pass.end();
  }
}
