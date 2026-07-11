const ACTIVE_WORK_STATES = new Set(['active', 'waiting', 'action_required', 'offer_received']);
const TERMINAL_WORK_STATES = new Set(['lost', 'offer_accepted', 'offer_declined']);

export const FUNNEL_PAGE_SIZE = 20;

export const FUNNEL_GROUPS = [
  {key: 'working', label: 'В работе', empty: 'На этом этапе нет процессов в работе.'},
  {key: 'blocked', label: 'Блокеры', empty: 'На этом этапе нет активных блокеров.'},
  {key: 'paused', label: 'Пауза', empty: 'На этом этапе нет процессов на паузе.'},
  {key: 'closed', label: 'Завершено', empty: 'На этом этапе нет завершённых процессов.'},
];

const FUNNEL_GROUP_KEYS = FUNNEL_GROUPS.map((group) => group.key);

const hasBlocker = (process) => Boolean(String(process?.blockerReason || '').trim());

const comparableTime = (value, fallback) => {
  if (!value) return fallback;
  const timestamp = Date.parse(String(value));
  return Number.isFinite(timestamp) ? timestamp : fallback;
};

const compareAscendingDate = (left, right, getValue) =>
  comparableTime(getValue(left), Number.POSITIVE_INFINITY) - comparableTime(getValue(right), Number.POSITIVE_INFINITY);

const compareDescendingDate = (left, right, getValue) =>
  comparableTime(getValue(right), Number.NEGATIVE_INFINITY) - comparableTime(getValue(left), Number.NEGATIVE_INFINITY);

const compareWorking = (left, right) => {
  const priority = Number(right.workState === 'action_required') - Number(left.workState === 'action_required');
  return priority || compareAscendingDate(left, right, (process) => process.nextActionDate);
};

const compareBlocked = (left, right) => {
  const reviewDate = compareAscendingDate(left, right, (process) => process.blockerReviewDate);
  return reviewDate || compareAscendingDate(left, right, (process) => process.blockedAt);
};

const GROUP_COMPARATORS = {
  working: compareWorking,
  blocked: compareBlocked,
  paused: (left, right) => compareDescendingDate(left, right, (process) => process.updatedAt),
  closed: (left, right) => compareDescendingDate(left, right, (process) => process.updatedAt),
};

export const getFunnelGroup = (process) => {
  if (process?.workState === 'paused') return 'paused';
  if (TERMINAL_WORK_STATES.has(process?.workState)) return 'closed';
  if (ACTIVE_WORK_STATES.has(process?.workState) && hasBlocker(process)) return 'blocked';
  if (ACTIVE_WORK_STATES.has(process?.workState)) return 'working';
  return 'closed';
};

const createCounts = () => Object.fromEntries(FUNNEL_GROUP_KEYS.map((key) => [key, 0]));

const createStageBucket = () => ({
  all: [],
  ...Object.fromEntries(FUNNEL_GROUP_KEYS.map((key) => [key, []])),
  counts: createCounts(),
});

export const buildFunnelStageIndex = (processes, stageOrder) => {
  const stages = Object.fromEntries((stageOrder || []).map((stage) => [stage, createStageBucket()]));
  const totals = createCounts();

  (processes || []).forEach((process) => {
    const bucket = stages[process?.hiringStage];
    if (!bucket) return;
    const group = getFunnelGroup(process);
    bucket.all.push(process);
    bucket[group].push(process);
    bucket.counts[group] += 1;
    totals[group] += 1;
  });

  Object.values(stages).forEach((bucket) => {
    FUNNEL_GROUP_KEYS.forEach((group) => bucket[group].sort(GROUP_COMPARATORS[group]));
  });

  return {stages, totals};
};

export const getNextVisibleCount = (current, total, pageSize = FUNNEL_PAGE_SIZE) =>
  Math.min(Math.max(0, Number(total) || 0), Math.max(0, Number(current) || 0) + Math.max(1, Number(pageSize) || FUNNEL_PAGE_SIZE));
