import { computePipeline, makeBgl, module, STAGE, type Ctx } from "./ctx.ts";
import { PASS } from "./timing.ts";
import source from "./shaders/hiz.wgsl?raw";

export class HiZ {
  private readonly c: Ctx;
  private readonly init: GPUComputePipeline;
  private readonly reduce: GPUComputePipeline;
  private readonly desc:GPUComputePassDescriptor;
  private first!: GPUBindGroup;
  private groups: GPUBindGroup[] = [];
  written = false;

  private constructor(c: Ctx, init: GPUComputePipeline, reduce: GPUComputePipeline) {
    this.c=c; this.init=init; this.reduce=reduce;
    this.desc={label:"hierarchical Z",timestampWrites:c.ts.both[PASS.hiz]};
    this.rebuild();
  }
  static async create(c: Ctx, progress: (label:string)=>void): Promise<HiZ> {
    const shader=await module(c,"hierarchical Z",source);
    const copier=makeBgl(c.device,"depth level zero",[[0,STAGE.C,"t2d"],[2,STAGE.C,"st2:r32float"]]);
    const reducer=makeBgl(c.device,"reduce depth",[[1,STAGE.C,"t2u"],[2,STAGE.C,"st2:r32float"]]);
    const [init,reduce]=await Promise.all([
      computePipeline(c,"copy depth",shader,"depthCopy",[c.bgl.frame,copier]),
      computePipeline(c,"reduce depth",shader,"minDepth",[c.bgl.frame,reducer]),
    ]);
    progress("Hierarchical depth");
    return new HiZ(c,init,reduce);
  }
  rebuild(): void {
    const {device,t}=this.c;
    this.first=device.createBindGroup({layout:this.init.getBindGroupLayout(1),entries:[
      {binding:0,resource:t.depthView},{binding:2,resource:t.hizMipViews[0]},
    ]});
    this.groups=t.hizMipViews.slice(1).map((view,i)=>device.createBindGroup({
      layout:this.reduce.getBindGroupLayout(1),entries:[{binding:1,resource:t.hizMipViews[i]},{binding:2,resource:view}],
    }));
    this.written=false;
  }
  encode(enc: GPUCommandEncoder): void {
    const c=this.c;
    const pass=enc.beginComputePass(this.desc);
    pass.setPipeline(this.init);
    pass.setBindGroup(0,c.frameBG);
    pass.setBindGroup(1,this.first);
    pass.dispatchWorkgroups(Math.ceil(c.outW/8),Math.ceil(c.outH/8));
    pass.setPipeline(this.reduce);
    for(let i=0;i<this.groups.length;i++) {
      pass.setBindGroup(1,this.groups[i]);
      const factor=2**(i+1);
      pass.dispatchWorkgroups(Math.ceil(Math.max(1,Math.floor(c.outW/factor))/8),Math.ceil(Math.max(1,Math.floor(c.outH/factor))/8));
    }
    pass.end();
    this.written=true;
  }
}
