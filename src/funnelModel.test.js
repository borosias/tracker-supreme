import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FUNNEL_GROUPS,
  FUNNEL_PAGE_SIZE,
  buildFunnelStageIndex,
  getFunnelGroup,
  getNextVisibleCount,
} from './funnelModel.js';

const processOf = (overrides = {}) => ({
  id: overrides.id || Math.random().toString(36),
  hiringStage: 'application',
  workState: 'active',
  nextActionDate: '2026-07-20',
  updatedAt: '2026-07-01T10:00:00.000Z',
  ...overrides,
});

test('assigns every process to one operational funnel group', () => {
  assert.equal(getFunnelGroup(processOf()), 'working');
  assert.equal(getFunnelGroup(processOf({workState: 'waiting'})), 'working');
  assert.equal(getFunnelGroup(processOf({workState: 'offer_received'})), 'working');
  assert.equal(getFunnelGroup(processOf({blockerReason: 'contact_missing'})), 'blocked');
  assert.equal(getFunnelGroup(processOf({workState: 'paused', blockerReason: 'contact_missing'})), 'paused');
  assert.equal(getFunnelGroup(processOf({workState: 'lost', blockerReason: 'contact_missing'})), 'closed');
  assert.equal(getFunnelGroup(processOf({workState: 'offer_accepted'})), 'closed');
  assert.equal(getFunnelGroup(processOf({workState: 'offer_declined'})), 'closed');
  assert.equal(getFunnelGroup(processOf({workState: 'future_state'})), 'closed');
  assert.deepEqual(FUNNEL_GROUPS.map((group) => group.key), ['working', 'blocked', 'paused', 'closed']);
});

test('builds stage and global counts without mixing inactive work into the default group', () => {
  const index = buildFunnelStageIndex([
    processOf({id: 'working'}),
    processOf({id: 'blocked', blockerReason: 'contact_missing'}),
    processOf({id: 'paused', workState: 'paused'}),
    processOf({id: 'closed', workState: 'lost'}),
    processOf({id: 'other-stage', hiringStage: 'tech_interview'}),
    processOf({id: 'unknown-stage', hiringStage: 'future_stage'}),
  ], ['application', 'tech_interview']);

  assert.deepEqual(index.totals, {working: 2, blocked: 1, paused: 1, closed: 1});
  assert.deepEqual(index.stages.application.counts, {working: 1, blocked: 1, paused: 1, closed: 1});
  assert.deepEqual(index.stages.application.working.map((item) => item.id), ['working']);
  assert.deepEqual(index.stages.application.all.map((item) => item.id).sort(), ['blocked', 'closed', 'paused', 'working']);
  assert.deepEqual(index.stages.tech_interview.working.map((item) => item.id), ['other-stage']);
  assert.equal(index.stages.future_stage, undefined);
});

test('sorts working, blocked, paused, and closed groups by operational priority', () => {
  const index = buildFunnelStageIndex([
    processOf({id: 'active-later', nextActionDate: '2026-07-22'}),
    processOf({id: 'active-sooner', nextActionDate: '2026-07-12'}),
    processOf({id: 'action-required', workState: 'action_required', nextActionDate: '2026-07-30'}),
    processOf({id: 'blocked-no-date', blockerReason: 'other', blockedAt: '2026-07-01T00:00:00.000Z'}),
    processOf({id: 'blocked-later', blockerReason: 'other', blockerReviewDate: '2026-07-20'}),
    processOf({id: 'blocked-sooner', blockerReason: 'other', blockerReviewDate: '2026-07-11'}),
    processOf({id: 'paused-old', workState: 'paused', updatedAt: '2026-07-01T00:00:00.000Z'}),
    processOf({id: 'paused-new', workState: 'paused', updatedAt: '2026-07-10T00:00:00.000Z'}),
    processOf({id: 'closed-old', workState: 'lost', updatedAt: '2026-06-01T00:00:00.000Z'}),
    processOf({id: 'closed-new', workState: 'offer_declined', updatedAt: '2026-07-09T00:00:00.000Z'}),
  ], ['application']);

  assert.deepEqual(index.stages.application.working.map((item) => item.id), ['action-required', 'active-sooner', 'active-later']);
  assert.deepEqual(index.stages.application.blocked.map((item) => item.id), ['blocked-sooner', 'blocked-later', 'blocked-no-date']);
  assert.deepEqual(index.stages.application.paused.map((item) => item.id), ['paused-new', 'paused-old']);
  assert.deepEqual(index.stages.application.closed.map((item) => item.id), ['closed-new', 'closed-old']);
});

test('increments expanded visibility by the page size without exceeding the total', () => {
  assert.equal(FUNNEL_PAGE_SIZE, 20);
  assert.equal(getNextVisibleCount(20, 53), 40);
  assert.equal(getNextVisibleCount(40, 53), 53);
  assert.equal(getNextVisibleCount(20, 53, 10), 30);
  assert.equal(getNextVisibleCount(20, 12), 12);
});
