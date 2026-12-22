import { ERA, INSTANCE_WORDS, S, type FromRender, type PerformanceMode, type ToRender, type Tune } from "../shared/contract.ts";
import { BUILTIN_GLASS_MESHES, FIRST_PACK_BUCKET, DYN_BASE, FRAME, MATERIAL_SLOTS, NUM_VIEWS, chunkFadeOffset, drawBucketCapacity } from "./consts.ts";
import { createBuffers, createLayouts, createSamplers, headerFor, initDraws, type Ctx } from "./ctx.ts";
import { initGpu } from "./gpu.ts";
import { fillMaterials, LOOK_FUTURE, LOOK_PRESENT, QUALITY } from "./looks.ts";
import { forwardOf, invert, mul, orthoReversed, perspective, planesFromVP, viewFromYawPitch } from "./math.ts";
import { buildMeshes } from "./meshes.ts";
import { Post } from "./post.ts";
import { LightStore, Snapshots, StaticStore } from "./scene.ts";
import { Targets } from "./targets.ts";
import { PASS_NAMES, PresentationCadence, ScaleController, Timing } from "./timing.ts";
import { MaintenanceSchedule } from "./maintenance.ts";
import type { PackLook } from "../shared/assets.ts";
import { Cloth } from "./cloth.ts";
import { DrawAudit } from "./draw-audit.ts";
import { HiZ } from "./hiz.ts";
import { Packs } from "./packs.ts";
import { Weather } from "./weather.ts";
import { hasMeterLamp, steamOrigin } from "./steam.ts";
import { Sway } from "./sway.ts";
import { Voxels } from "./voxel.ts";
import { WorldPasses } from "./world.ts";
import { MESH } from "../shared/contract.ts";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const pending: ToRender[] = [];
const tune: Tune = { hour: 17.5, rain: 1, fog: 1, bounce: 1, exposure: 1, view: "final" };
const weather = new Weather();
const views: Tune["view"][] = ["final", "albedo", "normal", "roughness", "direct", "bounce", "ao", "reflections", "overdraw"];
const raw = new ArrayBuffer(FRAME.bytes);
const f = new Float32Array(raw);
const u = new Uint32Array(raw);
const O = FRAME.off;
const proj = new Float32Array(16);
const view = new Float32Array(16);
const vp = new Float32Array(16);
const unjittered = new Float32Array(16);
const previous = new Float32Array(16);
const inverse = new Float32Array(16);
const forward = new Float32Array(3);
const splits = [13, 63, 165];
const radii = [13,64,160];
const cacheTravel=[1.5,5.0,15.0];
const cacheTurn=[.22,.35,.51];
const shadowOrigin=new Float32Array(15).fill(Infinity);
const jitterMax=32;
const haltonX=new Float32Array(jitterMax);
const haltonY=new Float32Array(jitterMax);
function radicalInverse(index:number,base:number):number {
  let value=0,factor=1/base;
  for(let digits=index;digits>0;digits=Math.floor(digits/base)) {
    value+=(digits%base)*factor;
    factor/=base;
  }
  return value-.5;
}
for(let i=0;i<jitterMax;i++) {
  haltonX[i]=radicalInverse(i+1,2);
  haltonY[i]=radicalInverse(i+1,3);
}
const frameTimes = new Float32Array(120);
const frameSorted = new Float32Array(120);
const submission: GPUCommandBuffer[] = [];
let c: Ctx;
let world: WorldPasses;
let post: Post;
let voxels: Voxels;
let packs: Packs;
let hiz: HiZ|undefined;
let sway: Sway|undefined;
let cloth: Cloth|undefined;
let packJobs = Promise.resolve();
let packsReceived=0;
let lastWave = -1;
let lastHour = -1;
let canvas: OffscreenCanvas;
let snapshots: Snapshots;
let statics: StaticStore;
let lights: LightStore;
let stats: Float32Array;
let scaler: ScaleController;
let performanceMode:PerformanceMode="smooth";
const cadence=new PresentationCadence();
const maintenance=new MaintenanceSchedule();
let gpuInFlight=0;
const gpuFrameFinished=()=>{gpuInFlight=Math.max(0,gpuInFlight-1);};
const profileUploads=import.meta.env.VITE_KADE_UPLOAD_PROFILE==="1";
const uploadFrames=profileUploads?new Float64Array(240*6):undefined;
let uploadFrameCount=0,traceLatePack=false,loggedLatePack=false;

