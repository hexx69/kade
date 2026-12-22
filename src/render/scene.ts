// CPU-side content stores: static instances (free-list over one big storage buffer), lights, and the dynamic
// instances interpolated between the last two snapshots by ENTITY id.
import {
  ERA, EVENT, EVENT_WORDS, FLAG, H, I, MAX_EVENTS, INSTANCE_WORDS, L, LIGHT_WORDS, MAX_DYNAMIC, SNAP_CONTROL, SNAP_CONTROL_WORDS, SNAP_SLOTS, SNAP_HEADER_WORDS, SNAP_WORDS, TICK_HZ,
} from "../shared/contract.ts";
import { CHUNK_FADE_SECONDS, MAX_LIGHTS, STATIC_CAPACITY, RENDER_DYNAMIC } from "./consts.ts";
import { lerpAngle } from "./math.ts";

const INSTANCE_BYTES = INSTANCE_WORDS * 4;
interface StaticChunk {start:number; count:number; data:ArrayBuffer; keep:number; timer:number}

function hashInstance(words:Uint32Array, index:number):number {
  const start=index*INSTANCE_WORDS;
  let hash=2166136261;
  for(let i=0;i<INSTANCE_WORDS;i++)hash=Math.imul(hash^words[start+i],16777619);
  return hash;
}

function sameInstance(a:Uint32Array,ai:number,b:Uint32Array,bi:number):boolean {
  for(let i=0;i<INSTANCE_WORDS;i++)
    if(a[ai*INSTANCE_WORDS+i]!==b[bi*INSTANCE_WORDS+i])return false;
  return true;
}

// ---- static instances -----------------------------------------------------------------------------------------------------
export class StaticStore {
  private freeStart: number[] = [0];
  private freeLen: number[] = [STATIC_CAPACITY];
  private chunks = new Map<number,StaticChunk>();
  /** One past the highest used slot; the cull dispatch covers [0, high). */
  high = 0;
  total = 0;
  fading = 0;
  private zero = new Uint8Array(1 << 20);

  private device: GPUDevice;
  private buffer: GPUBuffer;
  private report: (m: string) => void;
  private fadeBuffer?:GPUBuffer;
  private fadeOffset=0;
  constructor(device: GPUDevice, buffer: GPUBuffer, report: (m: string) => void) { this.device = device; this.buffer = buffer; this.report = report;}

  enableFade(buffer:GPUBuffer,offset:number):void {this.fadeBuffer=buffer;this.fadeOffset=offset;}

  static key(cx: number, cz: number): number { return ((cx & 0xffff) << 16) | (cz & 0xffff); }

  add(cx: number, cz: number, data: ArrayBuffer, fadeTime?:number): boolean {
    const key = StaticStore.key(cx, cz);
    let previous=this.chunks.get(key);
    if(previous?.timer) {
      this.finishFade(key,previous);
      previous=this.chunks.get(key);
    }
    if(previous && fadeTime!==undefined && this.fadeBuffer && this.fade(key,cx,cz,data,previous,fadeTime))return true;
    this.drop(cx,cz);
    this.store(key,cx,cz,data,data);
    return false;
  }

  private store(key:number,cx:number,cz:number,data:ArrayBuffer,desired:ArrayBuffer):StaticChunk|undefined {
    let count = Math.floor(data.byteLength / INSTANCE_BYTES);
    if (count === 0) return;
    let slot = -1;
    for (let i = 0; i < this.freeLen.length; i++) if (this.freeLen[i] >= count) { slot = i; break; }
    if (slot < 0) {
      // Take the largest hole and truncate rather than lose the whole chunk.
      let best = 0;
      for (let i = 1; i < this.freeLen.length; i++) if (this.freeLen[i] > this.freeLen[best]) best = i;
      if (this.freeLen.length === 0 || this.freeLen[best] === 0) { this.report(`static instance buffer full (${STATIC_CAPACITY}); chunk ${cx},${cz} dropped`); return; }
      this.report(`static instance buffer nearly full: chunk ${cx},${cz} truncated from ${count} to ${this.freeLen[best]}`);
      count = this.freeLen[best];
      slot = best;
    }
    const start = this.freeStart[slot];
    this.freeStart[slot] += count;
    this.freeLen[slot] -= count;
    if (this.freeLen[slot] === 0) { this.freeStart.splice(slot, 1); this.freeLen.splice(slot, 1); }
    this.device.queue.writeBuffer(this.buffer, start * INSTANCE_BYTES, data, 0, count * INSTANCE_BYTES);
    const entry={start,count,data:desired,keep:Math.min(count,Math.floor(desired.byteLength/INSTANCE_BYTES)),timer:0};
    this.chunks.set(key,entry);
    this.total += count;
    this.recomputeHigh();
    return entry;
  }

