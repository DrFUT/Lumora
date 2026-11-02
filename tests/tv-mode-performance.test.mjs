import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

import { runBaseline } from '../tools/tv-mode-performance-baseline.mjs';

test('performance baseline reports all approved fixture sizes and latency fields', () => {
  const result = runBaseline({ sizes: [100, 1000, 5000], iterations: 20 });
  assert.deepEqual(result.sizes, [100, 1000, 5000]);
  assert.equal(result.measurements.length, 3);
  for (const measurement of result.measurements) {
    assert.ok(measurement.focusMoveMs.median >= 0);
    assert.ok(measurement.focusMoveMs.p95 >= measurement.focusMoveMs.median);
    assert.ok(measurement.inputPollMs.median >= 0);
    assert.ok(measurement.inputPollMs.p95 >= measurement.inputPollMs.median);
  }
});

test('performance baseline CLI emits a JSON report on Windows paths', () => {
  const run = spawnSync(process.execPath, ['tools/tv-mode-performance-baseline.mjs'], { encoding: 'utf8' });
  assert.equal(run.status, 0);
  assert.match(run.stdout, /"measurements"/);
});
