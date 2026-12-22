// World passes: GPU culling, light clustering, shadow cascades, depth/normal/velocity prepass, main HDR pass.
import { NUM_VIEWS, CLUSTER } from "./consts.ts";
import { computePipeline, makeBgl, module, STAGE, VERTEX_LAYOUT, type Ctx } from "./ctx.ts";
import { PASS } from "./timing.ts";
import { HDR_FORMAT } from "./targets.ts";
import cullWgsl from "./shaders/cull.wgsl?raw";
import fogWgsl from "./shaders/fog.wgsl?raw";
import shelterSample from "./shaders/shelter-sample.wgsl?raw";
import rigRest from "./shaders/rig-rest.wgsl?raw";
import swayState from "./shaders/sway-state.wgsl?raw";
import rainWgsl from "./shaders/rain.wgsl?raw";
import steamWgsl from "./shaders/steam.wgsl?raw";
import { STEAM_PUFFS } from "./steam.ts";
import { DRIP_COUNT, DRIP_FIRST, dripShader } from "./drips.ts";
import lightsWgsl from "./shaders/lights.wgsl?raw";
import geomWgsl from "./shaders/geom.wgsl?raw";
import surfaceWgsl from "./shaders/surface.wgsl?raw";
import prepassWgsl from "./shaders/prepass.wgsl?raw";
import type { Voxels } from "./voxel.ts";
import voxelGrid from "./shaders/voxel-grid.wgsl?raw";
import voxelReflection from "./shaders/voxel-reflection.wgsl?raw";
import glazing from "./shaders/glazing.wgsl?raw";
import type { Packs } from "./packs.ts";
import packBindings from "./shaders/pack-bindings.wgsl?raw";
import shadowWgsl from "./shaders/shadow.wgsl?raw";
import packSurface from "./shaders/pack-surface.wgsl?raw";
import mainWgsl from "./shaders/main.wgsl?raw";

export class WorldPasses {
  private reset!: GPUComputePipeline; private prefix!: GPUComputePipeline; private scatter!: GPUComputePipeline; private cull!: GPUComputePipeline;
  private fogPipe?: GPUComputePipeline;
  get hasFog(): boolean { return this.fogPipe!==undefined; }
  private fogBG!: GPUBindGroup;
  private fogLayout: GPUBindGroupLayout;
  private fogPass: GPUComputePassDescriptor;
  private prep!: GPUComputePipeline; private assign!: GPUComputePipeline;
  private shadowPipe!: GPURenderPipeline; private prepassPipe!: GPURenderPipeline;
  private preCards?: GPURenderPipeline; private mainCards?: GPURenderPipeline;
  private decalPipe!: GPURenderPipeline; private rainPipe?: GPURenderPipeline; private steamPipe?: GPURenderPipeline; private steamBG?: GPUBindGroup; private mainPipe!: GPURenderPipeline; private skyPipe!: GPURenderPipeline;
  private cullBGL: GPUBindGroupLayout; private lightBGL: GPUBindGroupLayout; readonly shadeBGL: GPUBindGroupLayout;
  private cullBG!: GPUBindGroup; private lightBG!: GPUBindGroup; private shadeBG!: GPUBindGroup; private drawBG!: GPUBindGroup;
  private rainBG: GPUBindGroup;
  private rainLayout: GPUBindGroupLayout;
  private dCull: GPUComputePassDescriptor; private dLights: GPUComputePassDescriptor;
  private dShadow:GPURenderPassDescriptor[]=[];
  private dStaticShadow:GPURenderPassDescriptor[]=[];
  private copySource:GPUTexelCopyTextureInfo[]=[];
  private copyDest:GPUTexelCopyTextureInfo[]=[];
  private copySize:GPUExtent3D=[1,1,1];
  private dPre!: GPURenderPassDescriptor; private dMain!: GPURenderPassDescriptor;