  private fade(key:number,cx:number,cz:number,data:ArrayBuffer,previous:StaticChunk,time:number):boolean {
    const targetCount=Math.floor(data.byteLength/INSTANCE_BYTES);
    const before=new Uint32Array(previous.data,0,previous.count*INSTANCE_WORDS);
    const after=new Uint32Array(data,0,targetCount*INSTANCE_WORDS);
    const candidates=new Map<number,number[]>();
    for(let i=0;i<previous.count;i++) {
      const hash=hashInstance(before,i);
      const possible=candidates.get(hash);
      if(possible)possible.push(i);
      else candidates.set(hash,[i]);
    }
    const kept=new Uint8Array(previous.count);
    const entering=new Uint8Array(targetCount);
    let matches=0;
    for(let i=0;i<targetCount;i++) {
      const possible=candidates.get(hashInstance(after,i));
      let found=false;
      if(possible)for(const j of possible) {
        if(kept[j] || !sameInstance(before,j,after,i))continue;
        kept[j]=1; matches++; found=true; break;
      }
      if(!found)entering[i]=1;
    }
    if(matches===targetCount && matches===previous.count)return true;
    const count=targetCount+previous.count-matches;
    // Keep the existing scene under memory pressure and use the ordinary
    // atomic replacement when we cannot reserve space for both sides.
    if(count>previous.count && !this.freeLen.some(length=>length>=count))return false;
    const combined=new Uint32Array(count*INSTANCE_WORDS);
    combined.set(after);
    const weights=new Float32Array(count);
    const startTime=time+1;
    for(let i=0;i<targetCount;i++)if(entering[i])weights[i]=startTime;
    let at=targetCount;
    for(let j=0;j<previous.count;j++) {
      if(kept[j])continue;
      combined.set(before.subarray(j*INSTANCE_WORDS,(j+1)*INSTANCE_WORDS),at*INSTANCE_WORDS);
      weights[at++]=-startTime;
    }
    this.drop(cx,cz);
    const entry=this.store(key,cx,cz,combined.buffer,data);
    if(!entry)return false;
    this.device.queue.writeBuffer(this.fadeBuffer!,this.fadeOffset+entry.start*4,weights);
    this.fading++;
    entry.timer=setTimeout(()=>this.finishFade(key,entry),(CHUNK_FADE_SECONDS+.04)*1000);
    return true;
  }

  private finishFade(key:number,entry:StaticChunk):void {
    clearTimeout(entry.timer);
    entry.timer=0;
    this.fading--;
    this.device.queue.writeBuffer(this.fadeBuffer!,this.fadeOffset+entry.start*4,this.zero,0,entry.count*4);
    const retired=entry.count-entry.keep;
    if(retired>0) {
      const first=entry.start+entry.keep;
      this.clearInstances(first,retired);
      this.release(first,retired);
      this.total-=retired;
      entry.count=entry.keep;
      if(entry.count===0)this.chunks.delete(key);
      this.recomputeHigh();
    }
  }

  drop(cx: number, cz: number): void {
    const key = StaticStore.key(cx, cz);
    const c = this.chunks.get(key);
    if (!c) return;
    this.chunks.delete(key);
    this.total -= c.count;
    if(c.timer) {
      clearTimeout(c.timer);
      this.fading--;
      this.device.queue.writeBuffer(this.fadeBuffer!,this.fadeOffset+c.start*4,this.zero,0,c.count*4);
    }
    // zero it so a stale instance can never be culled in: the era mask 0 rejects it
    this.clearInstances(c.start,c.count);
    this.release(c.start, c.count);
    this.recomputeHigh();
  }

  private clearInstances(start:number,count:number):void {
    let left = count * INSTANCE_BYTES;
    let at = start * INSTANCE_BYTES;
    while (left > 0) {
      const n = Math.min(left, this.zero.byteLength);
      this.device.queue.writeBuffer(this.buffer, at, this.zero, 0, n);
      at += n; left -= n;
    }
  }

