// Keep recording allocation-free. Exporting and sorting are explicit actions.
export class FrameProfile {
  private readonly frames = new Float32Array(32768);
  private cursor = 0;
  private count = 0;
  private previous = NaN;

  reset() {
    this.cursor = this.count = 0;
    this.pause();
  }

  pause() { this.previous = NaN; }

  frame(now: number) {
    const interval = now - this.previous;
    this.previous = now;
    if (!(interval > 0)) return;
    this.frames[this.cursor] = interval;
    this.cursor = (this.cursor + 1) % this.frames.length;
    this.count = Math.min(this.count + 1, this.frames.length);
  }

  snapshot() {
    const start = (this.cursor - this.count + this.frames.length) % this.frames.length;
    const framesMs = Array.from({ length: this.count }, (_, i) => this.frames[(start + i) % this.frames.length]);
    const sorted = framesMs.slice().sort((a, b) => a - b);
    const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1] ?? null;
    return { framesMs, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
      worst: sorted.at(-1) ?? null,
      over16_67ms: sorted.length - sorted.findLastIndex(ms => ms <= 16.67) - 1,
      over20ms: sorted.length - sorted.findLastIndex(ms => ms <= 20) - 1,
      over50: sorted.length - sorted.findLastIndex(ms => ms <= 50) - 1 };
  }
}
