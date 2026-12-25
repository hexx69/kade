// The F3 display and the 60 second recording. All buffers exist from the start.
export type Info = { width: number; height: number; draws: number; triangles: number };
const SECONDS = 60, MOST = SECONDS * 250;

export function summary(times: Float32Array, count: number, scratch: Float32Array) {
  if (!count) return { average: 0, slowest: 0, worst: 0 };
  let sum = 0;
  for (let i = 0; i < count; i++) { scratch[i] = times[i]; sum += times[i]; }
  const sorted = scratch.subarray(0, count).sort();
  // Mean of the slowest hundredth, which a single lucky percentile cannot hide.
  const n = Math.max(1, Math.round(count / 100));
  let tail = 0;
  for (let i = count - n; i < count; i++) tail += sorted[i];
  return { average: sum / count, slowest: tail / n, worst: sorted[count - 1] };
}
export function createStats(panel: HTMLElement, numbers: HTMLElement, output: HTMLTextAreaElement) {
  const recent = new Float32Array(600), taken = new Float32Array(MOST), scratch = new Float32Array(MOST);
  let next = 0, filled = 0, shown = 0, count = 0, elapsed = -1, draws = 0, triangles = 0, low = 9, high = 0;
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    toggle() { panel.hidden = !panel.hidden; },
    record() {
      if (elapsed >= 0) return;
      elapsed = count = draws = triangles = high = 0; low = 9; output.hidden = true; panel.hidden = false;
    },
    get recording() { return elapsed >= 0; },
    frame(seconds: number, info: Info, ratio: number, about: Record<string, unknown>) {
      const ms = seconds * 1000;
      recent[next] = ms; next = (next + 1) % recent.length; filled = Math.min(filled + 1, recent.length);
      if (elapsed >= 0) {
        if (count < MOST) taken[count++] = ms;
        elapsed += seconds; draws = Math.max(draws, info.draws); triangles = Math.max(triangles, info.triangles); low = Math.min(low, ratio); high = Math.max(high, ratio);
        if (elapsed >= SECONDS) {
          const s = summary(taken, count, scratch);
          const line = JSON.stringify({ kade: "frames", seconds: r(elapsed), frames: count, averageMs: r(s.average), slowest1Ms: r(s.slowest), worstMs: r(s.worst), size: `${info.width}x${info.height}`, ratio: [low, high], maxDraws: draws, maxTriangles: triangles, ...about });
          elapsed = -1;
          console.log(line);
          output.value = line; output.hidden = false; output.select();
          navigator.clipboard?.writeText(line).catch(() => {});
        }
      }
      if (panel.hidden || (shown += seconds) < .5) return;
      shown = 0;
      const s = summary(recent, filled, scratch);
      numbers.textContent = `${s.average.toFixed(1)} ms average (${Math.round(1000 / s.average)} fps)\n${s.slowest.toFixed(1)} ms slowest 1 %\n${info.width} × ${info.height}  (×${ratio.toFixed(1)})\n${info.draws} draws  ${(info.triangles / 1000).toFixed(1)}k triangles\n` +
        (elapsed >= 0 ? `recording ${Math.ceil(SECONDS - elapsed)} s` : "F4: record 60 s");
    },
  };
}
