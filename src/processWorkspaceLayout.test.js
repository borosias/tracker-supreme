import test from 'node:test';
import assert from 'node:assert/strict';
import {getProcessDetailViewportMetrics} from './processWorkspaceLayout.js';

test('uses the inspector viewport position as the available-height boundary', () => {
  assert.deepEqual(
    getProcessDetailViewportMetrics(283, 900),
    {top: 283, height: 617},
  );
});

test('keeps a sticky inspector one gutter away from the viewport edge', () => {
  assert.deepEqual(
    getProcessDetailViewportMetrics(0, 900),
    {top: 16, height: 884},
  );
});

test('returns finite non-negative metrics for malformed or short viewports', () => {
  for (const [viewportTop, viewportHeight] of [
    [Number.NaN, 900],
    [40, Number.NaN],
    [Number.POSITIVE_INFINITY, 80],
    [200, 100],
    [-20, -10],
  ]) {
    const metrics = getProcessDetailViewportMetrics(viewportTop, viewportHeight);
    assert.ok(Number.isFinite(metrics.top), `top should be finite for ${viewportTop}, ${viewportHeight}`);
    assert.ok(Number.isFinite(metrics.height), `height should be finite for ${viewportTop}, ${viewportHeight}`);
    assert.ok(metrics.top >= 0, `top should be non-negative for ${viewportTop}, ${viewportHeight}`);
    assert.ok(metrics.height >= 0, `height should be non-negative for ${viewportTop}, ${viewportHeight}`);
  }
});
