// GPU timestamps through a small ring of readback buffers (never waits on the GPU), plus the dynamic resolution controller.
import { NUM_VIEWS } from "./consts.ts";

export const PASS = {
  cull: 0, lights: 1, shadow: 2, prepass: 3, hiz: 4, ao: 5, ssr: 6, fog: 7, main: 8, atmos: 9, taa: 10, bloom: 11, exposure: 12, composite: 13, cloth: 14, irradiance: 15, springs: 16, COUNT: 17,
} as const;
export const PASS_NAMES = Object.keys(PASS).filter((k) => k !== "COUNT");

const RING = 4;
const QUERY_BYTES = PASS.COUNT * 2 * 8;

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
  private generation = 0;
  private readonly slotGeneration = new Uint32Array(RING);
  /** Smoothed total GPU milliseconds and per-pass milliseconds. */
  gpuMs = 0;
  readonly passMs = new Float32Array(PASS.COUNT);
  visible = 0;
  readonly triangles=new Float64Array(NUM_VIEWS);
  readonly maskedTriangles=new Float64Array(NUM_VIEWS);
  private readonly profile: boolean;
  private readonly drawBytes: number;
  private readonly drawCapacity: number;
  private readonly decals: Uint8Array;
  private readonly cards: Uint8Array;

  constructor(device:GPUDevice,enabled:boolean,profile:boolean,decals:Uint8Array,cards:Uint8Array) {
    this.drawCapacity=decals.length;
    this.drawBytes=this.drawCapacity*20*(profile?NUM_VIEWS:1);
    const slotBytes=Math.ceil((QUERY_BYTES+this.drawBytes)/256)*256;
    this.profile=profile;this.decals=decals;this.cards=cards;
    this.enabled = enabled;
    for (let i = 0; i < PASS.COUNT; i++) { this.begin.push(undefined); this.end.push(undefined); this.both.push(undefined); }
    if (enabled) {
      this.querySet = device.createQuerySet({ type: "timestamp", count: PASS.COUNT * 2, label: "timestamps" });
      this.resolveBuf = device.createBuffer({ size: QUERY_BYTES, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, label: "ts-resolve" });
      for (let i = 0; i < PASS.COUNT; i++) {
        this.begin[i] = { querySet: this.querySet, beginningOfPassWriteIndex: i * 2 };
        this.end[i] = { querySet: this.querySet, endOfPassWriteIndex: i * 2 + 1 };
        this.both[i] = { querySet: this.querySet, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
      }
    }
    for (let i = 0; i < RING; i++) {
      this.ring.push(device.createBuffer({ size: slotBytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: "ts-read" + i }));
      this.busy.push(false);
      const slot=i;
      this.mapped.push(()=>this.read(slot));
      this.rejected.push(()=>{ this.busy[slot]=false; });
    }
  }

  resetMeasurements(): void {
    this.generation++;
    this.gpuMs = 0;
    this.visible = 0;
    this.passMs.fill(0);
    this.triangles.fill(0);
    this.maskedTriangles.fill(0);
  }

  /** Copies timestamps and camera draw counts into a free ring slot before finish(). */
  resolve(enc: GPUCommandEncoder, args: GPUBuffer): boolean {
    let slot = -1;
    for (let i = 0; i < RING; i++) if (!this.busy[i]) { slot = i; break; }
    if (slot < 0) return false;
    if (this.enabled && this.querySet && this.resolveBuf) {
      enc.resolveQuerySet(this.querySet, 0, PASS.COUNT * 2, this.resolveBuf, 0);
      enc.copyBufferToBuffer(this.resolveBuf, 0, this.ring[slot], 0, QUERY_BYTES);
    }
    enc.copyBufferToBuffer(args,0,this.ring[slot],QUERY_BYTES,this.drawBytes);
    this.busy[slot] = true;
    this.slotGeneration[slot] = this.generation;
    this.pendingSlot = slot;
    return true;
  }

  /** Maps outside rAF after the submission containing the copy completes. */
  readonly mapPending = (): void => {
    const slot = this.pendingSlot;
    if (slot < 0) return;
    this.pendingSlot = -1;
    void this.ring[slot].mapAsync(GPUMapMode.READ).then(this.mapped[slot],this.rejected[slot]);
  };

  private read(slot: number): void {
    const buf=this.ring[slot];
    if(this.slotGeneration[slot]!==this.generation) {
      buf.unmap();
      this.busy[slot]=false;
      return;
    }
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
      if (tot > 0 && tot < 500) this.gpuMs = this.gpuMs === 0 ? tot : this.gpuMs + (tot - this.gpuMs) * 0.15;
    }
    const a=new Uint32Array(ab,QUERY_BYTES,this.drawCapacity*5*(this.profile?NUM_VIEWS:1));
    let vis = 0;
    for (let m = 0; m < this.drawCapacity; m++) vis += a[m * 5 + 1];
    this.visible = vis;
    if(this.profile) for(let view=0;view<NUM_VIEWS;view++) {
      let tri=0,masked=0;
      for(let m=0;m<this.drawCapacity;m++) {
        if(this.decals[m]) continue;
        const i=(view*this.drawCapacity+m)*5;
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

/** Tracks render-slot cadence without requiring GPU telemetry. */
export class ScaleController {
  scale: number;
  fixed = 0;
  private minimum: number;
  private maximum: number;
  private period = 1000 / 60;
  private elapsed = 0;
  private frames = 0;
  private misses = 0;
  private pressured = 0;
  private stable = 0;
  private trialOrigin = 0;
  private trialWindows = 0;
  private retryScale = Infinity;
  private retryRemaining = 0;
  private retryDelay = 30000;

  constructor(minimum: number, maximum: number, start: number) {
    this.minimum = minimum;
    this.maximum = maximum;
    this.scale = start;
  }

  setRange(minimum: number, maximum: number, start: number, hz: number): void {
    this.minimum = minimum;
    this.maximum = maximum;
    this.period = 1000 / hz;
    this.scale = Math.min(maximum, Math.max(minimum, start));
    this.reset();
  }

  reset(): void {
    this.elapsed = this.frames = this.misses = 0;
    this.pressured = this.stable = 0;
    this.trialOrigin = this.trialWindows = this.retryRemaining = 0;
    this.retryScale = Infinity;
    this.retryDelay = 30000;
  }

  step(dt: number): boolean {
    if (this.fixed > 0) {
      const changed = this.scale !== this.fixed;
      this.scale = this.fixed;
      return changed;
    }
    if (dt > 250) {
      this.reset();
      return false;
    }
    this.elapsed += dt;
    this.frames++;
    this.misses += Math.max(0, Math.round(dt / this.period) - 1);
    if (this.elapsed < 1500) return false;
    const dropRate = this.misses / (this.frames + this.misses);
    this.retryRemaining = Math.max(0, this.retryRemaining - this.elapsed);
    if(this.trialOrigin && ++this.trialWindows>4) this.trialOrigin=0;
    this.pressured = dropRate > .032 ? this.pressured + 1 : 0;
    this.stable = dropRate < .008 ? this.stable + 1 : 0;
    this.elapsed = this.frames = this.misses = 0;

    let next = this.scale;
    if (this.pressured >= 2) {
      next = Math.max(this.minimum, this.scale - 1 / 16);
      if(this.trialOrigin) {
        // A recent promotion lost slots. Restore the last stable scale and
        // give this ceiling a cooldown before trying it again.
        next=this.trialOrigin;
        this.trialOrigin=0;
        this.retryScale=this.scale;
        this.retryRemaining=this.retryDelay;
        this.retryDelay=Math.min(120000,this.retryDelay*2);
      }
    } else if (this.stable >= 3) {
      next = Math.min(this.maximum, this.scale + 1 / 32);
      if(next>=this.retryScale && this.retryRemaining>0) return false;
      if(next>this.scale) {
        this.trialOrigin=this.scale;
        this.trialWindows=0;
      }
    }
    if (next === this.scale) return false;
    this.scale = next;
    this.pressured = this.stable = 0;
    return true;
  }
}

/** Anchors a deadline to rAF without submitting a short frame after a missed slot. */
export class PresentationCadence {
  private period = 1000 / 60;
  private previous = -Infinity;
  private due = -Infinity;
  private alternate = false;
  private lastRefresh = -Infinity;
  private tickHz = 120;
  private phase = 0;

  setRate(hz: number): void {
    this.period = 1000 / hz;
    this.previous = this.due = -Infinity;
    this.alternate = hz === 30;
    this.lastRefresh = -Infinity;
    this.tickHz = 120;
    this.phase = 0;
  }

  ready(now: number): boolean {
    if (this.alternate) {
      const elapsed = now - this.lastRefresh;
      this.lastRefresh = now;
      let quantum = 1000 / this.tickHz;
      let ticks = Math.round(elapsed / quantum);
      if (Number.isFinite(elapsed) && Math.abs(elapsed - ticks * quantum) >= 1.2) {
        const other = this.tickHz === 120 ? 90 : 120;
        const step = 1000 / other;
        const count = Math.round(elapsed / step);
        if (count >= 1 && Math.abs(elapsed - count * step) < 1.2) {
          this.tickHz = other;
          this.phase = 0;
          quantum = step;
          ticks = count;
        }
      }
      if (ticks >= 1 && elapsed < 250 && Math.abs(elapsed - ticks * quantum) < 1.2) {
        // Advance the display phase even when a refresh or submission was
        // skipped. A Cinematic slot is two refreshes on a 60 Hz display.
        this.phase = (this.phase + ticks) % (this.tickHz / 30);
        return this.phase === 0 && now - this.previous >= this.period * .80;
      }
      // Re-anchor after suspension or use elapsed time on other refresh grids.
      this.phase = 0;
    }
    return now - this.previous >= this.period * .80 && now + 1.2 >= this.due;
  }

  record(now: number): void {
    this.previous = now;
    this.due = Math.max(now + this.period * .82, this.due + this.period);
    if (!Number.isFinite(this.due) || now - this.due > this.period) this.due = now + this.period;
  }
}

export { NUM_VIEWS };
