import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../profile-compare.mjs';

const trace = () => ({ scenario:'wall', device:'test', preset:'high', build:'base',
  width:1280, height:720, pixelRatio:1, framesMs:Array(100).fill(16) });

test('tail regression is visible even if the median holds and no trace is modified', () => {
  const next = trace();
  next.framesMs.splice(0, 2, 60, 50);
  const report = compare(trace(), next);
  assert.equal(report.delta.p50, 0);
  assert.equal(report.delta.p99, 34);
  assert.equal(report.candidate.over50ms, 1);
  assert.equal(next.framesMs[0], 60);
  assert.ok(report.warnings.includes('p99 increased'));
});

test('guard against cheaper rendering conditions and incomplete measurements', () => {
  for (const [key, value] of Object.entries({pixelRatio:.8, width:640, device:'other', scenario:'empty', cacheState:'cold', preset:'medium'})) {
    assert.throws(() => compare(trace(), {...trace(), [key]:value}), new RegExp(key));
  }
  assert.throws(() => compare(trace(), {...trace(), framesMs:[1]}), /100 frame/);
  assert.throws(() => compare(trace(), {...trace(), framesMs:Array(100).fill(null)}), /Invalid frame/);
});

test('identical fixed-scale 90-second runs have no warnings', () => {
  const sample = {...trace(), autoSharpness:false, framesMs:Array(4500).fill(20)};
  assert.deepEqual(compare(sample, {...sample, build:'next'}).warnings, []);
});
