export const PENDING_WRITES_KEY = 'recruiting-pipeline-pending-writes-v1';

export const createMutationId = () => `mut_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

export const createSaveProcessMutation = ({
  process,
  event = null,
  calendarAfterSave = false,
  id = createMutationId(),
  createdAt = new Date().toISOString(),
}) => ({
  id,
  type: 'saveProcess',
  process,
  event,
  calendarAfterSave: Boolean(calendarAfterSave),
  createdAt,
  attempts: 0,
  lastError: '',
});

export const upsertProcessInList = (processes, process) => {
  const exists = processes.some((item) => item.id === process.id);
  return exists ? processes.map((item) => (item.id === process.id ? process : item)) : [process, ...processes];
};

export const upsertEventInList = (events, event) => {
  if (!event) return events;
  const exists = events.some((item) => item.id === event.id);
  return exists ? events.map((item) => (item.id === event.id ? event : item)) : [event, ...events];
};

export const applyPendingWritesToSnapshot = ({ processes, events, pendingWrites }) => {
  const writes = Array.isArray(pendingWrites) ? pendingWrites : [];
  return writes.reduce(
    (snapshot, mutation) => {
      if (mutation.type !== 'saveProcess' || !mutation.process?.id) return snapshot;
      return {
        processes: upsertProcessInList(snapshot.processes, mutation.process),
        events: mutation.event ? upsertEventInList(snapshot.events, mutation.event) : snapshot.events,
      };
    },
    { processes: processes || [], events: events || [] },
  );
};

export const removePendingWrite = (pendingWrites, mutationId) =>
  pendingWrites.filter((mutation) => mutation.id !== mutationId);

export const markPendingWriteFailed = (pendingWrites, mutationId, errorMessage) =>
  pendingWrites.map((mutation) =>
    mutation.id === mutationId
      ? {
          ...mutation,
          attempts: (Number(mutation.attempts) || 0) + 1,
          lastError: String(errorMessage || 'Sync failed'),
        }
      : mutation,
  );

export const retryPendingWrite = (pendingWrites, mutationId) =>
  pendingWrites.map((mutation) =>
    mutation.id === mutationId
      ? {
          ...mutation,
          lastError: '',
        }
      : mutation,
  );

export const getFirstFlushableWrite = (pendingWrites) => {
  if (!pendingWrites.length) return null;
  const [first] = pendingWrites;
  return first && !first.lastError ? first : null;
};

export const hasNewerPendingProcessWrite = (pendingWrites, currentMutation) =>
  pendingWrites.some(
    (mutation) =>
      mutation.id !== currentMutation.id &&
      mutation.type === 'saveProcess' &&
      mutation.process?.id === currentMutation.process?.id &&
      String(mutation.createdAt || '') > String(currentMutation.createdAt || ''),
  );

export const getProcessSyncStatus = (pendingWrites, processId) => {
  const writes = pendingWrites.filter((mutation) => mutation.process?.id === processId);
  if (writes.some((mutation) => mutation.lastError)) return 'failed';
  if (writes.length > 0) return 'pending';
  return 'synced';
};

