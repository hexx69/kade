import { computePipeline, makeBgl, module, STAGE, type Ctx } from "./ctx.ts";
import { PASS } from "./timing.ts";
import state from "./shaders/sway-state.wgsl?raw";
import source from "./shaders/sway.wgsl?raw";

export class Sway {
  private readonly c: Ctx;
  private readonly pipe: GPUComputePipeline;
  private readonly group: GPUBindGroup;
  private readonly descriptor: GPUComputePassDescriptor;

  private constructor(c: Ctx, pipe: GPUComputePipeline) {
    this.c=c; this.pipe=pipe;
    this.descriptor={label:"sway springs",timestampWrites:c.ts.both[PASS.springs]};
    this.group=c.device.createBindGroup({
      layout:pipe.getBindGroupLayout(1),entries:[{binding:0,resource:{buffer:c.b.sway}}],
    });
  }

  static async create(c: Ctx, progress: (label:string)=>void): Promise<Sway> {
    const layout=makeBgl(c.device,"spring state",[[0,STAGE.C,"sw"]]);
    const code=await module(c,"sway springs",state,source);
    const pipe=await computePipeline(c,"solve sway",code,"integrateSway",[c.bgl.frame,layout]);
    progress("Sway springs");
    return new Sway(c,pipe);
  }

  encode(enc: GPUCommandEncoder, count: number): void {
    if (count===0) return;
    const p=enc.beginComputePass(this.descriptor);
    p.setPipeline(this.pipe);
    p.setBindGroup(0,this.c.frameBG);
    p.setBindGroup(1,this.group);
    p.dispatchWorkgroups(Math.ceil(count/64));
    p.end();
  }
}
