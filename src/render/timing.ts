// GPU timestamps through a small ring of readback buffers (never waits on the GPU), plus the dynamic resolution controller.
import { DRAW_BUCKETS, NUM_VIEWS } from "./consts.ts";

export const PASS = {
  cull: 0, lights: 1, shadow: 2, prepass: 3, hiz: 4, ao: 5, ssr: 6, fog: 7, main: 8, atmos: 9, taa: 10, bloom: 11, exposure: 12, composite: 13, cloth: 14, irradiance: 15, springs: 16, COUNT: 17,
} as const;
export const PASS_NAMES = Object.keys(PASS).filter((k) => k !== "COUNT");

const RING = 4;
const VIEW_BYTES=DRAW_BUCKETS*20;
const VIS_BYTES=VIEW_BYTES*NUM_VIEWS;
const QUERY_BYTES = PASS.COUNT * 2 * 8;
const SLOT_BYTES = Math.ceil((QUERY_BYTES + VIS_BYTES) / 256) * 256;

type TW = GPURenderPassTimestampWrites;

export class Timing {
  enabled: boolean;
  readonly begin: (TW | undefined)[] = [];
  readonly end: (TW | undefined)[] = [];
  readonly both: (TW | undefined)[] = [];
  private querySet?: GPUQuerySet;
  private resolveBuf?: GPUBuffer;
  private ring: GPUBuffer[] = [];
  private busy: boolean[] = [];
  private mapped: (()=>void)[] = [];
  private rejected: (()=>void)[] = [];
  private pendingSlot = -1;
  /** Smoothed total GPU milliseconds and per-pass milliseconds. */
  gpuMs = 0;
  readonly passMs = new Float32Array(PASS.COUNT);
  visible = 0;
  readonly triangles=new Float64Array(NUM_VIEWS);
  readonly maskedTriangles=new Float64Array(NUM_VIEWS);
  private readonly profile: boolean;
  private readonly decals: Uint8Array;
  private readonly cards: Uint8Array;
  /** Set true when a new measurement arrived since the last controller step. */
  fresh = false;