  private release(start: number, count: number): void {
    let i = 0;
    while (i < this.freeStart.length && this.freeStart[i] < start) i++;
    this.freeStart.splice(i, 0, start);
    this.freeLen.splice(i, 0, count);
    // coalesce with neighbours
    if (i + 1 < this.freeStart.length && this.freeStart[i] + this.freeLen[i] === this.freeStart[i + 1]) {
      this.freeLen[i] += this.freeLen[i + 1];
      this.freeStart.splice(i + 1, 1); this.freeLen.splice(i + 1, 1);
    }
    if (i > 0 && this.freeStart[i - 1] + this.freeLen[i - 1] === this.freeStart[i]) {
      this.freeLen[i - 1] += this.freeLen[i];
      this.freeStart.splice(i, 1); this.freeLen.splice(i, 1);
    }
  }

  private recomputeHigh(): void {
    let h = 0;
    for (const c of this.chunks.values()) h = Math.max(h, c.start + c.count);
    this.high = h;
  }
}

// ---- lights ------------------------------------------------------------------------------------------------------------------
export class LightStore {
  private chunks = new Map<number, Float32Array>();
  private scratch = new Float32Array(MAX_LIGHTS * LIGHT_WORDS);
  dirty = true;
  count = 0;
  private lastFocusX = 1e9;
  private lastFocusZ = 1e9;

  private device: GPUDevice;
  private buffer: GPUBuffer;
  constructor(device: GPUDevice, buffer: GPUBuffer) { this.device = device; this.buffer = buffer;}

  add(cx: number, cz: number, data: ArrayBuffer): void {
    this.chunks.set(StaticStore.key(cx, cz), new Float32Array(data.slice(0)));
    this.dirty = true;
  }
  drop(cx: number, cz: number): void {
    if (this.chunks.delete(StaticStore.key(cx, cz))) this.dirty = true;
  }

  /** Rebuilds the GPU list when chunks changed or the focus moved far; keeps the nearest `max` lights. */
  update(fx: number, fz: number, max: number): void {
    const moved = Math.hypot(fx - this.lastFocusX, fz - this.lastFocusZ) > 24;
    if (!this.dirty && !moved) return;
    this.lastFocusX = fx; this.lastFocusZ = fz;
    this.dirty = false;
    let total = 0;
    for (const a of this.chunks.values()) total += a.length / LIGHT_WORDS;
    const limit = Math.min(max, MAX_LIGHTS);
    let n = 0;
    if (total <= limit) {
      for (const a of this.chunks.values()) { this.scratch.set(a, n * LIGHT_WORDS); n += a.length / LIGHT_WORDS; }
    } else {
      // too many: select by distance (this only runs when chunks change, never per frame)
      const items: { d: number; a: Float32Array; o: number }[] = [];
      for (const a of this.chunks.values()) {
        for (let o = 0; o < a.length; o += LIGHT_WORDS) {
          const dx = a[o + L.POS] - fx, dz = a[o + L.POS + 2] - fz;
          items.push({ d: dx * dx + dz * dz, a, o });
        }
      }
      items.sort((p, q) => p.d - q.d);
      for (let i = 0; i < limit; i++) { this.scratch.set(items[i].a.subarray(items[i].o, items[i].o + LIGHT_WORDS), i * LIGHT_WORDS); n++; }
    }
    this.count = n;
    this.device.queue.writeBuffer(this.buffer, 0, this.scratch, 0, Math.max(n, 1) * LIGHT_WORDS);
  }

  /** Direct injection used by the test harness. */
  setAll(data: Float32Array): void {
    this.chunks.clear();
    this.chunks.set(0, data.slice());
    this.dirty = true;
  }
}

// ---- snapshot reading and interpolation ----------------------------------------------------------------------------------
const TABLE = 16384; // entity hash table, power of two, > 2 * MAX_DYNAMIC
const TRANSFORM_WORDS = 10;

export interface CamState {
  x: number; y: number; z: number; yaw: number; pitch: number; fov: number;
  px: number; py: number; pz: number;
}

