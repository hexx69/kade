import { I, INSTANCE_WORDS } from "../shared/contract.ts";
import { CLOTH_JOB_SIZE, CLOTH_JOBS, CLOTH_PEOPLE } from "./consts.ts";
import { CLOTH_NODE_BYTES, type ClothGraph } from "./cloth-graph.ts";
import { computePipeline, makeBgl, module, STAGE, type Ctx } from "./ctx.ts";
import { PASS } from "./timing.ts";
import rest from "./shaders/rig-rest.wgsl?raw";
import springs from "./shaders/sway-state.wgsl?raw";
import clothCode from "./shaders/cloth.wgsl?raw";

const PART_LIMIT=CLOTH_JOBS/CLOTH_PEOPLE;
const GRAPH_CAPACITY=64_000;
interface Shape { first: number; count: number }

export class Cloth {
  private readonly c: Ctx;
  private readonly graph: GPUBuffer;
  private readonly jobs: GPUBuffer;
  private readonly predict: GPUComputePipeline;
  private readonly constrain: GPUComputePipeline;
  private readonly stateGroup: GPUBindGroup;
  private readonly frameGroup: GPUBindGroup;
  private readonly shapes = new Map<number,Shape>();
  private readonly roots = new Int32Array(CLOTH_PEOPLE);
  private readonly distances = new Float32Array(CLOTH_PEOPLE);
  private readonly items = new Int32Array(CLOTH_JOBS);
  private readonly meshes = new Uint32Array(CLOTH_JOBS);
  private readonly partCounts = new Uint8Array(CLOTH_PEOPLE);
  private readonly lastEntity = new Uint32Array(CLOTH_JOBS);
  private readonly lastMesh = new Uint32Array(CLOTH_JOBS);
  private readonly claimed = new Uint8Array(CLOTH_JOBS);
  private readonly assignments = new Int32Array(CLOTH_JOBS);
  private readonly upload = new Uint32Array(CLOTH_JOBS*8);
  private graphAt = 0;
  private active = 0;
  private readonly pass: GPUComputePassDescriptor;

  private constructor(c: Ctx, layout: GPUBindGroupLayout, predict: GPUComputePipeline, constrain: GPUComputePipeline) {
    this.c=c; this.predict=predict; this.constrain=constrain;
    this.pass={label:"loose cloth",timestampWrites:c.ts.both[PASS.cloth]};
    const d=c.device, usage=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST;
    this.graph=d.createBuffer({label:"cloth rest graph",size:GRAPH_CAPACITY*CLOTH_NODE_BYTES,usage});
    this.jobs=d.createBuffer({label:"cloth work items",size:this.upload.byteLength,usage});
    const state=d.createBuffer({label:"cloth state",size:CLOTH_JOBS*CLOTH_JOB_SIZE*32,usage});
    const projected=d.createBuffer({label:"cloth predicted positions",size:CLOTH_JOBS*CLOTH_JOB_SIZE*64,usage});
    const resources=[this.graph,this.jobs,state,projected,c.b.cloth];
    this.stateGroup=d.createBindGroup({layout:predict.getBindGroupLayout(1),entries:resources.map((buffer,binding)=>({binding,resource:{buffer}}))});
    this.frameGroup=d.createBindGroup({layout,entries:[{binding:0,resource:{buffer:c.b.frame}},{binding:2,resource:{buffer:c.b.instances}}]});
  }

  static async create(c: Ctx, progress: (label:string)=>void): Promise<Cloth> {
    const d=c.device;
    const frame=makeBgl(d,"cloth frame",[[0,STAGE.C,"ub"],[2,STAGE.C,"sr"]]);
    const buffers=makeBgl(d,"cloth solver",[[0,STAGE.C,"sr"],[1,STAGE.C,"sr"],[2,STAGE.C,"sw"],[3,STAGE.C,"sw"],[4,STAGE.C,"sw"]]);
    const shader=await module(c,"loose cloth",rest,springs,clothCode);
    const [predict,constrain]=await Promise.all([
      computePipeline(c,"predict cloth",shader,"predict",[frame,buffers]),
      computePipeline(c,"constrain cloth",shader,"constrain",[frame,buffers]),
    ]);
    progress("Loose cloth");
    return new Cloth(c,frame,predict,constrain);
  }

