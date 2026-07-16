export const PROCESS_HISTORY_KEY = 'recruitingPipelineProcessId';
export const PROCESS_WORKSPACE_QUERY = '(min-width: 1100px)';

export const createProcessHistoryState = (processId) =>
  processId ? { [PROCESS_HISTORY_KEY]: processId } : {};

export const isProcessHistoryState = (state, processId) =>
  Boolean(
    state &&
      state[PROCESS_HISTORY_KEY] &&
      (!processId || state[PROCESS_HISTORY_KEY] === processId),
  );

export const getBackNavigationMode = (state, processId) =>
  isProcessHistoryState(state, processId) ? 'history' : 'close';
