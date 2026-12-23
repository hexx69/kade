// Compare exported frame intervals offline. Never sort samples in the render loop.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const labels = ['scenario', 'device', 'preset', 'build'];
const dimensions = ['width', 'height', 'pixelRatio'];
const same = ['scenario', 'device', 'preset', ...dimensions, 'browser', 'seed', 'cacheState', 'autoSharpness',
  'backend', 'weather', 'hour'];

function summarize(trace) {
  for (const key of labels) {
    if (typeof trace?.[key] !== 'string' || !trace[key].trim()) throw Error('Missing ' + key);
  }
  for (const key of dimensions) {
    if (!Number.isFinite(trace[key]) || trace[key] <= 0) throw Error('Invalid ' + key);
  }
  const samples = trace.framesMs;
  if (!Array.isArray(samples) || samples.length < 100) throw Error('Need at least 100 frame intervals for p99');
  if (samples.some(ms => !Number.isFinite(ms) || ms <= 0)) throw Error('Invalid frame interval');
  const ordered = [...samples].sort((a, b) => a - b);
  const percentile = p => ordered[Math.ceil(p * ordered.length / 100) - 1];
  const seconds = samples.reduce((sum, ms) => sum + ms, 0) / 1000;
  const hitches = samples.filter(ms => ms > 50).length;
  return {
    build: trace.build, frames: samples.length, seconds, p50: percentile(50),
    p95: percentile(95), p99: percentile(99), worst: ordered.at(-1),
    over16_67ms: samples.filter(ms => ms > 16.67).length,
    over20ms: samples.filter(ms => ms > 20).length,
    over50ms: hitches, hitchesPerMinute: 60 * hitches / seconds,
    calls: trace.calls, triangles: trace.triangles, memory: trace.memory, samples: trace.samples
  };
}

export function compare(before, after) {
  const baseline = summarize(before), candidate = summarize(after);
  const mismatch = same.filter(key => before[key] !== after[key]);
  if (mismatch.length) throw Error('Incompatible runs: ' + mismatch.join(', '));
  const warnings = [];
  if (Math.min(baseline.seconds, candidate.seconds) < 90) warnings.push('Short sample. Capture 90 seconds per route.');
  if (Math.abs(candidate.seconds / baseline.seconds - 1) > .1) warnings.push('Durations differ by more than 10%. Check route coverage.');
  if (before.autoSharpness !== false) warnings.push('Fixed resolution unconfirmed. Lock render scale before attributing gains.');
  const delta = {};
  for (const key of ['p50','p95','p99','worst','over16_67ms','over20ms','hitchesPerMinute']) {
    delta[key] = candidate[key] - baseline[key];
    if (delta[key] > 0) warnings.push(key + ' increased');
  }
  return { conditions: Object.fromEntries(same.map(k => [k, before[k]])), baseline, candidate, delta, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const paths = process.argv.slice(2);
    if (paths.length !== 2) throw Error('Usage: node tools/profile-compare.mjs before.json after.json');
    const report = compare(...paths.map(p => JSON.parse(readFileSync(p, 'utf8'))));
    console.log(JSON.stringify(report, (_, v) => typeof v === 'number' ? Number(v.toFixed(4)) : v, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