  private c: Ctx;
  private packs: Packs;
  private voxels: Voxels;
  private glassPipe?: GPURenderPipeline;
  get hasGlass(): boolean { return this.glassPipe!==undefined; }
  private constructor(c:Ctx,packs:Packs,voxels:Voxels) { this.c=c;this.packs=packs;this.voxels=voxels;
    const d = c.device;
    this.rainLayout=makeBgl(d,"rain exposure",[[0,STAGE.V,"sr"]]);
    this.rainBG=d.createBindGroup({layout:this.rainLayout,entries:[{binding:0,resource:{buffer:c.b.shelter}}]});
    this.cullBGL = makeBgl(d, "cull", [[0, STAGE.C, "sw"], [1, STAGE.C, "sw"], [2, STAGE.C, "t2u"], [3, STAGE.C, "sw"]]);
    this.lightBGL = makeBgl(d, "lights", [[0, STAGE.C, "sw"], [1, STAGE.C, "sw"], [2, STAGE.C, "sw"]]);
    this.shadeBGL = makeBgl(d, "shade", [[0, STAGE.F, "sr"], [1, STAGE.F, "sr"], [2, STAGE.F, "t2da"], [3, STAGE.F, "t2u"], [4, STAGE.F, "t2u"], [5, STAGE.F, "t2u"],[6,STAGE.F,"t3"],[7,STAGE.F,"sr"]]);
    this.fogLayout=makeBgl(d,"integrated fog",[[0,STAGE.C,"sr"],[1,STAGE.C,"sr"],[2,STAGE.C,"st3:rgba16float"]]);
    this.fogPass={label:"volumetric fog",timestampWrites:c.ts.both[PASS.fog]};
    this.dCull = { label: "cull" };
    this.dLights = { label: "lights" };
  }