export class Snapshots {
  private ctrl: Int32Array;
  private u32: Uint32Array;
  // two private copies (header + instance records), swapped when a new snapshot arrives
  private bufA = new ArrayBuffer((SNAP_HEADER_WORDS + MAX_DYNAMIC * INSTANCE_WORDS) * 4);
  private bufB = new ArrayBuffer((SNAP_HEADER_WORDS + MAX_DYNAMIC * INSTANCE_WORDS) * 4);
  private curF = new Float32Array(this.bufA);
  private curU = new Uint32Array(this.bufA);
  private prevF = new Float32Array(this.bufB);
  private prevU = new Uint32Array(this.bufB);
  private scratchU = new Uint32Array(this.bufA.byteLength / 4);
  private scratchF = new Float32Array(this.scratchU.buffer);
  private prevIndex = new Int32Array(MAX_DYNAMIC);
  private rendered = new Float32Array(MAX_DYNAMIC * TRANSFORM_WORDS);
  private rendering = new Float32Array(MAX_DYNAMIC * TRANSFORM_WORDS);
  private tabKey = new Uint32Array(TABLE);
  private tabVal = new Int32Array(TABLE);
  private lastSeq = -1;
  private clockOffset = 0;
  private haveTwo = false;
  /** Interpolated dynamic instances for this frame and the same instances at the previous frame's time. */
  readonly out: ArrayBuffer = new ArrayBuffer(RENDER_DYNAMIC * INSTANCE_WORDS * 4);
  readonly outF = new Float32Array(this.out);
  readonly outU = new Uint32Array(this.out);
  readonly prevOut: ArrayBuffer = new ArrayBuffer(RENDER_DYNAMIC * INSTANCE_WORDS * 4);
  readonly prevOutF = new Float32Array(this.prevOut);
  readonly prevOutU = new Uint32Array(this.prevOut);
  count = 0;
  readonly cam: CamState = { x: 0, y: 3, z: 0, yaw: 0, pitch: 0, fov: 1, px: 0, py: 3, pz: 0 };
  era: number = ERA.PRESENT;
  eraBlend = 0;
  player = new Float32Array(3);
  simTime = 0;
  stepMs = 0;
  people = 0;
  private lastCutSeq = -1;
  private lastSplashSeq = -1;
  private splashAt = 0;
  /** True for one frame after a camera cut or a big jump, so temporal passes can reset. */
  cut = false;

  constructor(sab: SharedArrayBuffer) {
    this.ctrl = new Int32Array(sab, 0, SNAP_CONTROL_WORDS);
    this.u32 = new Uint32Array(sab);
  }

  private copyLatest(): boolean {
    const seq0 = Atomics.load(this.ctrl, SNAP_CONTROL.SEQ);
    const slot = Atomics.load(this.ctrl, SNAP_CONTROL.LATEST);
    if (slot < 0 || slot >= SNAP_SLOTS) return false;
    const base = SNAP_CONTROL_WORDS + slot * SNAP_WORDS;
    const count = Math.min(this.u32[base + H.COUNT], MAX_DYNAMIC);
    const words = SNAP_HEADER_WORDS + count * INSTANCE_WORDS;
    const src = this.u32, dst = this.scratchU;
    for (let i = 0; i < words; i++) dst[i] = src[base + i];
    if (Atomics.load(this.ctrl, SNAP_CONTROL.SEQ) - seq0 >= SNAP_SLOTS - 2) return false;
    const tf = this.prevF, tu = this.prevU;
    this.prevF = this.curF; this.prevU = this.curU;
    this.curF = this.scratchF; this.curU = this.scratchU;
    this.scratchF = tf; this.scratchU = tu;
    this.lastSeq = seq0;
    return true;
  }

  /** Call once per frame with performance.now() in seconds. Returns false until the sim has published anything. */
  update(now: number): boolean {
    const seq = Atomics.load(this.ctrl, SNAP_CONTROL.SEQ);
    if (seq === 0 && this.lastSeq < 0) return false;
    const sameSnapshot=seq===this.lastSeq;
    if (!sameSnapshot) {
      const skipped = this.lastSeq >= 0 ? seq - this.lastSeq : 0;
      if (!this.copyLatest()) return false;
      this.indexEntities();
      const simT = this.curF[H.TIME];
      const target = simT - now;
      if (!this.haveTwo || Math.abs(target - this.clockOffset) > 0.1 || skipped > 4) this.clockOffset = target;
      else this.clockOffset += (target - this.clockOffset) * 0.08;
      this.haveTwo = seq > 1;
    }
    const t1 = this.curF[H.TIME];
    let t0 = this.prevF[H.TIME];
    if (!(t0 < t1)) t0 = t1 - 1 / TICK_HZ;
    // render one tick behind the newest data so there is always something to interpolate towards
    const display = now + this.clockOffset - 1 / TICK_HZ;
    let alpha = (display - t0) / (t1 - t0);
    alpha = Math.min(Math.max(alpha, 0), 1.0);
    if (!this.haveTwo) alpha=1;
    this.interpolate(alpha,sameSnapshot);
    return true;
  }