function nextPackSlice():Promise<void> {
  return new Promise(resolve=>{
    let refresh=0;
    const nextRefresh=()=>{
      if(running && gpuInFlight>=2) {
        refresh=scope.requestAnimationFrame(nextRefresh);
        return;
      }
      scope.clearTimeout(fallback);
      resolve();
    };
    refresh=scope.requestAnimationFrame(nextRefresh);
    // A hidden page no longer receives refresh callbacks.
    const fallback=scope.setTimeout(()=>{
      scope.cancelAnimationFrame(refresh);
      resolve();
    },100);
  });
}

function updatePerformanceBudget(quality:typeof QUALITY.high):void {
  const cinematic=performanceMode==="cinematic";
  const hz=cinematic?30:60;
  const minimum=Math.max(quality.minScale,cinematic?.67:.50);
  // These ceilings held their target cadence on the warm, wet opening shot.
  const maximum=Math.min(quality.maxScale,cinematic?.85:.55);
  scaler.setRange(minimum,maximum,Math.min(quality.startScale,maximum),hz);
  cadence.setRate(hz);
  last=0;
  history=false;
}
let ready = false;
let meterCutLoaded=false;
let drawAudit:DrawAudit|undefined;
let running = false;
let paused=false;
let gpuTimingRequested=false;
const TIMING_INTERVAL=30;
let immediateLookChanges=true,instantLookChanges=false;
let visualTime=0;
let lensFocus=5,lensStrength=0;
let lensFromFocus=5,lensFromStrength=0,lensGoalFocus=5,lensGoalStrength=0;
let lensElapsed=0,lensDuration=0;
let dead = false;
let reviewPost = true;
let profileReview=import.meta.env.DEV && import.meta.env.VITE_KADE_PROFILE==="1";
const perfFlags=["normal","flat","noProbes","noLights","noFiltering","rawPresent","noCards"];
const perfParams=profileReview?new URL(scope.location.href).searchParams:undefined;
const diagnostic=Math.max(0,perfFlags.indexOf(perfParams?.get("kadeprobe")??"normal"));
let reviewLook: PackLook|undefined;
let portrait=false;
export function configureReview(postEffects: boolean, profile: boolean, look?: PackLook, nativePortrait=false): void {
  reviewPost=postEffects;profileReview=profile;reviewLook=look;portrait=nativePortrait;
}
let history = false;
let last = 0;
let previousEra = 0;
let previousTransition = false;
let lastX = Infinity, lastY = Infinity, lastZ = Infinity, lastYaw = Infinity, lastPitch = Infinity;
let resizePending = false;
let chunksChanged = true;
let chunkLightingChanged=false;
const send = (message: FromRender) => scope.postMessage(message);
function report(message: string, fatal: boolean): void {
  if (fatal) dead = true;
  send({ type: "error", message, fatal });
}

async function optional<T>(label: string, build: ()=>Promise<T>): Promise<T|undefined> {
  try { return await build(); }
  catch(e) { report(label+" disabled: "+(e instanceof Error?e.message:String(e)),false); return undefined; }
}

