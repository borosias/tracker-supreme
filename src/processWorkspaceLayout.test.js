import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActionMenuPlacement,
  getProcessDetailViewportMetrics,
} from './processWorkspaceLayout.js';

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

test('places an action menu below when the lower viewport has enough room', () => {
  assert.deepEqual(
    getActionMenuPlacement(100, 144, 900),
    {placement: 'bottom', maxHeight: 384},
  );
});

test('places an action menu above when the lower viewport is cramped', () => {
  assert.deepEqual(
    getActionMenuPlacement(300, 344, 360),
    {placement: 'top', maxHeight: 282},
  );
});

test('action menu placement remains finite for malformed viewport metrics', () => {
  const result = getActionMenuPlacement(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN);

  assert.equal(result.placement, 'bottom');
  assert.ok(Number.isFinite(result.maxHeight));
  assert.ok(result.maxHeight >= 0);
});

test('keeps a fixed mobile action menu above while constraining it to the upper viewport', () => {
  assert.deepEqual(
    getActionMenuPlacement(200, 244, 700, {forcePlacement: 'top'}),
    {placement: 'top', maxHeight: 182},
  );
});
