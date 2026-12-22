import { BONE, ERA, FLAG, H, I, LOOK_SHIFT, INSTANCE_WORDS, L, LIGHT_WORDS, MATERIAL as M, MESH, S, SNAP_BYTES, SNAP_CONTROL, SNAP_CONTROL_WORDS, SNAP_HEADER_WORDS, SNAP_SLOTS, SNAP_WORDS, STATS_WORDS, TICK_HZ, type FromRender, type Quality, type ToRender, type Tune } from "../../shared/contract.ts";

import { CLOTH_LOOK, costumePack } from "./cloth-fixture.ts";
import { restParts } from "./portrait-pose.ts";
import { RigReplay } from "./rig-replay.ts";
import { HERO_MATERIAL, HERO_MESH, heroPack } from "./hero-pack.ts";

const canvas = document.querySelector("canvas")!;
const status = document.querySelector("output")!;
const params = new URLSearchParams(location.search);
const snap = new SharedArrayBuffer(SNAP_BYTES);
const stats = new SharedArrayBuffer(STATS_WORDS * 4);
const sf = new Float32Array(snap), su = new Uint32Array(snap), ctrl = new Int32Array(snap, 0, SNAP_CONTROL_WORDS);
const readings = new Float32Array(stats);
const portrait=params.get("portrait");
const shaderCheck=params.has("shader-check");
const worker = shaderCheck ? new Worker(new URL("./shader-worker.ts",import.meta.url),{type:"module"})
  : portrait ? new Worker(new URL("./portrait-worker.ts",import.meta.url),{type:"module"}) : params.has("post")
  ? new Worker(new URL("../worker.ts", import.meta.url), { type: "module" })
  : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
const errors: string[] = [];
let rendererReady=false;
const hero = params.has("hero");
const loadedAssets: number[] = [];
const shot = Number(params.get("shot")) || 1;
const stress = params.has("stress");
const cloth= params.has("cloth");
const sampleRate = Number(params.get("hz")) || TICK_HZ;
let teleport=false;
let heldPortrait=-1;
let replay:RigReplay|undefined;
let replayStart=0;
let replayTime=0;
let knownPacks=0;
let acknowledgedPacks=0;
const restHeadTorso=restParts[BONE.HEAD][1]-restParts[BONE.TORSO][1];
let blend = shot === 6 ? 1 : 0;
let era: number = blend ? ERA.FUTURE : ERA.PRESENT;
let moving = params.has("move");
let frame = 0;
const count = portrait ? BONE.COUNT : cloth ? BONE.COUNT*6 : stress ? 1000 : shot === 4 ? 0 : 7;
const stat = new ArrayBuffer(50_000 * INSTANCE_WORDS * 4);
const statF = new Float32Array(stat), statU = new Uint32Array(stat);
const lights = new ArrayBuffer(300 * LIGHT_WORDS * 4);
const lf = new Float32Array(lights), lu = new Uint32Array(lights);
let ns = 0, nl = 0;

function record(f: Float32Array, u: Uint32Array, o: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
  material: number, rgb: number, mesh: number, mask: number, emission: number, yaw: number, entity: number): void {
  f[o+I.POS] = x; f[o+I.POS+1] = y; f[o+I.POS+2] = z;
  f[o+I.SCALE] = sx; f[o+I.SCALE+1] = sy; f[o+I.SCALE+2] = sz;
  f[o+I.ROT+1] = Math.sin(yaw * .5); f[o+I.ROT+3] = Math.cos(yaw * .5);
  f[o+I.EMISSIVE] = emission;
  u[o+I.FLAGS] = mask | FLAG.CAST_SHADOW;
  u[o+I.MATERIAL] = material; u[o+I.MESH] = mesh; u[o+I.ENTITY] = entity;
  u[o+I.TINT] = 0xff000000 | (rgb >>> 16) | (rgb & 0xff00) | ((rgb & 255) << 16);
}

function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: number, tint = 0xffffff,
  mesh: number = MESH.BEVEL_BOX, mask: number = ERA.BOTH, emission = 0, yaw = 0): void {
  record(statF, statU, ns++ * INSTANCE_WORDS, x,y,z,sx,sy,sz,mat,tint,mesh,mask,emission,yaw,0);
}

