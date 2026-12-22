import { BONE, ERA, FLAG, I, INSTANCE_WORDS, LOOK_SHIFT, MATERIAL, MESH_ASSET_BASE } from "../shared/contract.ts";
import { MAX_LODS, SKIN_BYTES, VERTEX_BYTES, type PackIndex, type PackLod, type PackLook, type PackManifest, type PackMesh } from "../shared/assets.ts";
import { ASSET_MESH_SLOTS, GEOMETRY_STRIDE, INDEX_CAPACITY, MATERIAL_SLOTS, NUM_VIEWS, VERTEX_CAPACITY, RENDER_DYNAMIC } from "./consts.ts";
import type { AuditMesh } from "./draw-audit.ts";
import type { Ctx } from "./ctx.ts";
import type { Cloth } from "./cloth.ts";
import { clothGraph } from "./cloth-graph.ts";
import type { Snapshots } from "./scene.ts";
import { LookRoster } from "./look-roster.ts";

const LAYERS_SMALL = 96, LAYERS_LARGE = 12;
const KPK_HEADER = 8;
const KPK_ALIGNMENT = 256;
const UPLOAD_BYTES = 4 * 1024 * 1024;
const UPLOAD_MS = 2;
const profileUploads=import.meta.env.VITE_KADE_UPLOAD_PROFILE==="1";
type SurfaceRef = { size: number; layer: number; metres: number };
const KIND = { opaque: 0, masked: 1, glass: 2, skin: 3, hair: 4, cloth: 5, carpaint: 6 };
const bad = (reason: string): never => { throw new Error(reason); };
const whole = (n: number, max: number): boolean => Number.isSafeInteger(n) && n >= 0 && n <= max;

function surfaceBytes(side: number): number {
  let bytes=0;
  for(let size=side;size>=1;size>>=1) bytes+=Math.max(1,size>>2)**2*32;
  return bytes;
}

function reserveLayers(manifest?: PackManifest): number[] {
  const capacity=[12,1];
  if(!Array.isArray(manifest?.packs))return capacity;
  const smallBytes=surfaceBytes(1024), largeBytes=surfaceBytes(2048);
  let small=0,large=0;
  for(const pack of manifest.packs) {
    if(!whole(pack.bytes,Number.MAX_SAFE_INTEGER))continue;
    small+=Math.floor(pack.bytes/smallBytes);
    large+=Math.floor(pack.bytes/largeBytes);
  }
  capacity[0]=Math.max(capacity[0],Math.min(LAYERS_SMALL,small));
  capacity[1]=Math.max(capacity[1],Math.min(LAYERS_LARGE,large));
  return capacity;
}

class UploadSlice {
  private started=performance.now();
  private bytes=0;
  private scope=false;
  private failure: GPUError|null=null;
  private readonly device:GPUDevice;
  private readonly nextFrame?:()=>Promise<void>;
  private readonly trace=profileUploads?[] as {step:string; at:number; bytes:number}[]:undefined;
  constructor(device:GPUDevice,nextFrame?:()=>Promise<void>) {
    this.device=device;
    this.nextFrame=nextFrame;
  }

  begin():void {
    this.device.pushErrorScope("validation");
    this.scope=true;
  }

  spent(bytes=0):boolean {
    return this.nextFrame!==undefined &&
      (this.bytes+bytes>UPLOAD_BYTES || performance.now()-this.started>=UPLOAD_MS);
  }

  add(bytes:number):void { this.bytes+=bytes; }

  mark(step:string):void {
    if(this.trace)this.trace.push({step,at:performance.timeOrigin+performance.now(),bytes:this.bytes});
  }

  report(size:number):void {
    if(this.trace)console.info("pack upload profile",JSON.stringify({size,streaming:this.nextFrame!==undefined,steps:this.trace}));
  }

  async next():Promise<void> {
    if(!this.nextFrame)return;
    this.mark("yield");
    const resumeScope=this.scope;
    const error=await this.close();
    if(error)bad(error.message);
    await this.nextFrame();
    this.bytes=0;
    this.started=performance.now();
    this.mark("resume");
    if(resumeScope)this.begin();
  }

