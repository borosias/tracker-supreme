import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROCESS_HISTORY_KEY,
  PROCESS_WORKSPACE_QUERY,
  createProcessActionRequest,
  createProcessHistoryState,
  getBackNavigationMode,
  isProcessHistoryState,
} from './processWorkspaceState.js';

test('repeated process actions receive distinct request ids', () => {
  const first = createProcessActionRequest('add_blocker', 0);
  const second = createProcessActionRequest('add_blocker', first.requestId);

  assert.deepEqual(first, {actionId: 'add_blocker', requestId: 1});
  assert.deepEqual(second, {actionId: 'add_blocker', requestId: 2});
});

test('creates and recognizes tracker-owned process history state', () => {
  const state = createProcessHistoryState('proc_1');
  assert.equal(state[PROCESS_HISTORY_KEY], 'proc_1');
  assert.equal(isProcessHistoryState(state, 'proc_1'), true);
  assert.equal(isProcessHistoryState(state, 'proc_2'), false);
});

test('visible Back uses browser history only for tracker-owned entries', () => {
  assert.equal(getBackNavigationMode(createProcessHistoryState('proc_1'), 'proc_1'), 'history');
  assert.equal(getBackNavigationMode(null, 'proc_1'), 'close');
});

test('workspace breakpoint matches the approved adaptive threshold', () => {
  assert.equal(PROCESS_WORKSPACE_QUERY, '(min-width: 1100px)');
});

test('empty process ids never create or match tracker history entries', () => {
  assert.deepEqual(createProcessHistoryState(''), {});
  assert.equal(isProcessHistoryState({[PROCESS_HISTORY_KEY]: ''}), false);
});