function light(x: number, y: number, z: number, range: number, r: number, g: number, b: number, intensity: number, mask: number = ERA.BOTH): void {
  const o = nl++ * LIGHT_WORDS;
  lf[o+L.POS] = x; lf[o+L.POS+1] = y; lf[o+L.POS+2] = z; lf[o+L.RANGE] = range;
  lf[o+L.COLOR] = r; lf[o+L.COLOR+1] = g; lf[o+L.COLOR+2] = b; lf[o+L.INTENSITY] = intensity;
  lf[o+L.COS_OUTER] = -1; lu[o+L.ERA] = mask;
}

function car(x: number, z: number): void {
  box(x,.78,z,1.82,1.48,4.6,M.CAR_PAINT,0x773b35,MESH.CAR_BODY);
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    box(x + side * .82,.34,z + end * 1.44,.68,.24,.68,M.RUBBER,0x454440,MESH.CYLINDER);
    statF[(ns-1)*INSTANCE_WORDS+I.ROT+2] = Math.SQRT1_2;
    statF[(ns-1)*INSTANCE_WORDS+I.ROT+3] = Math.SQRT1_2;
    box(x+side*.95,.34,z+end*1.44,.45,.052,.45,M.METAL,0x647077,MESH.CYLINDER);
    statF[(ns-1)*INSTANCE_WORDS+I.ROT+2] = Math.SQRT1_2;
    statF[(ns-1)*INSTANCE_WORDS+I.ROT+3] = Math.SQRT1_2;
  }
  for (const side of [-1, 1]) {
    box(x + side * .58,.66,z-2.25,.36,.12,.08,M.GLASS,0xa9ada2);
    box(x + side * .61,.65,z+2.27,.35,.1,.05,M.NEON,0xa62b17,MESH.BEVEL_BOX,ERA.BOTH,.8);
  }
}
box(0,-.27,-27,110,.5,115,M.ASPHALT,0x999898,MESH.BOX);
if(params.has("glass")) {
  box(0,1.40,-4.2,3.8,2.65,.016,M.GLASS,0x969b9b,MESH.BOX);
  box(0,2.74,-4.25,4.1,.16,.23,M.PAINTED_METAL,0x313339);
  for(const side of [-1,1]) box(side*1.92,1.42,-4.25,.16,2.80,.23,M.PAINTED_METAL,0x313339);
  box(0,1.43,-8.2,5,3.1,.19,M.BRICK,0xb98a77,MESH.BOX);
  box(-.72,.51,-6.2,1.15,1.02,.72,M.LEATHER,0xa95c36);
  box(.92,.52,-6.9,.68,1.04,.65,M.CLOTH,0x739f90);
  box(0,1.86,-7.75,.69,.15,.16,M.NEON,0xffb57a,MESH.BEVEL_BOX,ERA.BOTH,3);
  light(0,2.5,-6.35,5.5,1,.53,.29,11);
  light(-1.8,2.7,-3.8,5,1,.86,.58,7);
} else if(portrait) {
  // A neutral stage keeps background and accent lighting identical between subjects.
  light(-1.45,1.62,1.65,6,.96,.98,1,7.0);
} else if (shot === 2) {
  box(-2.74,3.8,-6,.5,7.7,28,M.BRICK,0x857977,MESH.BOX);
  box(2.74,3.8,-6,.5,7.7,28,M.BRICK,0xc0b0a0,MESH.BOX);
  box(0,3.8,-19,8,7.7,.5,M.CONCRETE,0x77726d,MESH.BOX);
  box(-2.4,2.3,-5.2,.14,.68,2.2,M.NEON,0xff2e1c,MESH.BEVEL_BOX,ERA.BOTH,24);
  box(-1.1,1.62,-5.8,.24,3.3,1.45,M.CONCRETE,0x4b4540);
  box(1.93,.52,-8.6,.74,1.04,.63,M.PAINTED_METAL,0x37503c);
  light(-2.25,2.3,-5.2,6,1,.075,.045,4.8);
} else {
  for (const side of [-1, 1]) {
    box(side*4.55,.02,-25,2.7,.24,100,M.PAVEMENT,0x9b9690,MESH.BOX);
    box(side*3.2,.025,-25,.17,.25,100,M.CONCRETE,0xb5aa93,MESH.BOX);
    for (let i=0; i<10; i++) {
      const z = 1 - i * 7.85;
      const height = 11.5 + (i * 7 % 15);
      box(side*8.4,height/2,z,5.1,height,7.68,M.FACADE_OLD,0x928172,MESH.BOX,ERA.PRESENT);
      box(side*8.4,height/2,z,5.1,height,7.68,M.FACADE_FUTURE,0xa89d9e,MESH.BOX,ERA.FUTURE);
      if (i % 2 === 0) {
        box(side*4.45,3.2,z,.13,6.4,.14,M.PAINTED_METAL,0x384134);
        box(side*4,6.3,z,1,.16,.25,M.METAL,0x6c6559);
        box(side*3.62,6.21,z,.28,.06,.24,M.NEON,0xffa04b,MESH.BEVEL_BOX,ERA.BOTH,6);
        light(side*3.62,6.08,z,11,1,.43,.16,38);
      }
      if (i < 5) for(let floor=1; floor<4; floor++) {
        box(side*5.8,floor*3.4,z,.23,.12,7.68,M.CONCRETE,0x928879);
      }
    }
  }
  box(-4.38,3.52,-13.5,2.9,.22,7,M.PAINTED_METAL,0x614337);
  box(-3.02,3.58,-13.5,.19,.57,6.1,M.SIGN,0xff4f30,MESH.BEVEL_BOX,ERA.PRESENT,15);
  box(-3.02,3.58,-13.5,.2,.57,6.1,M.SIGN,0xffa237,MESH.BEVEL_BOX,ERA.FUTURE,15);
  box(-5.68,1.7,-13.5,.21,2.93,6.4,M.GLASS,0x867c64);
  for (let i=0;i<5;i++) box(-5.54,1.72,-16.2+i*1.36,.14,2.95,.09,M.PAINTED_METAL,0x433d35);
  light(-3.06,3.53,-13.3,11,1,.09,.045,31,ERA.PRESENT);
  light(-3.06,3.53,-13.3,11,1,.26,.045,31,ERA.FUTURE);
  light(-5.04,2.55,-13.3,6,1,.59,.31,20);
  light(4.9,2.6,-34,10,.52,.91,.64,22);
  box(1.54,.003,-20,.08,.013,45,M.PAINTED_METAL,0x92846e,MESH.BOX);
  for (let j=0;j<12;j++) box(0,.004,4-j*5,.11,.012,2.1,M.CONCRETE,0xa99976,MESH.BOX);
  car(shot === 4 ? .2 : 2.05, shot === 4 ? -4.3 : -17);
}
if (stress) {
  for (;ns<50_000;) {
    const i = ns;
    box(i % 260 * 1.3 - 169, .24 + Math.floor(i / 260) % 4 * .45, -30 - Math.floor(i / 260) * 1.2, .35,.4,.35,M.CONCRETE,0x8f897f);
  }
  for (;nl<300;) light(nl % 30 * 3 - 45,3,-25 - Math.floor(nl / 30)*10,6,1,.53,.22,8);
}
function post(message: ToRender, transfer: Transferable[] = []): void { worker.postMessage(message, transfer); }
function resize(): void { post({type:"resize",width:Math.round(innerWidth*devicePixelRatio),height:Math.round(innerHeight*devicePixelRatio)}); }
function tick(): void {
  frame++;
  const slot = frame % SNAP_SLOTS;
  const h = SNAP_CONTROL_WORDS + slot * SNAP_WORDS;
  const t = frame / sampleRate;
  const sx = portrait ? Number(params.get("x")??0) : shot === 2 ? .15 : shot === 4 ? 3.4 : .48;
  const sy = portrait ? Number(params.get("y")??1.58) : shot === 4 ? 1.55 : 1.65;
  const sz = portrait ? 1.5 : shot === 2 ? 2.0 : shot === 4 ? -.4 : 2;
  sf[h+H.CAM_POS] = sx + (teleport?4:0) + (moving && !portrait ? Math.sin(t*.9)*.8 : 0); sf[h+H.CAM_POS+1]=sy; sf[h+H.CAM_POS+2]=sz;
  sf[h+H.CAM_YAW] = portrait ? 0 : shot === 4 ? .65 : shot === 2 ? -.015 : .105; sf[h+H.CAM_PITCH] = portrait ? Number(params.get("pitch")??0) : shot === 4 ? -.15 : -.065;
  sf[h+H.CAM_FOV]=Number(params.get("fov")??(portrait?37:50))*Math.PI/180;
  sf[h+H.PLAYER_POS] = sx; sf[h+H.PLAYER_POS+2] = sz-2.6;
  su[h+H.TICK] = frame; su[h+H.COUNT] = count; sf[h+H.TIME] = t; su[h+H.ERA] = era; sf[h+H.ERA_BLEND] = blend;
  const px = shot === 2 ? 1.44 : -.43, pz = shot === 2 ? -6.0 : -2.1;
  if(portrait && replay && (moving||heldPortrait>=0)){
    replayTime=heldPortrait>=0?heldPortrait:Math.min(replay.duration,Math.max(0,t-replayStart));
    const first=h+SNAP_HEADER_WORDS;
    su[h+H.TICK]=replay.write(replayTime,su,sf,first);
    // Both neutral subjects use the same captured motion, with their own look.
    su[first+I.FLAGS]=(su[first+I.FLAGS]&~(255<<LOOK_SHIFT))|((portrait==="mira"?2:1)<<LOOK_SHIFT);
    Atomics.store(ctrl,SNAP_CONTROL.LATEST,slot);
    Atomics.store(ctrl,SNAP_CONTROL.SEQ,frame);
    return;
  }
  for (let i=0; i<count; i++) {
    const o = h+SNAP_HEADER_WORDS+i*INSTANCE_WORDS;
    if(portrait) {
      const rest=restParts[i];
      const turn=Math.PI+Number(params.get("yaw")??0);
      const x=Math.cos(turn)*rest[0]+Math.sin(turn)*rest[2];
      const z=Math.cos(turn)*rest[2]-Math.sin(turn)*rest[0];
      record(sf,su,o,x,rest[1],z,rest[3],rest[4],rest[5],i===BONE.HEAD?M.SKIN:M.CLOTH,0xbd9a85,MESH.BEVEL_BOX,ERA.PRESENT,0,turn,i+1);
      su[o+I.FLAGS]|=FLAG.PERSON|(i===BONE.PELVIS?(portrait==="mira"?2:1)<<LOOK_SHIFT:0);
      continue;
    }
    if(cloth){
      const person=Math.floor(i/BONE.COUNT),part=i%BONE.COUNT;
      const swing=Math.sin(t*4.3+person*.62);
      const h=1.75,pelvis=h*.555,chest=pelvis+h*.045,neck=chest+h*.27;
      const lh=[pelvis,chest+h*.135,neck+h*.0825,neck-h*.135,neck-h*.135,neck-h*.295,neck-h*.295,neck-h*.405,neck-h*.405,
        h*.4075,h*.4075,h*.1675,h*.1675,h*.0225,h*.0225];
      const isLeft=part===BONE.UARM_L||part===BONE.LARM_L||part===BONE.HAND_L||part===BONE.ULEG_L||part===BONE.LLEG_L||part===BONE.FOOT_L;
      const side=isLeft?-1:1;
      const px=(person%3-1)*1.65+swing*.17;
      const pz=-1.2-Math.floor(person/3)*2.0;
      const width=part===BONE.PELVIS?.37:part===BONE.TORSO?.42:part===BONE.HEAD?.167:part<BONE.ULEG_L?.19:.22;
      const sizeY=part===BONE.PELVIS?.175:part===BONE.TORSO?.473:part===BONE.HEAD?.218:part<BONE.ULEG_L?.30:.42;
      const depth=part===BONE.PELVIS?.201:part===BONE.TORSO?.227:part===BONE.HEAD?.201:width;
      record(sf,su,o,px+(part<3?0:side*(part<BONE.ULEG_L?.24:.103)),lh[part]+Math.sin(t*8+person)*.04,pz,
        width,sizeY,depth,M.CLOTH,0x784e39,MESH.BEVEL_BOX,ERA.PRESENT,0,0,1+person*32+part);
      su[o+I.FLAGS]|=FLAG.PERSON|(part===BONE.PELVIS?CLOTH_LOOK<<LOOK_SHIFT:0)|(teleport?FLAG.NO_INTERPOLATE:0);
      continue;
    }
    const limb = i>1 && i<7;
    const x = i>=7 ? i%40-20 : px + (i===2 ? -.22 : i===3 ? .22 : i===4 ? -.12 : i===5 ? .12 : 0);
    const y = i===0 ? 1.64 : i===1 ? 1.25 : i<4 ? 1.11 : i<6 ? .48 : i===6 ? .88 : .34;
    record(sf,su,o,x,y,i>=7 ? -15-Math.floor(i/40)*2.5+Math.sin(t+i)*.4 : pz, i===1 ? .46 : .22,i===0 ? .26 : i===1 ? .62 : limb ? .73 : .26,.24,
      i===0 ? M.SKIN : M.CLOTH,i===0 ? 0xd5916f : 0x525345,i===0 ? MESH.HEAD : i===1 ? MESH.TORSO : MESH.CAPSULE,ERA.BOTH,0,0,i+1);
  }
  if(portrait){
    const first=h+SNAP_HEADER_WORDS;
    const head=first+BONE.HEAD*INSTANCE_WORDS+I.POS;
    const torso=first+BONE.TORSO*INSTANCE_WORDS+I.POS;
    const gap=Math.hypot(sf[head]-sf[torso],sf[head+1]-sf[torso+1],sf[head+2]-sf[torso+2]);
    if(Math.abs(gap-restHeadTorso)>.02) throw Error("Portrait rest rig changed head–torso distance at tick "+frame);
  }
  Atomics.store(ctrl,SNAP_CONTROL.LATEST,slot);
  Atomics.store(ctrl,SNAP_CONTROL.SEQ,frame);
}

