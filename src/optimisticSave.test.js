import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyPendingWritesToSnapshot,
  createSaveProcessMutation,
  getFirstFlushableWrite,
  getProcessSyncStatus,
  hasNewerPendingProcessWrite,
  markPendingWriteFailed,
  removePendingWrite,
  retryPendingWrite,
} from './optimisticSave.js';

test('applies optimistic process and event over the loaded snapshot', () => {
  const mutation = createSaveProcessMutation({
    id: 'mut_1',
    createdAt: '2026-07-09T10:00:00.000Z',
    process: { id: 'proc_1', title: 'Updated' },
    event: { id: 'evt_1', processId: 'proc_1', note: 'Saved locally' },
  });

  const snapshot = applyPendingWritesToSnapshot({
    processes: [{ id: 'proc_1', title: 'Old' }],
    events: [],
    pendingWrites: [mutation],
  });

  assert.deepEqual(snapshot.processes, [{ id: 'proc_1', title: 'Updated' }]);
  assert.deepEqual(snapshot.events, [{ id: 'evt_1', processId: 'proc_1', note: 'Saved locally' }]);
});

test('failed mutation remains in the queue until retry clears the error', () => {
  const mutation = createSaveProcessMutation({
    id: 'mut_1',
    process: { id: 'proc_1' },
  });
  const failed = markPendingWriteFailed([mutation], 'mut_1', 'Apps Script timeout');

  assert.equal(failed[0].attempts, 1);
  assert.equal(failed[0].lastError, 'Apps Script timeout');
  assert.equal(getFirstFlushableWrite(failed), null);
  assert.equal(getProcessSyncStatus(failed, 'proc_1'), 'failed');

  const retried = retryPendingWrite(failed, 'mut_1');
  assert.equal(retried[0].lastError, '');
  assert.equal(getFirstFlushableWrite(retried).id, 'mut_1');
});

test('FIFO flushing waits on the first failed mutation', () => {
  const first = createSaveProcessMutation({ id: 'mut_1', process: { id: 'proc_1' } });
  const second = createSaveProcessMutation({ id: 'mut_2', process: { id: 'proc_2' } });
  const queue = markPendingWriteFailed([first, second], 'mut_1', 'Network error');

  assert.equal(getFirstFlushableWrite(queue), null);
  assert.equal(removePendingWrite(queue, 'mut_1')[0].id, 'mut_2');
});

test('detects newer pending writes so an older server response cannot overwrite local state', () => {
  const older = createSaveProcessMutation({
    id: 'mut_1',
    createdAt: '2026-07-09T10:00:00.000Z',
    process: { id: 'proc_1', title: 'Older' },
  });
  const newer = createSaveProcessMutation({
    id: 'mut_2',
    createdAt: '2026-07-09T10:00:01.000Z',
    process: { id: 'proc_1', title: 'Newer' },
  });

  assert.equal(hasNewerPendingProcessWrite([older, newer], older), true);
  assert.equal(hasNewerPendingProcessWrite([older, newer], newer), false);
});

