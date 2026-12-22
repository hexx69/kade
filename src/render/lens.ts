import { computePipeline, makeBgl, module, STAGE, type BglEntry, type Ctx } from "./ctx.ts";
import lensCode from "./shaders/lens.wgsl?raw";

interface LensPass {
  pipeline: GPUComputePipeline;
  group: GPUBindGroup;
  descriptor: GPUComputePassDescriptor;
}

const STORAGE = "st2:rgba16float" as const;

export class Lens {
  private textures: GPUTexture[] = [];
  private passes: LensPass[] = [];
  private x = 1;
  private y = 1;
  view!: GPUTextureView;

  private readonly c: Ctx;
  private readonly layouts: GPUBindGroupLayout[];
  private readonly pipelines: GPUComputePipeline[];

  private constructor(c:Ctx,layouts:GPUBindGroupLayout[],pipelines:GPUComputePipeline[]) {
    this.c=c;
    this.layouts=layouts;
    this.pipelines=pipelines;
  }

  static async create(c:Ctx):Promise<Lens> {
    const f=STAGE.C, m=await module(c,"depth of field",lensCode);
    const entries:BglEntry[][]=[
      [[0,f,"t2"],[1,f,"t2d"],[2,f,"t2"],[3,f,STORAGE]],
      [[4,f,"t2"],[5,f,STORAGE],[6,f,STORAGE]],
      [[7,f,"t2"],[8,f,"t2"],[9,f,STORAGE]],
    ];
    const names=["lensPrefilter","lensGather","lensFill"];
    const layouts=entries.map((entry,i)=>makeBgl(c.device,names[i],entry));
    const pipelines=await Promise.all(names.map((name,i)=>computePipeline(c,name,m,name,[c.bgl.frame,layouts[i]])));
    return new Lens(c,layouts,pipelines);
  }

  rebuild():void {
    const {device:d,t}=this.c;
    for(const texture of this.textures)texture.destroy();
    const size:[number,number]=[t.halfW,t.halfH];
    const usage=GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING;
    this.textures=["lens prefilter","lens foreground","lens background","lens fill"].map(label=>
      d.createTexture({label,size,format:"rgba16float",usage}));
    const [pref,near,far,filled]=this.textures.map(texture=>texture.createView());
    this.view=filled;
    this.x=Math.ceil(size[0]/8);
    this.y=Math.ceil(size[1]/8);
    const resources=[
      [t.hdrView,t.depthView,t.bloomView[0],pref],[pref,near,far],[near,far,filled],
    ];
    const firstBinding=[0,4,7];
    this.passes=this.pipelines.map((pipeline,i)=>({
      pipeline,
      group:d.createBindGroup({layout:this.layouts[i],entries:resources[i].map((resource,j)=>({binding:firstBinding[i]+j,resource}))}),
      descriptor:{label:pipeline.label},
    }));
  }

  encode(encoder:GPUCommandEncoder):void {
    for(let i=0;i<this.passes.length;i++) {
      const pass=this.passes[i];
      const compute=encoder.beginComputePass(pass.descriptor);
      compute.setPipeline(pass.pipeline);
      compute.setBindGroup(0,this.c.frameBG);
      compute.setBindGroup(1,pass.group);
      compute.dispatchWorkgroups(this.x,this.y);
      compute.end();
    }
  }
}