  static async create(c: Ctx, packs: Packs, voxels:Voxels, step: (label: string) => void): Promise<WorldPasses> {
    const w = new WorldPasses(c,packs,voxels);
    const d = c.device;
    const [mCull, mLights, mGeomShadow, mPre, mMain] = await Promise.all([
      module(c, "cull", cullWgsl), module(c, "lights", lightsWgsl),
      module(c, "shadow", rigRest, swayState, geomWgsl, packBindings, shadowWgsl), module(c, "prepass", rigRest, swayState, geomWgsl, surfaceWgsl, packBindings, shelterSample, packSurface, prepassWgsl),
      module(c, "main", rigRest, swayState, geomWgsl, surfaceWgsl, packBindings, shelterSample, packSurface, mainWgsl),
    ]);
    const frame = c.bgl.frame, draw = c.bgl.draw;
    const preLayout = d.createPipelineLayout({label:"prepass",bindGroupLayouts:[frame,draw,d.createBindGroupLayout({entries:[]}),packs.layout]});
    const mainLayout = d.createPipelineLayout({ label: "main", bindGroupLayouts: [frame, draw, w.shadeBGL, packs.layout] });
    const prim: GPUPrimitiveState = { topology: "triangle-list", cullMode: "back", frontFace: "ccw" };
    const jobs: Promise<void>[] = [];
    const run = <T>(label: string, p: Promise<T>, set: (v: T) => void) => jobs.push(p.then((v) => { set(v); step(label); }));
    run("cull", computePipeline(c, "cull-reset", mCull, "reset", [frame, w.cullBGL]), (v) => (w.reset = v));
    run("cull",computePipeline(c,"prefix counts",mCull,"prefixCounts",[frame,w.cullBGL]),v=>w.prefix=v);
    run("cull",computePipeline(c,"scatter visible",mCull,"scatterVisible",[frame,w.cullBGL]),v=>w.scatter=v);
    run("cull", computePipeline(c, "cull", mCull, "cull", [frame, w.cullBGL]), (v) => (w.cull = v));
    run("Volumetric fog",module(c,"volumetric fog",fogWgsl)
      .then(m=>computePipeline(c,"fog integral",m,"integrate",[frame,w.fogLayout]))
      .catch(e=>{c.report("Volumetric fog disabled: "+String(e),false);return undefined;}),v=>w.fogPipe=v);
    run("lights", computePipeline(c, "lights-prep", mLights, "prep", [frame, w.lightBGL]), (v) => (w.prep = v));
    run("lights", computePipeline(c, "lights-assign", mLights, "assign", [frame, w.lightBGL]), (v) => (w.assign = v));
    run("shadows", d.createRenderPipelineAsync({
      label: "shadow", layout: preLayout,
      vertex: { module: mGeomShadow, entryPoint: "vs_shadow", buffers: [VERTEX_LAYOUT] },
      fragment: {module:mGeomShadow,entryPoint:"fs_shadow",targets:[]},
      primitive: { ...prim, cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
    }), (v) => (w.shadowPipe = v));
    run("prepass", d.createRenderPipelineAsync({
      label: "prepass", layout: preLayout,
      vertex: { module: mPre, entryPoint: "vs_main", buffers: [VERTEX_LAYOUT] },
      fragment: { module: mPre, entryPoint: "fs_prepass", targets: [{ format: "rgba16float" }, { format: "rg16float" }] },
      primitive: prim,
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
    }), (v) => (w.prepassPipe = v));
    run("two-sided prepass",d.createRenderPipelineAsync({
      label:"hair and leaf prepass",layout:preLayout,
      vertex:{module:mPre,entryPoint:"vs_main",buffers:[VERTEX_LAYOUT]},
      fragment:{module:mPre,entryPoint:"fs_prepass",targets:[{format:"rgba16float"},{format:"rg16float"}]},
      primitive:{...prim,cullMode:"none"},
      depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"greater"},
    }).catch(e=>{c.report("Two-sided prepass disabled: "+String(e),false);return undefined;}),v=>w.preCards=v);
    run("main", d.createRenderPipelineAsync({
      label: "main", layout: mainLayout,
      vertex: { module: mMain, entryPoint: "vs_main", buffers: [VERTEX_LAYOUT] },
      fragment: { module: mMain, entryPoint: "fs_main", targets: [{ format: HDR_FORMAT }] },
      primitive: prim,
      depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
    }), (v) => (w.mainPipe = v));
    run("two-sided hair and leaf lighting",d.createRenderPipelineAsync({
      label:"hair and leaf lighting",layout:mainLayout,
      vertex:{module:mMain,entryPoint:"vs_main",buffers:[VERTEX_LAYOUT]},
      fragment:{module:mMain,entryPoint:"fs_main",targets:[{format:HDR_FORMAT}]},
      primitive:{...prim,cullMode:"none"},
      depthStencil:{format:"depth32float",depthWriteEnabled:false,depthCompare:"greater-equal"},
    }).catch(e=>{c.report("Two-sided hair and leaf lighting disabled: "+String(e),false);return undefined;}),v=>w.mainCards=v);
    run("transmissive glass",module(c,"transmissive glass",rigRest,swayState,geomWgsl,surfaceWgsl,
      packBindings,shelterSample,packSurface,voxelGrid,voxelReflection,glazing)
      .then(m=>d.createRenderPipelineAsync({
        label:"transmissive glass",layout:mainLayout,
        vertex:{module:m,entryPoint:"vs_main",buffers:[VERTEX_LAYOUT]},
        fragment:{module:m,entryPoint:"fs_glass",targets:[{format:HDR_FORMAT,blend:{
          color:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},
          alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},
        }}]},
        primitive:{...prim,cullMode:"none"},
        depthStencil:{format:"depth32float",depthWriteEnabled:false,depthCompare:"greater-equal"},
      })).catch(e=>{c.report("Transmissive glass disabled: "+String(e),false);return undefined;}),v=>w.glassPipe=v);
    run("decals",d.createRenderPipelineAsync({
      label:"surface decals",layout:mainLayout,
      vertex:{module:mMain,entryPoint:"vs_main",buffers:[VERTEX_LAYOUT]},
      fragment:{module:mMain,entryPoint:"fs_main",targets:[{format:HDR_FORMAT,blend:{
        color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},
        alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},
      }}]},
      primitive:prim,depthStencil:{format:"depth32float",depthWriteEnabled:false,depthCompare:"greater-equal"},
    }),v=>w.decalPipe=v);
    run("sky", d.createRenderPipelineAsync({
      label: "sky", layout: mainLayout,
      vertex: { module: mMain, entryPoint: "vs_sky" },
      fragment: { module: mMain, entryPoint: "fs_sky", targets: [{ format: HDR_FORMAT }] },
      primitive: { topology: "triangle-list" },
      depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
    }), (v) => (w.skyPipe = v));
    run("rain",module(c,"rain",dripShader,rainWgsl,shelterSample).then(mRain=>d.createRenderPipelineAsync({
      label:"rain",layout:d.createPipelineLayout({bindGroupLayouts:[frame,w.rainLayout]}),
      vertex:{module:mRain,entryPoint:"vs_rain"},
      fragment:{module:mRain,entryPoint:"fs_rain",targets:[{format:HDR_FORMAT,
        blend:{color:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}}}]},
      primitive:{topology:"triangle-list"},depthStencil:{format:"depth32float",depthCompare:"greater-equal",depthWriteEnabled:false},
    })).catch(e=>{c.report("Rain disabled: "+String(e),false);return undefined;}),v=>w.rainPipe=v);
    const steamLayout=makeBgl(d,"steam lighting",[[0,STAGE.VF,"ub"],[5,STAGE.V,"sr"]]);
    w.steamBG=d.createBindGroup({layout:steamLayout,entries:[
      {binding:0,resource:{buffer:c.b.frame}},{binding:5,resource:{buffer:c.b.lights}},
    ]});
    run("Alley steam",module(c,"alley steam",steamWgsl).then(shader=>d.createRenderPipelineAsync({
      label:"alley steam",layout:d.createPipelineLayout({bindGroupLayouts:[steamLayout]}),
      vertex:{module:shader,entryPoint:"vs_steam"},
      fragment:{module:shader,entryPoint:"fs_steam",targets:[{format:HDR_FORMAT,blend:{
        color:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},
        alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},
      }}]},
      primitive:{topology:"triangle-list"},
      depthStencil:{format:"depth32float",depthCompare:"greater",depthWriteEnabled:false},
    })).catch(e=>{c.report("Alley steam disabled. "+String(e),false);return undefined;}),v=>w.steamPipe=v);
    await Promise.all(jobs);
    w.rebuild();
    return w;
  }

  /** Bind groups and pass descriptors that reference size/quality dependent textures. */
  rebuild(): void {
    const c = this.c, d = c.device, t = c.t, b = c.b;
    this.cullBG = d.createBindGroup({ label: "cull", layout: this.cullBGL, entries: [
      { binding: 0, resource: { buffer: b.visible } }, { binding: 1, resource: { buffer: b.args } }, { binding: 2, resource: t.hizAll }, { binding: 3, resource: {buffer:b.cullScratch} },
    ] });
    this.lightBG = d.createBindGroup({ label: "lights", layout: this.lightBGL, entries: [
      { binding: 0, resource: { buffer: b.clusterCount } }, { binding: 1, resource: { buffer: b.clusterIdx } }, { binding: 2, resource: { buffer: b.lightsView } },
    ] });
    this.shadeBG = d.createBindGroup({ label: "shade", layout: this.shadeBGL, entries: [
      { binding: 0, resource: { buffer: b.clusterCount } }, { binding: 1, resource: { buffer: b.clusterIdx } },
      { binding: 2, resource: t.shadowAll }, { binding: 3, resource: t.aoView }, { binding: 4, resource: t.ssrView }, { binding: 5, resource: t.bounceView }, {binding:6,resource:t.fogAccView}, {binding:7,resource:{buffer:this.voxels.grid}},
    ] });
    this.fogBG=d.createBindGroup({layout:this.fogLayout,entries:[
      {binding:0,resource:{buffer:b.clusterCount}},{binding:1,resource:{buffer:b.clusterIdx}},{binding:2,resource:t.fogAccView},
    ]});
    this.drawBG = d.createBindGroup({ label: "draw", layout: c.bgl.draw, entries: [
      { binding: 0, resource: { buffer: b.visible } }, { binding: 1, resource: { buffer: b.drawParams, size: 16 } }, {binding:2,resource:{buffer:b.cullScratch}}, {binding:3,resource:{buffer:b.sway}}, {binding:4,resource:{buffer:b.rigs}}, {binding:5,resource:{buffer:b.cloth}},
    ] });
    this.dShadow.length=0;this.dStaticShadow.length=0;
    this.copySource.length=0;this.copyDest.length=0;
    this.copySize=[c.q.shadowRes,c.q.shadowRes,1];
    for(let i=0;i<3;i++) {
      this.dShadow.push({label:"moving shadow "+i,colorAttachments:[],
        depthStencilAttachment:{view:t.shadowLayer[i],depthLoadOp:"load",depthStoreOp:"store"}});
      this.dStaticShadow.push({label:"cache shadow "+i,colorAttachments:[],
        depthStencilAttachment:{view:t.shadowStaticLayer[i],depthLoadOp:"clear",depthStoreOp:"store",depthClearValue:0}});
      this.copySource.push({texture:t.shadowStatic,origin:[0,0,i],aspect:"depth-only"});
      this.copyDest.push({texture:t.shadow,origin:[0,0,i],aspect:"depth-only"});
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
    p.dispatchWorkgroups(Math.ceil(c.drawCapacity * NUM_VIEWS / 64));
    p.setPipeline(this.cull);
    p.dispatchWorkgroups(Math.max(1, Math.ceil(total / 64)));
    p.setPipeline(this.prefix);
    p.dispatchWorkgroups(NUM_VIEWS);
    p.setPipeline(this.scatter);
    p.dispatchWorkgroups(Math.max(1,Math.ceil(total/64)));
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

  private drawView(p: GPURenderPassEncoder, view: number, decal=0, cards=-1, glass=false): void {
    const c = this.c;
    for (let m = 0; m < c.drawCount; m++) {
      if(c.decals[m]!==decal || (cards>=0&&c.cards[m]!==cards) || (c.diagnostic===6&&c.cards[m])) continue;
      if(glass ? c.glazing[m]===0 : c.glazing[m]===2) continue;
      const k = view * c.drawCapacity + m;
      p.setBindGroup(1, this.drawBG, c.drawOffsets, k, 1);
      p.drawIndexedIndirect(c.b.args,(glass?NUM_VIEWS*c.drawCapacity+m:k)*20);
    }
  }

  encodeShadows(enc:GPUCommandEncoder, statics:number, moving:number): void {
    const c=this.c;
    let count=0;
    for(let i=0;i<c.q.cascades;i++) {
      count+=(statics>>i)&1;
      count+=(moving>>i)&1;
    }
    let at=0;
    for(let kind=0;kind<2;kind++) {
      const mask=kind===0?statics:moving;
      for(let i=0;i<c.q.cascades;i++) {
        if(!(mask&(1<<i)))continue;
        const desc=kind===0?this.dStaticShadow[i]:this.dShadow[i];
        if(kind===1) enc.copyTextureToTexture(this.copySource[i],this.copyDest[i],this.copySize);
        desc.timestampWrites=count===1?c.ts.both[PASS.shadow]:
          at===0?c.ts.begin[PASS.shadow]:at===count-1?c.ts.end[PASS.shadow]:undefined;
        at++;
        const p=enc.beginRenderPass(desc);
        p.setPipeline(this.shadowPipe);
        p.setBindGroup(0,c.frameBG);
        p.setBindGroup(3,this.packs.group);
        p.setVertexBuffer(0,c.b.vertex);
        p.setIndexBuffer(c.b.index,"uint32");
        this.drawView(p,(kind===0?4:1)+i);
        p.end();
      }
    }
  }

  encodeFog(enc: GPUCommandEncoder): void {
    if(!this.fogPipe) return;
    const c=this.c;
    const p=enc.beginComputePass(this.fogPass);
    p.setPipeline(this.fogPipe);
    p.setBindGroup(0,c.frameBG);
    p.setBindGroup(1,this.fogBG);
    p.dispatchWorkgroups(Math.ceil(c.q.fog[0]/8),Math.ceil(c.q.fog[1]/8));
    p.end();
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
    p.setBindGroup(3,this.packs.group);
    const cards=this.preCards&&this.mainCards?1:0;
    this.drawView(p,0,0,cards?0:-1);
    if(cards && this.preCards) {
      p.setPipeline(this.preCards);
      this.drawView(p,0,0,1);
    }
    p.end();
  }

  encodeMain(enc: GPUCommandEncoder, rain: number, steam: boolean, drips: boolean): void {
    const c = this.c;
    const p = enc.beginRenderPass(this.dMain);
    p.setViewport(0, 0, c.rw, c.rh, 0, 1);
    p.setScissorRect(0, 0, c.rw, c.rh);
    p.setBindGroup(0, c.frameBG);
    p.setBindGroup(2, this.shadeBG);
    p.setBindGroup(3,this.packs.group);
    p.setPipeline(this.mainPipe);
    p.setVertexBuffer(0, c.b.vertex);
    p.setIndexBuffer(c.b.index, "uint32");
    const cards=this.preCards&&this.mainCards?1:0;
    this.drawView(p,0,0,cards?0:-1);
    if(cards && this.mainCards) {
      p.setPipeline(this.mainCards);
      this.drawView(p,0,0,1);
    }
    p.setPipeline(this.skyPipe);
    p.setBindGroup(1, this.drawBG, c.drawOffsets, 0, 1);
    p.draw(3);
    p.setPipeline(this.decalPipe);
    this.drawView(p,0,1);
    if(this.glassPipe){
      p.setPipeline(this.glassPipe);
      this.drawView(p,0,0,-1,true);
    }
    if(steam&&this.steamPipe&&this.steamBG) {
      p.setPipeline(this.steamPipe);
      p.setBindGroup(0,this.steamBG);
      p.draw(6,STEAM_PUFFS);
    }
    if ((rain>0 || drips) && this.rainPipe) {
      p.setPipeline(this.rainPipe);
      p.setBindGroup(0,c.frameBG);
      p.setBindGroup(1,this.rainBG);
      if(rain>0) p.draw(6,rain);
      if(drips) p.draw(6,DRIP_COUNT,0,DRIP_FIRST);
    }
    p.end();
  }
}