  copySplashes(frame: Float32Array, offset: number, now: number): void {
    if(this.lastSeq===this.lastSplashSeq) return;
    this.lastSplashSeq=this.lastSeq;
    const count=Math.min(this.curU[H.EVENT_COUNT],MAX_EVENTS);
    for(let i=0;i<count;i++) {
      const event=H.EVENTS+i*EVENT_WORDS;
      const kind=this.curU[event];
      if(kind!==EVENT.FOOTSTEP && kind!==EVENT.IMPACT) continue;
      const o=offset+this.splashAt*4;
      frame[o]=this.curF[event+1]; frame[o+1]=this.curF[event+2];
      frame[o+2]=this.curF[event+3]; frame[o+3]=now;
      this.splashAt=(this.splashAt+1)%4;
    }
  }

  private indexEntities(): void {
    this.tabKey.fill(0);
    const pc = Math.min(this.prevU[H.COUNT], MAX_DYNAMIC);
    for (let i = 0; i < pc; i++) {
      const e = this.prevU[SNAP_HEADER_WORDS + i * INSTANCE_WORDS + I.ENTITY];
      if (e === 0) continue;
      let h = Math.imul(e, 0x9e3779b1) >>> 18; // 14 bits
      while (this.tabKey[h] !== 0) h = (h + 1) & (TABLE - 1);
      this.tabKey[h] = e; this.tabVal[h] = i;
    }
    const cc = Math.min(this.curU[H.COUNT], MAX_DYNAMIC);
    for (let i = 0; i < cc; i++) {
      const e = this.curU[SNAP_HEADER_WORDS + i * INSTANCE_WORDS + I.ENTITY];
      let found = -1;
      if (e !== 0) {
        let h = Math.imul(e, 0x9e3779b1) >>> 18;
        while (this.tabKey[h] !== 0) {
          if (this.tabKey[h] === e) { found = this.tabVal[h]; break; }
          h = (h + 1) & (TABLE - 1);
        }
      }
      this.prevIndex[i] = found;
    }
  }