  constructor(device:GPUDevice,enabled:boolean,profile:boolean,decals:Uint8Array,cards:Uint8Array) {
    this.profile=profile;this.decals=decals;this.cards=cards;
    this.enabled = enabled;
    for (let i = 0; i < PASS.COUNT; i++) { this.begin.push(undefined); this.end.push(undefined); this.both.push(undefined); }
    if (enabled) {
      this.querySet = device.createQuerySet({ type: "timestamp", count: PASS.COUNT * 2, label: "timestamps" });
      this.resolveBuf = device.createBuffer({ size: QUERY_BYTES + VIS_BYTES + 256, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, label: "ts-resolve" });
      for (let i = 0; i < PASS.COUNT; i++) {
        this.begin[i] = { querySet: this.querySet, beginningOfPassWriteIndex: i * 2 };
        this.end[i] = { querySet: this.querySet, endOfPassWriteIndex: i * 2 + 1 };
        this.both[i] = { querySet: this.querySet, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
      }
    }
    for (let i = 0; i < RING; i++) {
      this.ring.push(device.createBuffer({ size: SLOT_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: "ts-read" + i }));
      this.busy.push(false);
      const slot=i;
      this.mapped.push(()=>this.read(slot));
      this.rejected.push(()=>{ this.busy[slot]=false; });
    }
  }

  /** Called after all passes were encoded and before finish(). Copies timestamps and camera draw counts into a free ring slot. */
  resolve(enc: GPUCommandEncoder, args: GPUBuffer): void {
    let slot = -1;
    for (let i = 0; i < RING; i++) if (!this.busy[i]) { slot = i; break; }
    if (slot < 0) return;
    if (this.enabled && this.querySet && this.resolveBuf) {
      enc.resolveQuerySet(this.querySet, 0, PASS.COUNT * 2, this.resolveBuf, 0);
      enc.copyBufferToBuffer(this.resolveBuf, 0, this.ring[slot], 0, QUERY_BYTES);
    }
    enc.copyBufferToBuffer(args,0,this.ring[slot],QUERY_BYTES,this.profile?VIS_BYTES:VIEW_BYTES);
    this.busy[slot] = true;
    this.pendingSlot = slot;
  }

  /** Called right after queue.submit(). */
  mapPending(): void {
    const slot = this.pendingSlot;
    if (slot < 0) return;
    this.pendingSlot = -1;
    void this.ring[slot].mapAsync(GPUMapMode.READ).then(this.mapped[slot],this.rejected[slot]);
  }

  private read(slot: number): void {
    const buf=this.ring[slot];
    const ab = buf.getMappedRange();
    if (this.enabled) {
      const u = new Uint32Array(ab, 0, PASS.COUNT * 4);
      let total0 = 0, total1 = 0;
      for (let i = 0; i < PASS.COUNT; i++) {
        const b = u[i * 4 + 1] * 4294967296 + u[i * 4];
        const e = u[i * 4 + 3] * 4294967296 + u[i * 4 + 2];
        const ms = b > 0 && e > b ? (e - b) / 1e6 : 0;
        this.passMs[i] += (ms - this.passMs[i]) * 0.1;
        if (i === PASS.cull) total0 = b;
        if (i === PASS.composite) total1 = e;
      }
      const tot = total1 > total0 && total0 > 0 ? (total1 - total0) / 1e6 : 0;
      if (tot > 0 && tot < 500) { this.gpuMs = this.gpuMs === 0 ? tot : this.gpuMs + (tot - this.gpuMs) * 0.15; this.fresh = true; }
    }
    const a=new Uint32Array(ab,QUERY_BYTES,DRAW_BUCKETS*5*(this.profile?NUM_VIEWS:1));
    let vis = 0;
    for (let m = 0; m < DRAW_BUCKETS; m++) vis += a[m * 5 + 1];
    this.visible = vis;
    if(this.profile) for(let view=0;view<NUM_VIEWS;view++) {
      let tri=0,masked=0;
      for(let m=0;m<DRAW_BUCKETS;m++) {
        if(this.decals[m]) continue;
        const i=(view*DRAW_BUCKETS+m)*5;
        const count=a[i]*a[i+1]/3;
        tri+=count;
        if(this.cards[m]) masked+=count;
      }
      this.triangles[view]+=(tri-this.triangles[view])*.12;
      this.maskedTriangles[view]+=(masked-this.maskedTriangles[view])*.12;
    }
    buf.unmap();
    this.busy[slot] = false;
  }
}

/** Steers the render scale towards a GPU time target. */
export class ScaleController {
  scale: number;
  fixed = 0;
  private cooldown = 0;
  private min: number;
  private max: number;
  private target: number;
  constructor(min: number, max: number, start: number, target: number = 13.0) { this.min = min; this.max = max; this.target = target; this.scale = start; }
  setRange(min: number, max: number, start: number) { this.min = min; this.max = max; this.scale = Math.min(max, Math.max(min, start)); }
  step(gpuMs: number, fresh: boolean): boolean {
    if (this.fixed > 0) { const changed = this.scale !== this.fixed; this.scale = this.fixed; return changed; }
    if (!fresh || gpuMs <= 0) return false;
    if (this.cooldown-- > 0) return false;
    let next = this.scale;
    if (gpuMs > this.target * 1.04) next = this.scale * Math.max(0.9, Math.sqrt(this.target / gpuMs));
    else if (gpuMs < this.target * 0.85) next = this.scale * Math.min(1.04, Math.sqrt(this.target / gpuMs));
    next = Math.min(this.max, Math.max(this.min, next));
    // quantise to 1/64 so tiny changes do not churn uniforms and history
    next = Math.round(next * 64) / 64;
    if (next === this.scale) return false;
    this.scale = next;
    this.cooldown = 3;
    return true;
  }
}
export { NUM_VIEWS };