  async close():Promise<GPUError|null> {
    if(this.scope) {
      this.scope=false;
      const error=await this.device.popErrorScope();
      this.failure??=error;
    }
    return this.failure;
  }

  async write(queue:GPUQueue,buffer:GPUBuffer,offset:number,data:ArrayBuffer,bytes:number):Promise<void> {
    for(let start=0;start<bytes;start+=UPLOAD_BYTES) {
      const size=Math.min(UPLOAD_BYTES,bytes-start);
      if(this.spent(size))await this.next();
      queue.writeBuffer(buffer,offset+start,data,start,size);
      this.add(size);
    }
  }
}

export class Packs {
  readonly layout: GPUBindGroupLayout;
  group: GPUBindGroup;
  private readonly c: Ctx;
  private readonly cloth: Cloth|undefined;
  private readonly materialKinds=new Map<number,string>();
  private readonly textures: GPUTexture[];
  private readonly materialTable: GPUBuffer;
  private readonly compressed: boolean;
  private readonly surfaces = new Map<number, SurfaceRef>();
  private readonly meshIds = new Set<number>();
  private readonly characterMeshes = new Map<number,PackMesh>();
  private readonly looks: (PackLook|undefined)[] = new Array(256);
  readonly rigWords = new Uint32Array(RENDER_DYNAMIC*8);
  private readonly rigFloats = new Float32Array(this.rigWords.buffer);
  private hasLooks = false;
  private readonly roster = new LookRoster();
  private readonly present: number[] = [];
  private readonly future: number[] = [];
  private readonly capacities:number[];
  private small = 0;
  private large = 0;
  private vertexAt: number;
  private indexAt: number;