  private interpolate(alpha: number, sameSnapshot: boolean): void {
    const cF = this.curF, cU = this.curU, pF = this.prevF;
    const n = Math.min(cU[H.COUNT], MAX_DYNAMIC);
    this.count = n;
    const o = this.outF, ou = this.outU, po = this.prevOutF, pou = this.prevOutU;
    for (let i = 0; i < n; i++) {
      const c = SNAP_HEADER_WORDS + i * INSTANCE_WORDS;
      const j = this.prevIndex[i];
      const w = i * INSTANCE_WORDS;
      // copy everything, then overwrite the transform
      for (let k = 0; k < INSTANCE_WORDS; k++) { ou[w + k] = cU[c + k]; pou[w + k] = cU[c + k]; }
      const interpolate=j>=0 && (cU[c+I.FLAGS]&FLAG.NO_INTERPOLATE)===0;
      if(interpolate) {
        const p=SNAP_HEADER_WORDS+j*INSTANCE_WORDS;
        this.lerpTransform(pF,p,cF,c,alpha,o,w);
      }
      // Motion points to the transforms actually displayed by the previous
      // frame, including the 33 ms interval in Cinematic.
      const priorIndex=sameSnapshot?i:j;
      const hasPrior=this.haveTwo && priorIndex>=0 && cU[c+I.ENTITY]!==0 &&
        (cU[c+I.FLAGS]&FLAG.NO_INTERPOLATE)===0;
      const before=priorIndex*TRANSFORM_WORDS, after=i*TRANSFORM_WORDS;
      for(let k=0;k<3;k++) {
        this.rendering[after+k]=o[w+I.POS+k];
        this.rendering[after+3+k]=o[w+I.SCALE+k];
        po[w+I.POS+k]=hasPrior?this.rendered[before+k]:o[w+I.POS+k];
        po[w+I.SCALE+k]=hasPrior?this.rendered[before+3+k]:o[w+I.SCALE+k];
      }
      for(let k=0;k<4;k++) {
        this.rendering[after+6+k]=o[w+I.ROT+k];
        po[w+I.ROT+k]=hasPrior?this.rendered[before+6+k]:o[w+I.ROT+k];
      }
    }
    const lastRendered=this.rendered;
    this.rendered=this.rendering;
    this.rendering=lastRendered;
    // camera
    const h0 = this.prevF, h1 = this.curF;
    const jump = Math.hypot(h1[H.CAM_POS] - h0[H.CAM_POS], h1[H.CAM_POS + 1] - h0[H.CAM_POS + 1], h1[H.CAM_POS + 2] - h0[H.CAM_POS + 2]) > 3.5 ||
      Math.abs(lerpAngle(h0[H.CAM_YAW], h1[H.CAM_YAW], 1) - h0[H.CAM_YAW]) > .65 ||
      Math.abs(h1[H.CAM_PITCH] - h0[H.CAM_PITCH]) > .65 || Math.abs(h1[H.CAM_FOV] - h0[H.CAM_FOV]) > .12;
    const a = jump ? 1 : alpha;
    this.cut = jump && this.lastCutSeq !== this.lastSeq;
    if (this.cut) this.lastCutSeq = this.lastSeq;
    this.camAt(this.cam, a);
    this.era = this.curU[H.ERA];
    this.eraBlend = h1[H.ERA_BLEND];
    this.player[0] = h0[H.PLAYER_POS] + (h1[H.PLAYER_POS] - h0[H.PLAYER_POS]) * a;
    this.player[1] = h0[H.PLAYER_POS + 1] + (h1[H.PLAYER_POS + 1] - h0[H.PLAYER_POS + 1]) * a;
    this.player[2] = h0[H.PLAYER_POS + 2] + (h1[H.PLAYER_POS + 2] - h0[H.PLAYER_POS + 2]) * a;
    this.simTime = h1[H.TIME];
    this.stepMs = h1[H.STEP_MS];
    this.people = this.curU[H.PEOPLE];
  }

  private camAt(c: CamState, a: number): void {
    const h0 = this.prevF, h1 = this.curF;
    for (let k = 0; k < 3; k++) {
      const v = h0[H.CAM_POS + k] + (h1[H.CAM_POS + k] - h0[H.CAM_POS + k]) * a;
      if (k === 0) c.x = v; else if (k === 1) c.y = v; else c.z = v;
    }
    c.yaw = lerpAngle(h0[H.CAM_YAW], h1[H.CAM_YAW], a);
    c.pitch = h0[H.CAM_PITCH] + (h1[H.CAM_PITCH] - h0[H.CAM_PITCH]) * a;
    c.fov = h0[H.CAM_FOV] + (h1[H.CAM_FOV] - h0[H.CAM_FOV]) * a;
  }

  private lerpTransform(a: Float32Array, ao: number, b: Float32Array, bo: number, t: number, out: Float32Array, oo: number): void {
    for (let k = 0; k < 3; k++) {
      out[oo + I.POS + k] = a[ao + I.POS + k] + (b[bo + I.POS + k] - a[ao + I.POS + k]) * t;
      out[oo + I.SCALE + k] = a[ao + I.SCALE + k] + (b[bo + I.SCALE + k] - a[ao + I.SCALE + k]) * t;
    }
    // shortest-path normalised lerp
    const ax = a[ao + I.ROT], ay = a[ao + I.ROT + 1], az = a[ao + I.ROT + 2], aw = a[ao + I.ROT + 3];
    let bx = b[bo + I.ROT], by = b[bo + I.ROT + 1], bz = b[bo + I.ROT + 2], bw = b[bo + I.ROT + 3];
    if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t, w = aw + (bw - aw) * t;
    const l = 1 / (Math.hypot(x, y, z, w) || 1);
    x *= l; y *= l; z *= l; w *= l;
    out[oo + I.ROT] = x; out[oo + I.ROT + 1] = y; out[oo + I.ROT + 2] = z; out[oo + I.ROT + 3] = w;
  }
}