async function init(m: Extract<ToRender, {type: "init"}>): Promise<void> {
  let done = 0;
  function progress(label: string): void { send({ type: "progress", done: ++done, total: 28, label }); }
  canvas = m.canvas;
  canvas.width = Math.max(1, m.width);
  canvas.height = Math.max(1, m.height);
  const [gpu,manifest]=await Promise.all([
    initGpu(canvas,report),
    Packs.manifest().catch(e=>{report("Could not read asset catalog: "+String(e),false);return undefined;}),
  ]);
  const d=gpu.device;
  const drawCapacity=drawBucketCapacity(manifest?.catalog.length);
  progress("WebGPU device");
  const meshes=buildMeshes(), b=createBuffers(d,meshes,drawCapacity), samplers=createSamplers(d);
  const layouts = createLayouts(d, b, samplers);
  const q = QUALITY[m.quality];
  scaler=new ScaleController(q.minScale,q.maxScale,q.startScale);
  updatePerformanceBudget(q);
  if(portrait) scaler.fixed=1;
  const benchScale=Number(perfParams?.get("kadescale"));
  if(benchScale>=.5 && benchScale<=1) scaler.fixed=benchScale;
  const decals=new Uint8Array(drawCapacity),cards=new Uint8Array(drawCapacity),glazing=new Uint8Array(drawCapacity);
  for(let i=0;i<BUILTIN_GLASS_MESHES.length;i++) glazing[MESH.COUNT+i]=2;
  c={
    gpu, device: d, header: headerFor(drawCapacity), quality: m.quality, q, outW: canvas.width, outH: canvas.height,
    rw: 1, rh: 1, scale: scaler.scale, b, meshes, samplers, bgl: layouts, frameBG: layouts.frameBG,
    t: new Targets(d, canvas.width, canvas.height, q), ts: new Timing(d,gpu.timestamps,profileReview,decals,cards),
    parity: 0, frameNo: 0, drawOffsets: new Uint32Array(NUM_VIEWS * drawCapacity), drawCount: FIRST_PACK_BUCKET, drawCapacity, diagnostic,decals,cards,glazing,report,
  };
  initDraws(c);
  const mats = new Float32Array(MATERIAL_SLOTS * 8);
  fillMaterials(mats);
  d.queue.writeBuffer(b.materials, 0, mats);
  for(let i=0;i<4;i++) f[O.splash+i*4+3]=-1e6;
  f.set(LOOK_PRESENT, O.looks);
  f.set(LOOK_FUTURE, O.looks + LOOK_PRESENT.length);
  snapshots = new Snapshots(m.snapshot);
  statics = new StaticStore(d, b.instances, message => report(message, false));
  statics.enableFade(b.cullScratch,chunkFadeOffset(drawCapacity));
  lights = new LightStore(d, b.lights);
  stats = new Float32Array(m.stats);
  cloth=await optional("Loose cloth",()=>Cloth.create(c,progress));
  packs=new Packs(c,cloth,manifest);
  packs.setLooks(reviewLook?[reviewLook]:manifest?.looks);
  voxels = await Voxels.create(c, progress);
  [world,post,hiz,sway]=await Promise.all([
    WorldPasses.create(c,packs,voxels,progress),Post.create(c,voxels,progress),
    optional("Hierarchical depth",()=>HiZ.create(c,progress)),
    optional("Sway springs",()=>Sway.create(c,progress)),
  ]);
  if (dead) return;
  packs.enableGlazing(world.hasGlass);
  ready = true;
  send({ type: "ready" });
  for (const item of pending) handle(item);
  pending.length = 0;
}