  add(mesh: number, graph: ClothGraph): boolean {
    if(this.graphAt+graph.count>GRAPH_CAPACITY) return false;
    this.c.device.queue.writeBuffer(this.graph,this.graphAt*CLOTH_NODE_BYTES,graph.data);
    this.shapes.set(mesh,{first:this.graphAt,count:graph.count});
    this.graphAt+=graph.count;
    return true;
  }

  begin(): void {
    this.roots.fill(-1);this.distances.fill(Infinity);this.partCounts.fill(0);
    this.claimed.fill(0);this.assignments.fill(-1);this.upload.fill(0);
    this.active=0;
  }

  choose(root: number, dest: number, mesh: number, distance: number): void {
    if(distance>25 || !this.shapes.has(mesh)) return;
    let slot=-1, furthest=0;
    for(let i=0;i<CLOTH_PEOPLE;i++) {
      if(this.roots[i]===root) { slot=i; break; }
      if(this.distances[i]>this.distances[furthest]) furthest=i;
    }
    if(slot<0) {
      if(distance>=this.distances[furthest]) return;
      slot=furthest;this.roots[slot]=root;this.distances[slot]=distance;this.partCounts[slot]=0;
    }
    const n=this.partCounts[slot];
    if(n>=PART_LIMIT) return;
    const index=slot*PART_LIMIT+n;
    this.items[index]=dest; this.meshes[index]=mesh;
    this.partCounts[slot]=n+1;
  }

  finish(instances: Uint32Array, rig: Uint32Array): void {
    for(let p=0;p<CLOTH_PEOPLE;p++) for(let j=0;j<this.partCounts[p];j++) {
      const i=p*PART_LIMIT+j;
      const entity=instances[this.roots[p]*INSTANCE_WORDS+I.ENTITY];
      for(let slot=0;slot<CLOTH_JOBS;slot++) {
        if(!this.claimed[slot] && this.lastEntity[slot]===entity && this.lastMesh[slot]===this.meshes[i]) {
          this.claimed[slot]=1;this.assignments[i]=slot;break;
        }
      }
    }
    for(let p=0;p<CLOTH_PEOPLE;p++) for(let j=0;j<this.partCounts[p];j++) {
      const i=p*PART_LIMIT+j;
      let slot=this.assignments[i];
      const reset = slot<0;
      if(reset) {
        slot=this.claimed.indexOf(0);
        if(slot<0) continue;
        this.claimed[slot]=1;
      }
      this.lastEntity[slot]=instances[this.roots[p]*INSTANCE_WORDS+I.ENTITY];
      this.lastMesh[slot]=this.meshes[i];
      const shape=this.shapes.get(this.meshes[i])!;
      const index=slot*8;
      this.upload[index]=shape.count; this.upload[index+1]=shape.first; this.upload[index+2]=this.roots[p];
      this.upload[index+3]=+reset;
      rig[this.items[i]*8+1]=slot+1;
      this.active=Math.max(this.active,slot+1);
    }
    for(let j=0;j<CLOTH_JOBS;j++) if(!this.claimed[j]) {
      this.lastEntity[j]=0; this.lastMesh[j]=0;
    }
    if(this.active) this.c.device.queue.writeBuffer(this.jobs,0,this.upload,0,this.active*8);
  }

  encode(enc: GPUCommandEncoder): void {
    if(!this.active) return;
    const pass=enc.beginComputePass(this.pass);
    pass.setPipeline(this.predict);
    pass.setBindGroup(0,this.frameGroup);
    pass.setBindGroup(1,this.stateGroup);
    pass.dispatchWorkgroups(CLOTH_JOB_SIZE/64,this.active);
    pass.setPipeline(this.constrain);
    pass.dispatchWorkgroups(CLOTH_JOB_SIZE/64,this.active);
    pass.end();
  }
}
