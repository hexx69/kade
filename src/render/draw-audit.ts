import { I, INSTANCE_WORDS, MESH } from "../shared/contract.ts";
import type { PackMesh } from "../shared/assets.ts";
import { BUILTIN_GLASS_MESHES, CULL_INSTANCE_BITS, DYN_BASE, NUM_VIEWS, TOTAL_INSTANCES, VIEW_VISIBLE } from "./consts.ts";
import type { Ctx } from "./ctx.ts";
import type { CamState } from "./scene.ts";

export interface AuditMesh { mesh: PackMesh; level: number }

interface Bucket {
  mesh: string;
  level: number;
  instances: number;
  triangles: number;
  glassTriangles: number;
  nearMetres: number;
  farMetres: number;
  screenLimit: number;
  maximumRatio: number;
}

const builtIns=new Map<number,string>(Object.entries(MESH).map(([name,id])=>[id,name]));
const indexMask=(1<<CULL_INSTANCE_BITS)-1;

/** One live indirect draw readback on demand in Vite development builds. */
export class DrawAudit {
  private readonly c: Ctx;
  private readonly meshes: readonly AuditMesh[];
  private readonly buffer: GPUBuffer;
  private readonly glassAt: number;
  private readonly visibleAt: number;
  private readonly offsetsAt: number;
  private readonly instancesAt: number;
  private readonly shadowsAt: number;
  private readonly camera=new Float64Array(3);
  private tanHalf=0;
  private drawCount=0;
  private dynamicAt=0;
  private viewMask=0;
  private requested=false;
  private reading=false;

  constructor(c:Ctx,meshes:readonly AuditMesh[]) {
    this.c=c;
    this.meshes=meshes;
    this.glassAt=c.drawCapacity*20;
    this.visibleAt=this.glassAt*2;
    this.offsetsAt=this.visibleAt+VIEW_VISIBLE*4;
    this.instancesAt=this.offsetsAt+c.drawCapacity*4;
    this.shadowsAt=this.instancesAt+TOTAL_INSTANCES*INSTANCE_WORDS*4;
    this.buffer=c.device.createBuffer({
      label:"one-frame draw bucket readback",
      size:this.shadowsAt+(NUM_VIEWS-1)*this.glassAt,
      usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ,
    });
  }

  request():void { this.requested=true; }

  encode(enc:GPUCommandEncoder,cam:CamState,fov:number,staticCount:number,dynamicCount:number,viewMask:number):boolean {
    if(!this.requested || this.reading)return false;
    this.requested=false;
    this.reading=true;
    this.camera[0]=cam.x; this.camera[1]=cam.y; this.camera[2]=cam.z;
    this.tanHalf=Math.tan(fov*.5);
    const c=this.c;
    this.drawCount=c.drawCount;
    this.viewMask=viewMask;
    const input=c.b;
    enc.copyBufferToBuffer(input.args,0,this.buffer,0,this.glassAt);
    enc.copyBufferToBuffer(input.args,NUM_VIEWS*this.glassAt,this.buffer,this.glassAt,this.glassAt);
    enc.copyBufferToBuffer(input.args,this.glassAt,this.buffer,this.shadowsAt,(NUM_VIEWS-1)*this.glassAt);
    enc.copyBufferToBuffer(input.visible,0,this.buffer,this.visibleAt,VIEW_VISIBLE*4);
    enc.copyBufferToBuffer(input.cullScratch,0,this.buffer,this.offsetsAt,c.drawCapacity*4);
    this.dynamicAt=this.instancesAt+staticCount*INSTANCE_WORDS*4;
    if(staticCount>0)enc.copyBufferToBuffer(input.instances,0,this.buffer,this.instancesAt,staticCount*INSTANCE_WORDS*4);
    if(dynamicCount>0)enc.copyBufferToBuffer(input.instances,DYN_BASE*INSTANCE_WORDS*4,this.buffer,this.dynamicAt,dynamicCount*INSTANCE_WORDS*4);
    return true;
  }

  readSubmitted():void {
    void this.buffer.mapAsync(GPUMapMode.READ).then(this.read,this.failed);
  }

  private readonly failed=(error:unknown):void=>{
    this.reading=false;
    this.c.report("Draw bucket readback failed. "+String(error),false);
  };

  private readonly read=():void=>{
    try {
      this.summarise(this.buffer.getMappedRange());
    } catch(error) {
      this.failed(error);
    } finally {
      this.buffer.unmap();
      this.reading=false;
    }
  };