function handle(m: ToRender): void {
  switch (m.type) {
    case "start":
      if (!running) { running = true; scope.requestAnimationFrame(frame); }
      break;
    case "resize":
      if (c.outW !== m.width || c.outH !== m.height) {
        c.outW = Math.max(1, m.width); c.outH = Math.max(1, m.height); resizePending = true;
      }
      break;
    case "quality":
      if (c.quality !== m.quality) {
        c.quality = m.quality; c.q = QUALITY[m.quality];
        updatePerformanceBudget(c.q);
        lights.dirty = true; resizePending = true;
      }
      break;
    case "performanceMode":
      if(performanceMode!==m.mode) {
        performanceMode=m.mode;
        updatePerformanceBudget(c.q);
      }
      break;
    case "pause":
      if(paused!==m.paused) {
        paused=m.paused;
        c.ts.resetMeasurements();
        stats[S.GPU_MS]=0;
      }
      break;
    case "gpuTiming":
      if(gpuTimingRequested!==m.enabled) {
        gpuTimingRequested=m.enabled;
        c.ts.resetMeasurements();
        stats[S.GPU_MS]=0;
      }
      break;
    case "lookChanges":
      immediateLookChanges=m.immediate;
      instantLookChanges=m.instant===true;
      break;
    case "lens":
      lensFromFocus=lensFocus;lensFromStrength=lensStrength;
      lensGoalFocus=Number.isFinite(m.focus)?Math.max(.24,Math.min(240,m.focus)):5;
      lensGoalStrength=Number.isFinite(m.strength)?Math.max(0,Math.min(1,m.strength)):0;
      lensDuration=Number.isFinite(m.ease)?Math.max(0,Math.min(10,m.ease)):0;
      lensElapsed=0;
      break;
    case "tune": {
      const {wetness,...changes}=m.tune;
      if(wetness!==undefined) weather.setWetness(wetness);
      Object.assign(tune,changes);history=false;
      // The existing debug view selector also works as a console command.
      if(import.meta.env.DEV && m.tune.view==="overdraw" && packs.auditMeshes) {
        try {
          drawAudit??=new DrawAudit(c,packs.auditMeshes);
          drawAudit.request();
        } catch(e) { report("Draw bucket inspection unavailable. "+String(e),false); }
      }
      break;
    }
    case "chunk": {
      if(m.cx===0&&m.cz===0)meterCutLoaded=hasMeterLamp(m.lights);
      const faded=statics.add(m.cx,m.cz,m.instances,m.fade?visualTime:undefined);
      lights.add(m.cx,m.cz,m.lights);
      chunksChanged ||= !faded;
      chunkLightingChanged=true;
      break;
    }
    case "dropChunk":
      if(m.cx===0&&m.cz===0)meterCutLoaded=false;
      statics.drop(m.cx,m.cz);lights.drop(m.cx,m.cz);chunksChanged=true;
      break;
    case "assets":
      packJobs = packJobs.then(async () => {
        const late=running;
        const warm=packsReceived++===0;
        if(profileUploads && late && !loggedLatePack)traceLatePack=true;
        const ids = await packs.load(m.pack,late||warm?nextPackSlice:undefined);
        chunksChanged = true; history = false;
        send({type:"assetMeshes",ids});
        if(traceLatePack&&uploadFrames) {
          traceLatePack=false;
          loggedLatePack=true;
          console.info("pack upload frames",JSON.stringify(Array.from(uploadFrames.subarray(0,uploadFrameCount*6))));
        }
      }).catch(e => report("Could not load asset pack: " + (e instanceof Error ? e.message : String(e)),false));
      break;
  }
}

function cascade(index: number, lx: number, ly: number, lz: number): void {
  const cam = snapshots.cam;
  const half = radii[index], ahead = splits[index] * .48;
  const x = cam.x + forward[0] * ahead;
  const y = cam.y + forward[1] * ahead;
  const z = cam.z + forward[2] * ahead;
  // Keep tall upstream casters as the first map tightens over the street.
  const distance = Math.max(20,half) * 2.5;
  viewFromYawPitch(view, x + lx * distance, y + ly * distance, z + lz * distance, Math.atan2(lx, lz), -Math.asin(ly));
  const texel = 2 * half / c.q.shadowRes;
  // At low sun angles a square light-space texel covers a long strip of street.
  // Fit the near maps more tightly along that axis and blend to the next map at the edge.
  const verticalScale = index<2 ? Math.max(.53,Math.min(1,ly*2.0)) : 1;
  const texelY = texel * verticalScale;
  view[12] = Math.round(view[12] / texel) * texel;
  view[13] = Math.round(view[13] / texelY) * texelY;
  orthoReversed(proj, half, 0, distance * 2);
  proj[5] /= verticalScale;
  const matrix = O.cascadeVP + index * 16;
  mul(f, proj, view, 0, 0, matrix);
  planesFromVP(f, O.cascadePlanes + index * 24, f, matrix);
  const i = O.cascadeInfo + index * 4;
  f[i] = texel; f[i+1] = half; f[i+2] = splits[index]; f[i+3] = texelY;
}

function frame(now: number): void {
  if (dead) return;
  try {
    const before=c.frameNo;
    const pendingGpu=gpuInFlight;
    const started=profileUploads?performance.now():0;
    if(cadence.ready(now) && gpuInFlight<2) draw(now);
    if(traceLatePack && uploadFrames && uploadFrameCount<240) {
      const at=uploadFrameCount++*6;
      uploadFrames[at]=performance.timeOrigin+now;
      uploadFrames[at+1]=performance.timeOrigin+started;
      uploadFrames[at+2]=performance.now()-started;
      uploadFrames[at+3]=c.frameNo-before;
      uploadFrames[at+4]=pendingGpu;
      uploadFrames[at+5]=c.ts.gpuMs;
    }
  }
  catch (e) { report(e instanceof Error ? e.message : String(e), true); return; }
  scope.requestAnimationFrame(frame);
}