worker.onmessage = ({ data }: MessageEvent<FromRender>) => {
  if (data.type === "progress") status.value = data.label;
  if (data.type === "assetMeshes") {
    acknowledgedPacks++;
    loadedAssets.push(...data.ids);
    if (hero && data.ids.includes(HERO_MESH)) {
      const one=new ArrayBuffer(INSTANCE_WORDS*4);
      record(new Float32Array(one),new Uint32Array(one),0,.9,.1,-1.1,.8,1.4,1,HERO_MATERIAL,0xffffff,HERO_MESH,ERA.BOTH,0,0,0);
      post({type:"chunk",cx:1,cz:0,instances:one,lights:new ArrayBuffer(0)},[one]);
    }
  }
  if (data.type === "error") { errors.push(data.message); status.value = data.message; console.error(data.message); }
  if (data.type === "ready") {
    rendererReady=true;
    status.value = "";
    if(!shaderCheck)post({type:"start"});
  }
};
worker.onerror = e => { errors.push(e.message); console.error(e.message); };
const surface = canvas.transferControlToOffscreen();
const quality = (params.get("quality") ?? "high") as Quality;
post({type:"init",canvas:surface,width:Math.round(innerWidth*devicePixelRatio),height:Math.round(innerHeight*devicePixelRatio),snapshot:snap,stats,quality}, [surface]);
const instances = stat.slice(0,ns*INSTANCE_WORDS*4), lamps = lights.slice(0,nl*LIGHT_WORDS*4);
post({type:"chunk",cx:0,cz:0,instances,lights:lamps},[instances,lamps]);
if (portrait || params.has("packs")) {
  void fetch("/packs/index.json").then(r=>r.json() as Promise<import("../../shared/assets.ts").PackManifest>).then(async manifest => {
    knownPacks=manifest.packs.length;
    for (const entry of manifest.packs) {
      const array = await fetch(entry.url).then(r=>r.arrayBuffer());
      post({type:"assets",pack:array},[array]);
    }
  });
}
if(cloth) { const data=costumePack(); post({type:"assets",pack:data},[data]); }
if(hero) {
  const pack=heroPack();
  post({type:"assets",pack},[pack]);
}
post({type:"tune", tune:{hour:Number(params.get("hour") ?? (portrait?12:22)),fog:Number(params.get("fog") ?? 0),rain:Number(params.get("rain") ?? (portrait?0:1)),bounce:params.has("noBounce") || portrait ? 0 : 1, exposure:Number(params.get("exposure") ?? 1)}});
if(portrait && params.has("still")) post({type:"pause",paused:true});
if(portrait) void RigReplay.load().then(value=>{
  replay=value;
  if(moving)replayStart=frame/sampleRate;
}).catch(error=>{
  errors.push(String(error));console.error(error);
});
tick();
setInterval(tick,1000/sampleRate);
addEventListener("resize",resize);
Object.assign(window, {
  shaderCheckStatus: () => ({ready:rendererReady,errors}),
  reviewStats: () => ({error:errors,assets:loadedAssets,knownPacks,acknowledgedPacks,replayDuration:replay?.duration??0,
    replayTime,...Object.fromEntries(Object.entries(S).map(([k,v]) => [k,readings[v]]))}),
  reviewTune: (value:Partial<Tune>) => post({type:"tune",tune:value}),
  reviewEra: (target:number, amount:number) => { era = target; blend = amount; },
  reviewLens: (focus:number,strength:number,ease=0) => post({type:"lens",focus,strength,ease}),
  reviewPause: (value:boolean) => post({type:"pause",paused:value}),
  reviewHoldPose: () => { heldPortrait=replayTime; moving=false; },
  reviewJump: (value:boolean) => { teleport=value; },
  reviewMove: (value:boolean) => {
    if(value && portrait) {
      if(!replay)return false;
      replayStart=frame/sampleRate;heldPortrait=-1;
    }
    moving=value;
    return true;
  },
});