  private summarise(bytes:ArrayBuffer):void {
    const draws=new Uint32Array(bytes);
    const values=new Float32Array(bytes);
    const glass=this.glassAt/4, visible=this.visibleAt/4, offsets=this.offsetsAt/4;
    const main:Bucket[]=[], masked:Bucket[]=[], transparent:Bucket[]=[];
    const seen=new Map<number,number>();
    let opaqueTriangles=0,maskedTriangles=0,glassTriangles=0,decalTriangles=0;
    let ditherPairs=0,repeated=0,lodViolations=0;
    for(let bucket=0;bucket<this.drawCount;bucket++){
      const at=bucket*5, count=draws[at+1];
      if(!count)continue;
      const entry=this.meshes[bucket], lod=entry?.level??0;
      const mesh=entry?.mesh;
      const limit=mesh?.lods[lod].screen??1;
      let near=Infinity, far=0, maximumRatio=0;
      for(let n=0;n<count;n++) {
        const record=draws[visible+draws[offsets+bucket]+n];
        const id=record&indexMask, fade=record>>>CULL_INSTANCE_BITS;
        const previous=seen.get(id);
        if(previous!==undefined) {
          if((previous&768)>0 && (fade&768)>0 && ((previous^fade)&768)===768)ditherPairs++;
          else repeated++;
        }
        seen.set(id,fade);
        const base=id<DYN_BASE ? this.instancesAt/4+id*INSTANCE_WORDS :
          this.dynamicAt/4+(id-DYN_BASE)*INSTANCE_WORDS;
        let x=values[base+I.POS], y=values[base+I.POS+1], z=values[base+I.POS+2],radius=0;
        if(mesh) {
          const skinned=mesh.category==="character" && mesh.slot!=="accessory";
          const sx=skinned?1.4:values[base+I.SCALE];
          const sy=skinned?1.4:values[base+I.SCALE+1];
          const sz=skinned?1.4:values[base+I.SCALE+2];
          radius=Math.hypot((mesh.max[0]-mesh.min[0])*sx,(mesh.max[1]-mesh.min[1])*sy,
            (mesh.max[2]-mesh.min[2])*sz)*.5*(skinned?1.12:1);
          if(!skinned) {
            const px=(mesh.max[0]+mesh.min[0])*sx*.5;
            const py=(mesh.max[1]+mesh.min[1])*sy*.5;
            const pz=(mesh.max[2]+mesh.min[2])*sz*.5;
            const qx=values[base+I.ROT], qy=values[base+I.ROT+1], qz=values[base+I.ROT+2],qw=values[base+I.ROT+3];
            const tx=2*(qy*pz-qz*py),ty=2*(qz*px-qx*pz),tz=2*(qx*py-qy*px);
            x+=px+qw*tx+qy*tz-qz*ty;
            y+=py+qw*ty+qz*tx-qx*tz;
            z+=pz+qw*tz+qx*ty-qy*tx;
          }
        }
        const distance=Math.hypot(x-this.camera[0],y-this.camera[1],z-this.camera[2]);
        near=Math.min(near,distance); far=Math.max(far,distance);
        if(lod>0) {
          const ratio=radius/Math.max(.1,distance*this.tanHalf)/Math.max(.001,limit);
          maximumRatio=Math.max(maximumRatio,ratio);
          if(ratio>1.001)lodViolations++;
        }
      }
      const tris=draws[at]*count/3;
      const translucent=draws[glass+at]*draws[glass+at+1]/3;
      if(this.c.decals[bucket]) { decalTriangles+=tris; continue; }
      const alias=BUILTIN_GLASS_MESHES[bucket-MESH.COUNT];
      const name=mesh?.name??(alias===undefined?builtIns.get(bucket):builtIns.get(alias)+" glass")??"Unknown built-in";
      const result={mesh:name,level:lod,instances:count,triangles:tris,glassTriangles:translucent,
        nearMetres:near,farMetres:far,screenLimit:limit,maximumRatio};
      if(tris>0){main.push(result);opaqueTriangles+=tris;}
      if(tris>0 && this.c.cards[bucket]){masked.push(result);maskedTriangles+=tris;}
      if(translucent>0){transparent.push(result);glassTriangles+=translucent;}
    }
    main.sort((a,b)=>b.triangles-a.triangles);
    masked.sort((a,b)=>b.triangles-a.triangles);
    transparent.sort((a,b)=>b.glassTriangles-a.glassTriangles);
    const shadowMasked=[];
    for(let view=1;view<NUM_VIEWS;view++) {
      if((this.viewMask&(1<<view))===0)continue;
      const start=(this.shadowsAt+(view-1)*this.glassAt)/4;
      for(let bucket=0;bucket<this.drawCount;bucket++) {
        if(!this.c.cards[bucket])continue;
        const at=start+bucket*5, instances=draws[at+1];
        if(!instances)continue;
        const entry=this.meshes[bucket];
        shadowMasked.push({
          cascade:(view-1)%3,static:view>=4,mesh:entry?.mesh.name??builtIns.get(bucket),
          level:entry?.level??0,instances,triangles:draws[at]*instances/3,
        });
      }
    }
    console.info("Draw buckets", JSON.stringify({
      camera:Array.from(this.camera),opaqueTriangles,maskedTriangles,glassTriangles,decalTriangles,
      ditherPairs,repeated,lodViolations,main:main.slice(0,20),masked:masked.slice(0,20),
      transparent:transparent.slice(0,20),shadowMasked,
    }));
  }
}