function draw(now: number): void {
  const cpuStart = performance.now();
  if (!snapshots.update(now / 1000)) return;
  cadence.record(now);
  const dt=last?Math.max(1,now-last):performanceMode==="cinematic"?1000/30:1000/60;
  last = now;
  if (resizePending) {
    resizePending = false;
    canvas.width = c.outW; canvas.height = c.outH;
    const old = c.t;
    c.t = new Targets(c.device, c.outW, c.outH, c.q);
    world.rebuild(); post.rebuild(); hiz?.rebuild(); old.destroy();
    history = false;
  }
  const scaleChanged=scaler.step(dt);
  c.scale = scaler.scale;
  c.rw = Math.max(1, Math.round(c.outW * c.scale));
  c.rh = Math.max(1, Math.round(c.outH * c.scale));
  const cam = snapshots.cam;
  const era = snapshots.era === ERA.FUTURE ? ERA.FUTURE : ERA.PRESENT;
  const blend = snapshots.eraBlend;
  const transition = blend > 0.001 && blend < 0.999;
  const aspect = c.rw / c.rh;
  const fov = Math.max(.25, Math.min(2.5, cam.fov || 1));
  const near = .12;
  const scale=c.rh/c.outH;
  const jitterCount=Math.min(jitterMax,Math.ceil(8/(scale*scale)));
  const j=c.frameNo%jitterCount;
  const jx=portrait?0:2*haltonX[j]/c.rw, jy=portrait?0:2*haltonY[j]/c.rh;
  forwardOf(forward, cam.yaw, cam.pitch);
  viewFromYawPitch(view, cam.x, cam.y, cam.z, cam.yaw, cam.pitch);
  f.set(view, O.view);
  perspective(proj, fov, aspect, near, 0, 0);
  mul(unjittered, proj, view);
  perspective(proj, fov, aspect, near, jx, jy);
  mul(vp, proj, view);
  invert(inverse, vp);
  f.set(vp, O.viewProj); f.set(inverse, O.invViewProj);
  f.set(unjittered, O.viewProjU); f.set(history ? previous : unjittered, O.prevViewProjU);
  previous.set(unjittered);
  planesFromVP(f, O.planes, unjittered);
  const valid = history && !snapshots.cut && !chunksChanged && era === previousEra && transition === previousTransition;
  const stable = cam.x === lastX && cam.y === lastY && cam.z === lastZ && cam.yaw === lastYaw && cam.pitch === lastPitch;
  const effectDt=paused?0:Math.min(.1,dt/1000);
  visualTime+=effectDt;
  weather.update(tune,effectDt,visualTime);
  lensElapsed+=dt/1000;
  const lh=lensDuration>0?Math.min(1,lensElapsed/lensDuration):1;
  const ease=lh*lh*(3-2*lh);
  lensFocus=lensFromFocus+(lensGoalFocus-lensFromFocus)*ease;
  lensStrength=lensFromStrength+(lensGoalStrength-lensFromStrength)*ease;
  f[O.transmission]=+world.hasGlass;
  const activeLens=post.hasLens && lensStrength>.001;
  f[O.lensFocus]=lensFocus;f[O.lensStrength]=activeLens?lensStrength:0;
  f[O.portrait]=+portrait;
  u[O.probeMode]=diagnostic;
  const hour=weather.hour;
  f[O.weather]=weather.wetness; f[O.weather+1]=weather.puddles;
  f[O.weather+2]=weather.gutter; f[O.weather+3]=weather.cloud;
  f[O.wind]=weather.windX; f[O.wind+1]=weather.windZ;
  f[O.wind+2]=weather.temperature; f[O.wind+3]=weather.lightning;
  f.set(steamOrigin,O.steamSource);
  const elevation = Math.sin((hour-6.12)*Math.PI/12)*.91 + .065;
  const daylight = Math.max(0,Math.min(1,(elevation+.052)/.15));
  f[O.steamSource+3]=.23+weather.wetness*.11+(1-daylight)*.09;
  const sunlit = Math.max(0,Math.min(1,(elevation-.015)/.19));
  const sunY = Math.max(.042,elevation);
  const azimuth = (hour-11)*.255+.85;
  const horizontal = Math.sqrt(1-sunY*sunY);
  const lx = -Math.sin(azimuth)*horizontal, lz = Math.cos(azimuth)*horizontal;
  const w = Math.max(0,Math.min(1,(sunY-.05)/.64));
  const lxMix = LOOK_PRESENT[0]*(1-sunlit)+lx*sunlit;
  const lyMix = LOOK_PRESENT[1]*(1-sunlit)+sunY*sunlit;
  const lzMix = LOOK_PRESENT[2]*(1-sunlit)+lz*sunlit;
  const ll = Math.hypot(lxMix,lyMix,lzMix);
  const nx=portrait?.49:lxMix/ll, ny=portrait?.40:lyMix/ll, nz=portrait?.775:lzMix/ll;
  const look = O.looks;
  f[O.daylight] = daylight; f[O.hour] = hour;
  for (let i=0;i<2;i++) {
    const o = look+i*LOOK_PRESENT.length;
    f[o]=nx; f[o+1]=ny; f[o+2]=nz;
    // A clear low sun is six to eight times brighter than open shade, and shade is lit by blue sky. Keeping that ratio is
    // what gives the street form; the grade only finishes it.
    f[o+3]=.25*(1-daylight)+sunlit*(9.0+4.0*w);
    f[o+4]=.54+.46*daylight;
    f[o+5]=.69*(1-daylight)+(.52+.40*w*w)*daylight;
    f[o+6]=.96*(1-daylight)+(.22+.62*w*w)*daylight;
    f[o+20]=.024+.095*daylight; f[o+21]=.030+.140*daylight; f[o+22]=.043+.225*daylight;
    f[o+23]=weather.wetness;
    if(portrait) {
      f[o+3]=3.08; f[o+4]=1; f[o+5]=.98; f[o+6]=.96;
      f[o+20]=.18;f[o+21]=.18;f[o+22]=.18;
    }
  }
  const hourChanged = Math.abs(hour-lastHour) > .01;
  let expiredShadows=0;
  for(let i=0;i<c.q.cascades;i++) {
    const b=i*5;
    const moved=Math.hypot(cam.x-shadowOrigin[b],cam.y-shadowOrigin[b+1],cam.z-shadowOrigin[b+2]);
    const yaw=Math.atan2(Math.sin(cam.yaw-shadowOrigin[b+3]),Math.cos(cam.yaw-shadowOrigin[b+3]));
    const turned=Math.abs(yaw)>cacheTurn[i] || Math.abs(cam.pitch-shadowOrigin[b+4])>cacheTurn[i];
    if(moved>cacheTravel[i] || turned) expiredShadows|=1<<i;
  }
  maintenance.shadows(c.q.cascades,expiredShadows,!valid || chunkLightingChanged || hourChanged);
  const {staticShadows,movingShadows}=maintenance;
  for(let i=0;i<c.q.cascades;i++) {
    if(!(staticShadows&(1<<i)))continue;
    const b=i*5;
    shadowOrigin[b]=cam.x;shadowOrigin[b+1]=cam.y;shadowOrigin[b+2]=cam.z;
    shadowOrigin[b+3]=cam.yaw;shadowOrigin[b+4]=cam.pitch;
    cascade(i,nx,ny,nz);
  }
  lights.update(cam.x, cam.z, c.q.maxLights);
  f[O.camPos] = cam.x; f[O.camPos+1] = cam.y; f[O.camPos+2] = cam.z;
  f.set(forward, O.camFwd); f.set(snapshots.player, O.playerPos);
  snapshots.copySplashes(f,O.splash,visualTime);
  f[O.time]=visualTime; f[O.dt]=effectDt;
  f[O.renderSize] = c.rw; f[O.renderSize+1] = c.rh;
  f[O.outSize] = c.outW; f[O.outSize+1] = c.outH;
  f[O.materialMipBias]=Math.min(0,Math.log2(scale));
  const effectStep=c.scale<.68?3:2;
  f[O.effectStep]=effectStep;
  f[O.halfSize]=Math.ceil(c.rw/effectStep);f[O.halfSize+1]=Math.ceil(c.rh/effectStep);
  f[O.prevJitter] = f[O.jitter]; f[O.prevJitter+1] = f[O.jitter+1];
  f[O.jitter] = jx; f[O.jitter+1] = jy;
  f[O.tanHalfFov] = Math.tan(fov * .5); f[O.aspect] = aspect; f[O.near] = near;
  f[O.eraBlend] = blend; u[O.eraTarget] = era; f[O.transition] = +transition;
  f[O.waveRadius] = 360 * (era === ERA.FUTURE ? blend : 1 - blend);
  f[O.historyValid] = +valid; u[O.frame] = c.frameNo + 1;
  const dynamicCount=packs.applyCharacters(snapshots,f,O.planes,visualTime,immediateLookChanges,instantLookChanges||paused);
  u[O.drawCount] = c.drawCount; u[O.dynBase] = DYN_BASE; u[O.staticCount] = statics.high; u[O.dynCount] = dynamicCount;
  u[O.chunkFades]=statics.fading;
  u[O.lightCount] = lights.count; u[O.viewMask]=1|(movingShadows<<1)|(staticShadows<<4);
  f[O.cullDist] = 350;
  f[O.minPx] = .68 + Math.max(0,.80-c.scale)*2.7; f[O.rainAmount] = weather.rain;
  u[O.cascadeCount] = c.q.cascades; u[O.ssrSteps]=Math.min(c.q.ssrSteps,daylight>.83?16:c.scale<.62?18:27);
  u[O.aoSteps]=c.scale<.58?Math.min(4,c.q.aoSteps):c.q.aoSteps;
  u[O.hizMips] = c.t.hizMips; f[O.hizValid] = +((hiz?.written??false) && valid && stable && !transition && !scaleChanged && snapshots.count === 0);
  const fog = world.hasFog && weather.fog>.001 && daylight<.46 && reviewPost;
  f.set(c.q.fog,O.fogDim);
  f[O.fogDim+3]=c.q.fogFar;
  f[O.froxelFog]=+fog;
  f[O.fogAmount] = weather.fog; f[O.bounceAmount] = tune.bounce; f[O.exposureBias] = tune.exposure;
  u[O.debugView] = views.indexOf(tune.view);
  const wave = transition ? Math.floor(f[O.waveRadius] / 2) : -1;
  let rebuild = chunksChanged || chunkLightingChanged || hourChanged || era !== previousEra || wave !== lastWave;
  lastHour=hour;
  for (let i=0;i<2;i++) {
    const cell = i === 0 ? .5 : 1.5;
    const o = O.voxelOrigin+i*4;
    const x = Math.floor(cam.x / (cell*4))*cell*4 - cell*32;
    const y = Math.floor((cam.y-3) / (cell*4))*cell*4;
    const z = Math.floor(cam.z / (cell*4))*cell*4 - cell*32;
    rebuild ||= f[o] !== x || f[o+1] !== y || f[o+2] !== z;
    f[o]=x; f[o+1]=y; f[o+2]=z; f[o+3]=cell;
  }
  lastWave = wave;
  f[O.voxelReset] = +rebuild;
  maintenance.probes(rebuild);
  u[O.probeStart]=maintenance.probeStart;
  u[O.probeCount]=maintenance.probeCount;
  u[O.probeSample]=maintenance.probeSample;
  f[O.postEffects] = +reviewPost;
  const bloom = reviewPost && daylight<.38 && valid && c.scale>.56;
  f[O.bloomEnabled]=+bloom;
  f[O.screenEnabled]=+post.hasScreen;
  const q = c.device.queue;
  q.writeBuffer(c.b.frame, 0, raw);
  const bytes = dynamicCount * INSTANCE_WORDS * 4;
  if (bytes) {
    q.writeBuffer(c.b.instances, DYN_BASE * INSTANCE_WORDS * 4, snapshots.out, 0, bytes);
    q.writeBuffer(c.b.dynPrev, 0, snapshots.prevOut, 0, bytes);
    q.writeBuffer(c.b.rigs,0,packs.rigWords,0,dynamicCount*8);
  }
  let enc=c.device.createCommandEncoder({label:"scene"});
  world.encodeCull(enc,statics.high+dynamicCount);
  if(!paused) { sway?.encode(enc,dynamicCount); cloth?.encode(enc); }
  world.encodeLights(enc, lights.count);
  if (fog) world.encodeFog(enc);
  world.encodeShadows(enc,staticShadows,movingShadows);
  world.encodePrepass(enc);
  if(hiz) {
    if(stable && snapshots.count===0 && c.q.hiz) hiz.encode(enc);
    else hiz.written=false;
  }
  voxels.encode(enc, statics.high, rebuild, maintenance.probeCount);
  post.encodeEffects(enc);
  const steamVisible=reviewPost && meterCutLoaded && era===ERA.PRESENT &&
    Math.hypot(cam.x-steamOrigin[0],cam.y-steamOrigin[1],cam.z-steamOrigin[2])<44;
  const drips=reviewPost && meterCutLoaded && era===ERA.PRESENT && weather.gutter>.035;
  world.encodeMain(enc,reviewPost ? Math.round(c.q.rain*weather.rain) : 0,steamVisible,drips);
  // Give the compositor a command-buffer boundary before publishing a canvas
  // image. The GPU workload can overlap with the previous displayed frame.
  submission[0]=enc.finish();
  q.submit(submission);
  enc=c.device.createCommandEncoder({label:"present"});
  post.encodeFinish(enc,bloom,activeLens);
  const auditEncoded=import.meta.env.DEV && drawAudit?.encode(enc,cam,fov,statics.high,dynamicCount,u[O.viewMask]);
  const measured=(profileReview || (gpuTimingRequested && !paused))
    && c.frameNo%TIMING_INTERVAL===0 && c.ts.resolve(enc,c.b.args);
  submission[0] = enc.finish();
  q.submit(submission);
  if(auditEncoded)drawAudit?.readSubmitted();
  gpuInFlight++;
  const finished=q.onSubmittedWorkDone();
  void finished.then(gpuFrameFinished,gpuFrameFinished);
  if(measured)void finished.then(c.ts.mapPending,c.ts.mapPending);
  history=true; chunksChanged=false; chunkLightingChanged=false; previousEra=era; previousTransition=transition;
  lastX = cam.x; lastY = cam.y; lastZ = cam.z; lastYaw = cam.yaw; lastPitch = cam.pitch;
  stats[S.FPS] += (1000 / dt - stats[S.FPS]) * .08;
  stats[S.CPU_MS] += (performance.now() - cpuStart - stats[S.CPU_MS]) * .1;
  stats[S.GPU_MS] = paused ? 0 : c.ts.gpuMs; stats[S.RENDER_SCALE] = c.scale;
  stats[S.INSTANCES] = statics.total + snapshots.count; stats[S.VISIBLE] = c.ts.visible;
  stats[S.LIGHTS] = lights.count; stats[S.SIM_MS] = snapshots.stepMs; stats[S.PEOPLE] = snapshots.people;
  frameTimes[c.frameNo % frameTimes.length] = dt;
  if (maintenance.frameHistory) {
    frameSorted.set(frameTimes); frameSorted.sort(); stats[S.FRAME_P99] = frameSorted[118];
  }
  if(profileReview && c.frameNo%120===119) console.info("render profile",JSON.stringify({
    mode:perfFlags[diagnostic],performanceMode,scale:c.scale,internal:[c.rw,c.rh],gpu:c.ts.gpuMs,cpu:stats[S.CPU_MS],gpuInFlight,
    triangles:Array.from(c.ts.triangles),maskedTriangles:Array.from(c.ts.maskedTriangles),
    pass:Object.fromEntries(PASS_NAMES.map((name,i)=>[name,c.ts.passMs[i]])),
  }));
  c.frameNo++;
  c.parity ^= 1;
}

scope.onmessage = (event: MessageEvent<ToRender>) => {
  const m = event.data;
  if (dead) return;
  if (m.type === "init") { void init(m).catch(e => report(e instanceof Error ? e.message : String(e), true)); }
  else if (ready) handle(m);
  else pending.push(m);
};