  constructor(c: Ctx,cloth?: Cloth, manifest?:PackManifest) {
    this.c=c; this.cloth=cloth;
    this.vertexAt = c.meshes.vertices.byteLength / 20;
    this.indexAt = c.meshes.indices.length;
    const d = c.device, visibility = GPUShaderStage.FRAGMENT;
    this.compressed = d.features.has("texture-compression-bc");
    this.capacities=reserveLayers(manifest);
    this.textures=Array.from({length:4},(_,i)=>this.texture(i,this.capacities[i>>>1]));
    this.materialTable = d.createBuffer({label:"pack material table",size:MATERIAL_SLOTS*32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    const entries: GPUBindGroupLayoutEntry[] = this.textures.map((_,binding) => ({binding,visibility,texture:{viewDimension:"2d-array"}}));
    entries.push({binding:4,visibility,buffer:{type:"read-only-storage"}});
    entries.push({binding:5,visibility,buffer:{type:"read-only-storage"}});
    this.layout = d.createBindGroupLayout({ label:"pack materials",entries });
    this.group=this.createGroup();
  }

  private texture(index: number, capacity: number): GPUTexture {
    const side=this.compressed?(index<2?1024:2048):1;
    const format=this.compressed?(index%2?"bc7-rgba-unorm":"bc7-rgba-unorm-srgb"):"rgba8unorm";
    return this.c.device.createTexture({
      label:"pack surfaces "+index,size:[side,side,this.compressed?capacity:1],format,
      mipLevelCount:Math.log2(side)+1,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC,
    });
  }

  private createGroup(): GPUBindGroup {
    const resources:GPUBindGroupEntry[]=this.textures.map((texture,binding)=>({binding,resource:texture.createView({dimension:"2d-array"})}));
    resources.push({binding:4,resource:{buffer:this.materialTable}});
    resources.push({binding:5,resource:{buffer:this.c.b.shelter}});
    return this.c.device.createBindGroup({layout:this.layout,entries:resources});
  }

  private async expand(required: number, category: number, slice:UploadSlice): Promise<void> {
    if(!this.compressed || required<=this.capacities[category]) return;
    const batch=category===0 ? 8 : 2;
    const capacity=Math.ceil(required/batch)*batch;
    const count=category===0?this.small:this.large;
    const d=this.c.device;
    const pair=category*2;
    const previous=[this.textures[pair],this.textures[pair+1]];
    const next=[this.texture(pair,capacity),this.texture(pair+1,capacity)];
    let enc:GPUCommandEncoder|undefined;
    try {
      for(let channel=0;channel<2;channel++) {
        const old=previous[channel],texture=next[channel];
        for(let mipLevel=0;mipLevel<old.mipLevelCount;mipLevel++) {
          const size=Math.max(4,old.width>>mipLevel);
          const rows=Math.floor(UPLOAD_BYTES/(size*size));
          for(let layer=0;layer<count;layer+=rows) {
            const layers=Math.min(rows,count-layer), bytes=size*size*layers;
            if(slice.spent(bytes)) {
              if(enc)d.queue.submit([enc.finish()]);
              enc=undefined;
              await slice.next();
            }
            enc??=d.createCommandEncoder({label:"grow BC7 surface arrays"});
            enc.copyTextureToTexture({texture:old,mipLevel,origin:[0,0,layer]},
              {texture,mipLevel,origin:[0,0,layer]},[size,size,layers]);
            slice.add(bytes);
          }
        }
      }
      if(enc)d.queue.submit([enc.finish()]);
    } catch(error) {
      for(const texture of next)texture.destroy();
      throw error;
    }
    this.textures[pair]=next[0];
    this.textures[pair+1]=next[1];
    this.group=this.createGroup();
    this.capacities[category]=capacity;
    // Commands recorded before the swap retain the old bind group and views.
    for(const texture of previous) texture.destroy();
  }

  async load(pack: ArrayBuffer, nextFrame?:()=>Promise<void>): Promise<number[]> {
    const c=this.c,q=c.device.queue;
    const slice=new UploadSlice(c.device,nextFrame);
    slice.mark("received");
    if(nextFrame)await slice.next();
    if (pack.byteLength < KPK_HEADER) bad("Pack header is truncated");
    const raw = new DataView(pack);
    if (raw.getUint32(0,false) !== 0x4b504b31) bad("Expected a KPK1 archive");
    const jsonSize = raw.getUint32(4,true);
    if (jsonSize > pack.byteLength-KPK_HEADER) bad("Pack index is truncated");
    const index = JSON.parse(new TextDecoder().decode(new Uint8Array(pack,KPK_HEADER,jsonSize))) as PackIndex;
    slice.mark("parsed");
    const blob = Math.ceil((KPK_HEADER+jsonSize)/KPK_ALIGNMENT)*KPK_ALIGNMENT;
    if (!index || !Array.isArray(index.surfaces) || !Array.isArray(index.materials) || !Array.isArray(index.meshes)) bad("Invalid pack index");
    const span = (offset:number, bytes:number, alignment:number): void => {
      if (!whole(offset,pack.byteLength-blob) || !whole(bytes,pack.byteLength-blob-offset) || offset%alignment) bad("Pack byte range is invalid");
    };
    const surfaces = new Map(this.surfaces);
    let small = this.small, large = this.large;
    for (const s of index.surfaces) {
      if (!whole(s.id, 0xffff) || surfaces.has(s.id) || (s.size!==1024 && s.size!==2048) || !(s.metres>0 && Number.isFinite(s.metres))) bad("Invalid or duplicate surface " + s.id);
      const layer = s.size === 1024 ? small++ : large++;
      if (layer >= (s.size===1024 ? LAYERS_SMALL : LAYERS_LARGE)) bad("Pack surface array is full");
      for (const chain of [s.a,s.b]) {
        if (!Array.isArray(chain) || chain.length!==Math.log2(s.size)+1) bad("Incomplete BC7 mip chain");
        chain.forEach((mip,i) => {
          const blocks = Math.max(1,s.size/4/2**i);
          if (mip.bytes !== blocks*blocks*16) bad("Invalid BC7 mip size");
          span(mip.offset,mip.bytes,KPK_ALIGNMENT);
        });
      }
      surfaces.set(s.id,{size:s.size,layer,metres:s.metres});
    }
    for (const m of index.materials) {
      if (!whole(m.id,MATERIAL_SLOTS-1) || !surfaces.has(m.surface) || !Object.hasOwn(KIND,m.kind) ||
          !Number.isFinite(m.roughnessScale) || m.roughnessScale < 0 || !Number.isFinite(m.emissive) || m.emissive < 0 ||
          (m.mapping!=="world" && m.mapping!=="uv")) bad("Invalid material " + m.id);
    }
    const ids=new Set<number>();
    const seen=new Set<number>();
    const accepted:PackMesh[]=[];
    const skipped:string[]=[];
    let va=this.vertexAt, ia=this.indexAt, da=this.c.drawCount;
    for (const mesh of index.meshes) {
      if (!whole(mesh.id-MESH_ASSET_BASE,ASSET_MESH_SLOTS-1) || this.meshIds.has(mesh.id) || seen.has(mesh.id) ||
          !Array.isArray(mesh.min) || !Array.isArray(mesh.max) || mesh.min.length!==3 || mesh.max.length!==3 ||
          !mesh.min.every((n,i)=>Number.isFinite(n) && Number.isFinite(mesh.max[i]) && n<=mesh.max[i]) ||
          !Array.isArray(mesh.lods) || mesh.lods.length===0 || mesh.lods.length>MAX_LODS) bad("Invalid or duplicate mesh " + mesh.id);
      seen.add(mesh.id);
      let vertices=0,indicesNeeded=0;
      for (const lod of mesh.lods) {
        if (!whole(lod.vertexCount,VERTEX_CAPACITY) || lod.vertexCount===0 || !Number.isFinite(lod.screen) ||
            !Array.isArray(lod.parts) || lod.parts.length===0) bad("Invalid LOD for mesh " + mesh.id);
        span(lod.vertexOffset,lod.vertexCount*VERTEX_BYTES,4);
        if (mesh.category==="character" && mesh.slot!=="accessory" && lod.skinOffset===undefined) bad("Character is missing skin weights");
        if (mesh.slot==="accessory" && (mesh.bone===undefined || !whole(mesh.bone,BONE.COUNT-1))) bad("Accessory must name a bone");
        if (lod.skinOffset!==undefined) {
          span(lod.skinOffset,lod.vertexCount*SKIN_BYTES,4);
          for (let v=0;v<lod.vertexCount;v++) {
            if((v&4095)===0 && slice.spent())await slice.next();
            const at = blob + lod.skinOffset + v*SKIN_BYTES;
            for (let j=0;j<4;j++) if (raw.getUint8(at+j)>=BONE.COUNT) bad("Invalid skin joint");
          }
        }
        for (const part of lod.parts) {
          if (!whole(part.firstIndex,INDEX_CAPACITY) || !whole(part.indexCount,INDEX_CAPACITY) || part.indexCount===0 || part.indexCount%3 ||
              !whole(part.material,MATERIAL_SLOTS-1)) bad("Invalid mesh part");
          span(lod.indexOffset+part.firstIndex*4,part.indexCount*4,4);
          const indices = new Uint32Array(pack,blob+lod.indexOffset+part.firstIndex*4,part.indexCount);
          for(let i=0;i<indices.length;i++) {
            if((i&4095)===0 && slice.spent())await slice.next();
            if(indices[i]>=lod.vertexCount)bad("Index is outside the vertex range");
          }
          vertices+=Math.min(lod.vertexCount,part.indexCount);
          indicesNeeded+=part.indexCount;
        }
      }
      if(da+mesh.lods.length>this.c.drawCapacity || va+vertices>VERTEX_CAPACITY || ia+indicesNeeded>INDEX_CAPACITY){
        skipped.push(mesh.name);
        continue;
      }
      da+=mesh.lods.length;
      va+=vertices;
      ia+=indicesNeeded;
      ids.add(mesh.id);
      accepted.push(mesh);
    }
    if(skipped.length) this.c.report("Geometry capacity reached. Skipped "+skipped.join(", "),false);
    slice.mark("validated");

    if(slice.spent())await slice.next();
    const oldDraw = c.drawCount, oldVertex = this.vertexAt, oldIndex = this.indexAt;
    let drawAt = oldDraw;
    slice.begin();
    try {
      await this.expand(small,0,slice);
      await this.expand(large,1,slice);
      slice.mark("arrays ready");
      for (const entry of index.surfaces) {
        if (!this.compressed) continue;
        const ref = surfaces.get(entry.id)!;
        for (let channel=0;channel<2;channel++) {
          const chain = channel===0 ? entry.a : entry.b;
          for(let mipLevel=0;mipLevel<chain.length;mipLevel++) {
            const mip=chain[mipLevel];
            if(slice.spent(mip.bytes))await slice.next();
            const physical = Math.max(4,entry.size>>mipLevel);
            q.writeTexture({texture:this.textures[(entry.size===1024?0:2)+channel],mipLevel,origin:[0,0,ref.layer]},
              new Uint8Array(pack,blob+mip.offset,mip.bytes),{bytesPerRow:physical*4,rowsPerImage:physical/4},[physical,physical,1]);
            slice.add(mip.bytes);
          }
        }
      }
      slice.mark("textures queued");
      for(const m of index.materials) this.materialKinds.set(m.id,m.kind);
      for (const mesh of accepted) {
        if(slice.spent())await slice.next();
        drawAt=await this.uploadMesh(pack,blob,mesh,drawAt,slice);
      }
      slice.mark("geometry queued");
      const validation = await slice.close();
      if(validation)bad(validation.message);
    } catch(error) {
      await slice.close();
      this.vertexAt = oldVertex; this.indexAt = oldIndex;
      // A queued erroneous upload must never change a previously drawable mesh.
      for (const id of ids) q.writeBuffer(c.b.meshInfo,c.drawCapacity*48+(id-MESH_ASSET_BASE)*48,new Uint32Array(12));
      throw error;
    }
    slice.mark("scopes checked");
    for (const m of index.materials) {
      const s = surfaces.get(m.surface)!;
      const table = new Float32Array([this.compressed ? 1 : 0,s.layer,s.size,s.metres,m.mapping==="world"?1:0,m.tintable?1:0,m.roughnessScale,m.emissive]);
      new Uint32Array(table.buffer)[0] = (this.compressed ? 1 : 0) | KIND[m.kind] << 8;
      q.writeBuffer(this.materialTable,m.id*32,table);
    }
    slice.mark("fence pending");
    await q.onSubmittedWorkDone();
    slice.mark("fence complete");
    this.surfaces.clear();
    for (const [id,surface] of surfaces) this.surfaces.set(id,surface);
    this.small = small; this.large = large;
    c.drawCount = drawAt;
    for (const mesh of accepted) {
      this.meshIds.add(mesh.id);
      if (mesh.category==="character") this.characterMeshes.set(mesh.id,mesh);
      if (mesh.category==="character" && !mesh.slot) {
        const mask = mesh.eraMask ?? ERA.BOTH;
        if (mask & ERA.PRESENT) this.present.push(mesh.id);
        if (mask & ERA.FUTURE) this.future.push(mesh.id);
      }
    }
    this.rebuildLookAvailability();
    slice.mark("drawable");
    slice.report(pack.byteLength);
    return [...ids];
  }

  private splitGlazing=false;
  readonly auditMeshes=import.meta.env.DEV?[] as AuditMesh[]:undefined;

  enableGlazing(enabled:boolean):void { this.splitGlazing=enabled; }

  private async uploadMesh(pack: ArrayBuffer, blob: number, mesh: PackMesh, drawAt: number, slice:UploadSlice): Promise<number> {
    const meta = new Float32Array(12);
    const u = new Uint32Array(meta.buffer);
    u[8]=mesh.lods.length; u[9]=mesh.category==="character" && mesh.slot!=="accessory" ? 1 : 0; u[10]=mesh.name.startsWith("decal/")?1:0;
    u[11]=+mesh.name.startsWith("plant/tree");
    const decal = mesh.name.startsWith("decal/");
    for(let i=0;i<mesh.lods.length;i++) {
      const lod=mesh.lods[i];
      const bucket = drawAt++;
      if(this.auditMeshes)this.auditMeshes[bucket]={mesh,level:i};
      u[i]=bucket; meta[4+i]=lod.screen;
      this.c.decals[bucket]=+decal;
      this.c.cards[bucket]=+lod.parts.some(part=>{
        const kind=this.materialKinds.get(part.material);
        return kind==="hair" || kind==="masked";
      });
      const graph=i===0 && mesh.category==="character" ? clothGraph(pack,blob,lod,this.materialKinds) : undefined;
      const mapping=graph && this.cloth?.add(mesh.id,graph) ? graph.nodeByVertex : undefined;
      await this.uploadLod(pack,blob,mesh,lod,bucket,decal,mapping,slice);
    }
    this.c.device.queue.writeBuffer(this.c.b.meshInfo,this.c.drawCapacity*48+(mesh.id-MESH_ASSET_BASE)*48,meta);
    return drawAt;
  }

  private async uploadLod(pack: ArrayBuffer, blob: number, mesh: PackMesh, lod: PackLod, bucket: number, decal: boolean, clothNodes: Int16Array|undefined,slice:UploadSlice): Promise<void> {
    const c = this.c, q = c.device.queue;
    const source = new DataView(pack,blob+lod.vertexOffset,lod.vertexCount*VERTEX_BYTES);
    const skin = lod.skinOffset===undefined ? undefined : new DataView(pack,blob+lod.skinOffset,lod.vertexCount*SKIN_BYTES);
    const first = this.indexAt, baseVertex = this.vertexAt;
    // Keep one culling bucket for the whole mesh. Both draws use its shared
    // instance list, but their contiguous index ranges cover different parts.
    const opaqueParts:PackLod["parts"]=[], glassParts:PackLod["parts"]=[];
    for(const part of lod.parts) {
      const glass=this.splitGlazing && !decal &&
        (part.material===MATERIAL.GLASS || this.materialKinds.get(part.material)==="glass");
      (glass?glassParts:opaqueParts).push(part);
    }
    this.c.glazing[bucket]=glassParts.length===0?0:opaqueParts.length===0?2:1;
    // The Second Shift panes are closed thin boxes. Other glazing includes
    // single sheets, which must remain visible from either side.
    const closedPane=glassParts.length>0 && (mesh.name==="facade/second-shift/window-bay" ||
      mesh.name==="facade/second-shift/corner-entry");
    q.writeBuffer(c.b.drawParams,bucket*256+8,new Uint32Array([+closedPane]));
    let glassCount=0;
    for(const part of glassParts) glassCount+=part.indexCount;
    for (const part of [...opaqueParts,...glassParts]) {
      if(slice.spent())await slice.next();
      const indices = new Uint32Array(pack,blob+lod.indexOffset+part.firstIndex*4,part.indexCount);
      const mapped = new Uint32Array(part.indexCount);
      const remap = new Int32Array(lod.vertexCount).fill(-1);
      const buffer = new ArrayBuffer(Math.min(lod.vertexCount,part.indexCount)*GEOMETRY_STRIDE);
      const view = new DataView(buffer);
      let n=0;
      for(let i=0;i<indices.length;i++) {
        if((i&2047)===0 && slice.spent())await slice.next();
        const id=indices[i];
        if (remap[id]<0) {
          remap[id]=n++;
          const dst = remap[id]*GEOMETRY_STRIDE, src = id*VERTEX_BYTES;
          for (let j=0;j<3;j++) {
            view.setFloat32(dst+j*4,source.getFloat32(src+j*4,true),true);
            view.setInt16(dst+12+j*2,Math.max(-32767,source.getInt8(src+12+j)*258),true);
          }
          view.setFloat32(dst+20,source.getFloat32(src+20,true),true);
          view.setFloat32(dst+24,source.getFloat32(src+24,true),true);
          view.setUint32(dst+28,(part.material+1)|(decal?512:0)|(((clothNodes?.[id]??-1)+1)<<10),true);
          view.setUint32(dst+32,source.getUint32(src+16,true),true);
          view.setUint32(dst+36,source.getUint32(src+28,true),true);
          if (skin) {
            view.setUint32(dst+40,skin.getUint32(id*SKIN_BYTES,true),true);
            view.setUint32(dst+44,skin.getUint32(id*SKIN_BYTES+4,true),true);
          }
        }
        mapped[i] = this.vertexAt-baseVertex+remap[id];
      }
      await slice.write(q,c.b.vertex,this.vertexAt*GEOMETRY_STRIDE,buffer,n*GEOMETRY_STRIDE);
      await slice.write(q,c.b.index,this.indexAt*4,mapped.buffer,mapped.byteLength);
      this.vertexAt+=n; this.indexAt+=mapped.length;
    }
    const count = this.indexAt-first;
    const bounds = new Float32Array(12), bu = new Uint32Array(bounds.buffer);
    bu[0]=count; bu[1]=first; bu[2]=baseVertex; bu[11]=glassCount;
    bounds[3]=Math.hypot(mesh.max[0]-mesh.min[0],mesh.max[1]-mesh.min[1],mesh.max[2]-mesh.min[2])*.5;
    for(let i=0;i<3;i++) bounds[4+i]=(mesh.min[i]+mesh.max[i])*.5;
    for(let i=0;i<3;i++) bounds[8+i]=(mesh.max[i]-mesh.min[i])*.5;
    q.writeBuffer(c.b.meshInfo,bucket*48,bounds);
    for (let v=0;v<NUM_VIEWS;v++) {
      const args = new Uint32Array([count-glassCount,0,first,baseVertex,0]);
      q.writeBuffer(c.b.args,(v*c.drawCapacity+bucket)*20,args);
    }
    if(glassCount) {
      const args=new Uint32Array([glassCount,0,first+count-glassCount,baseVertex,0]);
      q.writeBuffer(c.b.args,(NUM_VIEWS*c.drawCapacity+bucket)*20,args);
    }
  }

  static async manifest():Promise<PackManifest|undefined> {
    const response=await fetch(import.meta.env.BASE_URL+"packs/index.json", {
      signal:AbortSignal.timeout(2500),
    });
    if(!response.ok)return undefined;
    const manifest=await response.json() as PackManifest;
    return Array.isArray(manifest.catalog)?manifest:undefined;
  }

  setLooks(looks: PackLook[] | undefined): void {
    this.looks.fill(undefined);
    this.hasLooks=Array.isArray(looks) && looks.length>0;
    for(const look of looks ?? []) {
      if (!look || !whole(look.look,255) || look.look===0 || !whole(look.eraMask,ERA.BOTH) || !look.eraMask ||
          !Array.isArray(look.parts) || !look.parts.length || look.parts.length>8 ||
          !look.parts.every(p=>p && whole(p.mesh-MESH_ASSET_BASE,ASSET_MESH_SLOTS-1) && whole(p.tint,0xffffffff)) ||
          !Number.isFinite(look.dirt)) continue;
      this.looks[look.look]=look;
    }
    this.rebuildLookAvailability();
  }

  private rebuildLookAvailability(): void {
    this.roster.ready.fill(0);
    for (const look of this.looks) {
      if (!look) continue;
      let era = look.eraMask;
      let bodyType: string | undefined;
      for (const part of look.parts) {
        const mesh = this.characterMeshes.get(part.mesh);
        if (!mesh || (mesh.slot !== "accessory" && mesh.bodyType && bodyType && mesh.bodyType !== bodyType)) {
          era = 0;
          break;
        }
        era &= mesh.eraMask ?? ERA.BOTH;
        if (mesh.slot !== "accessory") bodyType ??= mesh.bodyType;
      }
      this.roster.ready[look.look] = era;
    }
    this.roster.rebuild();
  }

  applyCharacters(s: Snapshots,planes:Float32Array,planeOffset:number,time:number,immediate:boolean,instant:boolean): number {
    const a = s.outU, b = s.prevOutU;
    this.rigWords.fill(0);
    this.cloth?.begin();
    this.roster.begin();
    for (let i = 0; i + BONE.COUNT <= s.count; i++) {
      const base = i * INSTANCE_WORDS;
      const flags = a[base + I.FLAGS];
      const look = flags >>> LOOK_SHIFT & 255;
      const entity = a[base + I.ENTITY];
      if (!look || !entity || !(flags & FLAG.PERSON)) continue;
      let valid = true;
      for (let j = 1; j < BONE.COUNT; j++) {
        const part = base + j * INSTANCE_WORDS;
        if (!(a[part + I.FLAGS] & FLAG.PERSON) || a[part + I.ENTITY] !== entity + j) {
          valid = false;
          break;
        }
      }
      if (!valid) continue;
      this.roster.add(base, entity, look, flags);
      i += BONE.COUNT - 1;
    }
    this.roster.resolve(s.outF,s.cam,planes,planeOffset,time,immediate,instant);

    let count = s.count;
    for (let n = 0; n < this.roster.count; n++) {
      const base = this.roster.base[n], root = base / INSTANCE_WORDS;
      const flags = a[base + I.FLAGS];
      const distance = Math.hypot(s.cam.x - s.outF[base + I.POS], s.cam.y - s.outF[base + I.POS + 1],
        s.cam.z - s.outF[base + I.POS + 2]);
      const chosen = this.roster.chosen[n];
      const recipe = this.looks[chosen];
      if (recipe && count + recipe.parts.length <= RENDER_DYNAMIC) {
        const coverage=this.roster.coverage[n];
        count=this.appendLook(s,recipe,base,root,count,flags,distance,coverage,false);
        const outgoing=this.looks[this.roster.outgoing[n]];
        if(outgoing && count+outgoing.parts.length<=RENDER_DYNAMIC)
          count=this.appendLook(s,outgoing,base,root,count,flags,distance,coverage,true);
        this.hideRig(a, base, root, s.count, 0);
      } else if (this.hasLooks || this.characterMeshes.size > 0) {
        const candidates = (flags & FLAG.ERA_MASK) === ERA.FUTURE ? this.future : this.present;
        if (!this.hasLooks && candidates.length) {
          const look = flags >>> LOOK_SHIFT & 255;
          const mesh = candidates[(look - 1) % candidates.length];
          a[base + I.MESH] = b[base + I.MESH] = mesh;
          this.cloth?.choose(root, root, mesh, distance);
          this.hideRig(a, base, root, s.count, 1);
        } else {
          this.hideRig(a, base, root, s.count, 0);
        }
      }
    }
    this.cloth?.finish(a, this.rigWords);
    return count;
  }

  private appendLook(s:Snapshots,recipe:PackLook,base:number,root:number,count:number,flags:number,
    distance:number,coverage:number,outgoing:boolean):number {
    const a=s.outU,b=s.prevOutU;
    let hasHair=0;
    for(let j=0;j<recipe.parts.length;j++) {
      if(this.characterMeshes.get(recipe.parts[j].mesh)?.slot==="hair")hasHair=1;
    }
    for(let j=0;j<recipe.parts.length;j++) {
      const part=recipe.parts[j],mesh=this.characterMeshes.get(part.mesh)!;
      const accessory=mesh.slot==="accessory";
      // Cull small head pieces using the head's position, while skinning
      // them from the same underlying character transforms.
      const anchor=accessory?mesh.bone??BONE.PELVIS:
        mesh.slot==="head"||mesh.slot==="hair"?BONE.HEAD:BONE.PELVIS;
      const source=base+anchor*INSTANCE_WORDS,dest=count*INSTANCE_WORDS;
      for(let w=0;w<INSTANCE_WORDS;w++) {
        a[dest+w]=a[source+w];
        b[dest+w]=b[source+w];
      }
      a[dest+I.FLAGS]=b[dest+I.FLAGS]=flags&(~FLAG.ERA_MASK|this.roster.ready[recipe.look]);
      a[dest+I.MESH]=b[dest+I.MESH]=part.mesh;
      a[dest+I.TINT]=b[dest+I.TINT]=part.tint;
      if(accessory)for(let k=0;k<3;k++)s.outF[dest+I.SCALE+k]=s.prevOutF[dest+I.SCALE+k]=1;
      this.rigWords[count*8]=root+1;
      this.rigFloats[count*8+2]=Math.max(0,Math.min(1,recipe.dirt));
      this.rigFloats[count*8+5]=1;
      this.rigWords[count*8+6]=hasHair|(mesh.slot==="hair"?2:0);
      this.rigFloats[count*8+7]=outgoing?2+coverage:coverage;
      if(!accessory && !outgoing)this.cloth?.choose(root,count,part.mesh,distance);
      count++;
    }
    return count;
  }

  private hideRig(words: Uint32Array, base: number, root: number, count: number, first: number): void {
    for (let j = first; j < BONE.COUNT; j++) words[base + j*INSTANCE_WORDS + I.FLAGS] &= ~FLAG.ERA_MASK;
    if (root + BONE.COUNT >= count) return;
    const accessory = base + BONE.COUNT * INSTANCE_WORDS;
    if ((words[accessory + I.FLAGS] & FLAG.PERSON) && words[accessory + I.ENTITY] === words[base + I.ENTITY] + BONE.COUNT) {
      words[accessory + I.FLAGS] &= ~FLAG.ERA_MASK;
    }
  }
}
