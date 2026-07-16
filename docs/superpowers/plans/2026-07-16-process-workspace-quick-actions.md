# Adaptive Process Workspace and Quick Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace process-card overlays with a dense list plus adaptive process detail workspace, expose source links and state-aware quick actions in one step, and preserve the existing optimistic save path.

**Architecture:** Pure modules resolve source links, action visibility, and action-to-mutation commands. One semantic `ProcessListItem` replaces the three nested-control-incompatible cards. The tracker remains the state owner and executes every command through the existing `appendEvent -> persistProcess -> outbox` path. Wide layouts render list and sticky inspector side by side; narrow layouts keep list state mounted and switch to a full-width detail pane with History API Back support.

**Tech Stack:** React 19, Vite 8, vanilla CSS, Node test runner, Lucide React, existing Apps Script optimistic outbox.

## Global Constraints

- Implement the approved theme-foundation plan first so new surfaces consume semantic tokens.
- Do not add a router, component library, state library, backend endpoint, or dependency.
- Do not introduce a second save path. Every quick action must call the existing optimistic `appendEvent` function.
- Preserve existing process, event, blocker, Calendar, retry, and outbox contracts.
- A row-open button, source anchor, quick-action buttons, and overflow trigger are siblings. Never nest an interactive element inside a button.
- At `>=1100px` available width, render list and inspector together. Below it, render one pane at a time.
- On narrow screens, browser Back and visible Back restore the still-mounted list, its funnel state, and its prior scroll position.
- Reason-dependent or terminal actions open an inline form; no destructive terminal state is triggered from a small row icon.
- Frequent touch targets are at least `44px` high/wide, focus rings are visible, and state is never color-only.
- Do not run a local product server. Rendered verification happens against the deployed cloud application.

---

## Task 1: Resolve source actions safely and consistently

**Files:**

- Create: `src/processSource.js`
- Create: `src/processSource.test.js`
- Modify: `package.json:8-14`

- [ ] Write failing tests for source precedence, labels, and invalid URLs:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { getProcessSourceAction } from './processSource.js';

test('LinkedIn prefers the recruiter profile URL', () => {
  assert.deepEqual(getProcessSourceAction({
    sourceType: 'linkedin',
    recruiterLinkedinUrl: 'https://www.linkedin.com/in/recruiter',
    sourceUrl: 'https://www.linkedin.com/jobs/view/123',
  }), {
    kind: 'linkedin',
    url: 'https://www.linkedin.com/in/recruiter',
    label: 'Открыть LinkedIn',
  });
});

test('LinkedIn falls back to a LinkedIn source URL only', () => {
  assert.equal(getProcessSourceAction({
    sourceType: 'linkedin',
    sourceUrl: 'https://example.com/not-linkedin',
  }), null);
});

test('Djinni uses a valid djinni.co source URL', () => {
  assert.equal(getProcessSourceAction({
    sourceType: 'djinni',
    sourceUrl: 'https://djinni.co/jobs/123-role/',
  }).label, 'Открыть Djinni');
});

test('other sources accept http or https and reject unsafe protocols', () => {
  assert.equal(getProcessSourceAction({ sourceType: 'other', sourceUrl: 'javascript:alert(1)' }), null);
  assert.equal(getProcessSourceAction({ sourceType: 'other', sourceUrl: 'notaurl' }), null);
  assert.equal(getProcessSourceAction({ sourceType: 'other', sourceUrl: 'https://example.com/job' }).kind, 'other');
});
```

- [ ] Run `node --test src/processSource.test.js`; expect failure because the module does not exist.

- [ ] Implement the exact public interface:

```js
function safeHttpUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

function isDomain(url, domain) {
  return url.hostname === domain || url.hostname.endsWith(`.${domain}`);
}

export function getProcessSourceAction(process) {
  const type = String(process?.sourceType || '').toLowerCase();
  if (type === 'linkedin') {
    const profile = safeHttpUrl(process?.recruiterLinkedinUrl);
    if (profile && isDomain(profile, 'linkedin.com')) {
      return { kind: 'linkedin', url: profile.href, label: 'Открыть LinkedIn' };
    }
    const source = safeHttpUrl(process?.sourceUrl);
    return source && isDomain(source, 'linkedin.com')
      ? { kind: 'linkedin', url: source.href, label: 'Открыть LinkedIn' }
      : null;
  }
  if (type === 'djinni') {
    const source = safeHttpUrl(process?.sourceUrl);
    return source && isDomain(source, 'djinni.co')
      ? { kind: 'djinni', url: source.href, label: 'Открыть Djinni' }
      : null;
  }
  const source = safeHttpUrl(process?.sourceUrl);
  return source ? { kind: 'other', url: source.href, label: 'Открыть источник' } : null;
}
```

- [ ] Add `src/processSource.test.js` to the explicit `npm run test` list.

- [ ] Run `node --test src/processSource.test.js` and `npm run test`; expect all tests to pass.

- [ ] Commit:

```text
git add src/processSource.js src/processSource.test.js package.json
git commit -m "feat: resolve process source actions"
```

## Task 2: Define one state-aware quick-action policy

**Files:**

- Create: `src/processActionPolicy.js`
- Create: `src/processActionPolicy.test.js`
- Modify: `package.json:8-14`

- [ ] Write the policy tests before implementation. Cover active, waiting, interview, offer, paused, terminal, ordinary blocker, and contact blocker states:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { getProcessActionPolicy } from './processActionPolicy.js';

const policyFor = (patch = {}, lastEvent = null) => getProcessActionPolicy({
  hiringStage: 'application',
  workState: 'active',
  blockerReason: '',
  blockerReviewDate: '',
  nextActionType: 'follow_up',
  ...patch,
}, '2026-07-16', lastEvent);

test('active contact recommends marking the message as sent', () => {
  const policy = policyFor();
  assert.equal(policy.recommended, 'message_sent');
  assert.deepEqual(policy.supporting.slice(0, 2), ['reply_received', 'interview_scheduled']);
});

test('waiting recommends reply received', () => {
  assert.equal(policyFor({ workState: 'waiting' }).recommended, 'reply_received');
});

test('interview context recommends the next interview event', () => {
  assert.equal(policyFor({ hiringStage: 'tech_interview' }).recommended, 'interview_scheduled');
  assert.equal(policyFor({ hiringStage: 'tech_interview' }, { type: 'interview_scheduled' }).recommended, 'interview_completed');
  assert.equal(policyFor({ hiringStage: 'tech_interview' }, { type: 'interview_completed' }).recommended, 'feedback_received');
});

test('offer recommends accept but keeps decline in overflow', () => {
  const policy = policyFor({ hiringStage: 'offer', workState: 'offer_received' });
  assert.equal(policy.recommended, 'offer_accept');
  assert.ok(policy.overflow.includes('offer_decline'));
  assert.ok(!policy.supporting.includes('offer_decline'));
});

test('paused and terminal processes expose only safe recovery actions', () => {
  assert.equal(policyFor({ workState: 'paused' }).recommended, 'resume');
  assert.equal(policyFor({ workState: 'lost' }).recommended, 'reopen');
});

test('contact blocker never recommends messaging', () => {
  const policy = policyFor({
    workState: 'waiting',
    blockerReason: 'connection_pending',
    blockerReviewDate: '2026-07-20',
  });
  assert.equal(policy.recommended, 'check_later');
  assert.ok(![policy.recommended, ...policy.supporting].includes('message_sent'));
  assert.deepEqual(policy.hidden.find(({ id }) => id === 'message_sent'), {
    id: 'message_sent',
    reason: 'Сначала сними ограничение контакта.',
  });
});

test('due contact blocker recommends resolving after explicit review', () => {
  const policy = policyFor({
    blockerReason: 'connection_pending',
    blockerReviewDate: '2026-07-16',
  });
  assert.equal(policy.recommended, 'resolve_blocker');
});

test('ordinary blocker suppresses progress events until resolved', () => {
  const policy = policyFor({ blockerReason: 'materials_missing' });
  assert.equal(policy.recommended, 'resolve_blocker');
  assert.deepEqual(policy.supporting, ['check_later']);
});
```

- [ ] Run `node --test src/processActionPolicy.test.js`; expect failure.

- [ ] Implement an exported label/config map and pure policy. The public shape is fixed:

```js
export const PROCESS_ACTIONS = {
  message_sent: { label: 'Сообщение отправлено', shortLabel: 'Отправлено', kind: 'event', calendarAfterSave: true },
  reply_received: { label: 'Ответ получен', shortLabel: 'Ответ', kind: 'event' },
  interview_scheduled: { label: 'Интервью назначено', shortLabel: 'Интервью', kind: 'event', calendarAfterSave: true },
  interview_completed: { label: 'Интервью пройдено', shortLabel: 'Пройдено', kind: 'event' },
  feedback_received: { label: 'Фидбек получен', shortLabel: 'Фидбек', kind: 'event' },
  offer_received: { label: 'Оффер получен', shortLabel: 'Оффер', kind: 'event', calendarAfterSave: true },
  offer_accept: { label: 'Принять оффер', shortLabel: 'Принять', kind: 'event' },
  offer_decline: { label: 'Отклонить оффер', shortLabel: 'Отклонить', kind: 'confirm' },
  check_later: { label: 'Проверить позже', shortLabel: 'Позже', kind: 'form' },
  add_blocker: { label: 'Добавить блокер', shortLabel: 'Блокер', kind: 'form' },
  resolve_blocker: { label: 'Снять блокер', shortLabel: 'Снять блокер', kind: 'confirm' },
  pause: { label: 'Поставить на паузу', shortLabel: 'Пауза', kind: 'form' },
  lost: { label: 'Завершить процесс', shortLabel: 'Завершить', kind: 'form' },
  resume: { label: 'Возобновить', shortLabel: 'Возобновить', kind: 'confirm' },
  reopen: { label: 'Открыть снова', shortLabel: 'Открыть', kind: 'confirm' },
  edit: { label: 'Редактировать', shortLabel: 'Изменить', kind: 'local' },
  sync_calendar: { label: 'Синхронизировать Calendar', shortLabel: 'Calendar', kind: 'calendar' },
};

const TERMINAL_STATES = new Set(['lost', 'offer_accepted', 'offer_declined']);
const CONTACT_BLOCKERS = new Set([
  'connection_pending',
  'messaging_unavailable',
  'contact_missing',
  'application_unavailable',
  'platform_restriction',
]);
const INTERVIEW_STAGES = new Set(['hr_screen', 'tech_interview', 'client_tech_or_final', 'pre_offer_final']);
const BASE_OVERFLOW = ['add_blocker', 'pause', 'lost', 'edit', 'sync_calendar'];
const unique = (items) => [...new Set(items.filter(Boolean))];

export function getProcessActionPolicy(process, today, lastEvent = null) {
  const workState = process?.workState || 'active';
  const blockerReason = process?.blockerReason || '';
  const hidden = [];

  if (TERMINAL_STATES.has(workState)) {
    return { recommended: 'reopen', supporting: [], overflow: ['edit', 'sync_calendar'], hidden };
  }
  if (workState === 'paused') {
    return { recommended: 'resume', supporting: [], overflow: ['edit', 'sync_calendar'], hidden };
  }
  if (blockerReason) {
    hidden.push(
      { id: 'message_sent', reason: 'Сначала сними ограничение контакта.' },
      { id: 'interview_scheduled', reason: 'Сначала сними активный блокер.' },
    );
    const contactBlocked = CONTACT_BLOCKERS.has(blockerReason);
    const reviewInFuture = Boolean(process.blockerReviewDate && process.blockerReviewDate > today);
    const recommended = contactBlocked && reviewInFuture ? 'check_later' : 'resolve_blocker';
    const supporting = [recommended === 'check_later' ? 'resolve_blocker' : 'check_later'];
    return { recommended, supporting, overflow: ['edit', 'sync_calendar'], hidden };
  }
  if (workState === 'offer_received' || process?.hiringStage === 'offer') {
    return {
      recommended: 'offer_accept',
      supporting: ['message_sent', 'reply_received'],
      overflow: unique(['offer_decline', 'edit', 'sync_calendar']),
      hidden,
    };
  }
  if (INTERVIEW_STAGES.has(process?.hiringStage)) {
    const recommended = lastEvent?.type === 'interview_completed'
      ? 'feedback_received'
      : lastEvent?.type === 'interview_scheduled' || process?.nextActionType === 'interview'
        ? 'interview_completed'
        : 'interview_scheduled';
    return {
      recommended,
      supporting: unique(['reply_received', 'feedback_received', 'offer_received']).slice(0, 3),
      overflow: BASE_OVERFLOW,
      hidden,
    };
  }
  if (workState === 'waiting') {
    return {
      recommended: 'reply_received',
      supporting: ['message_sent', 'add_blocker'],
      overflow: unique(['interview_scheduled', 'offer_received', 'pause', 'lost', 'edit', 'sync_calendar']),
      hidden,
    };
  }
  return {
    recommended: 'message_sent',
    supporting: ['reply_received', 'interview_scheduled', 'offer_received'],
    overflow: BASE_OVERFLOW,
    hidden,
  };
}
```

- [ ] Keep the `CONTACT_BLOCKERS` set exactly as shown. Any active blocker suppresses message/interview actions; contact blockers specifically choose `check_later` when review is in the future and `resolve_blocker` when review is due or absent.

- [ ] Ensure `supporting` contains at most three IDs, `overflow` has no duplicates, and reason/terminal actions remain in overflow unless they are the explicit recovery recommendation. `hidden` always contains an explicit user-readable reason, and `PROCESS_ACTIONS.calendarAfterSave` is the only policy source for Calendar-follow-up behavior. Pass the newest event as the third argument everywhere so an interview progresses from scheduled to completed to feedback instead of repeating the same recommendation.

- [ ] Add `src/processActionPolicy.test.js` to `npm run test`, then run it and the full suite.

- [ ] Commit:

```text
git add src/processActionPolicy.js src/processActionPolicy.test.js package.json
git commit -m "feat: define process quick action policy"
```

## Task 3: Convert actions into the existing optimistic mutation contract

**Files:**

- Modify: `src/processActionPolicy.js`
- Modify: `src/processActionPolicy.test.js`
- Modify: `src/processBlockers.js:88-118`
- Modify: `src/processBlockers.test.js`
- Modify: `src/RecruitingPipelineTracker.jsx:642-654`

- [ ] Add table-driven tests for `buildProcessActionCommand`. The exact return contract is:

```js
{
  ok: true,
  eventType: 'message_sent',
  note: 'Отправлено сообщение / follow-up',
  patch: {
    workState: 'waiting',
    nextActionDate: '2026-07-19',
    nextActionType: 'follow_up',
    nextActionNote: 'Проверить, ответил ли рекрутер',
  },
  options: { calendarAfterSave: true },
}
```

- [ ] Cover these mappings with exact expectations:

| Action | Event | Process result |
| --- | --- | --- |
| `message_sent` | `message_sent` | waiting; follow-up +3 days; Calendar background sync |
| `reply_received` | `reply_received` | active |
| `interview_scheduled` | `interview_scheduled` | active; interview action; existing date or today; Calendar background sync |
| `interview_completed` | `interview_completed` | waiting; follow-up +2 days; wait for feedback |
| `feedback_received` | `feedback_received` | action_required; follow-up today |
| `offer_received` | `offer_received` | offer stage/state; decision +2 days; Calendar background sync |
| `offer_accept` | `offer_decided` | offer_accepted; no next action |
| `offer_decline` | `offer_decided` | offer_declined; no next action; confirmation payload required |
| `check_later` | `note_added` | blocker unchanged; supplied review date required |
| `add_blocker` | `blocker_added` | current stage preserved; blocker fields set |
| `resolve_blocker` | `blocker_resolved` | `buildResolveBlockerPatch` applied |
| `pause` | `paused` | paused plus validated reason/note |
| `lost` | `lost` | lost plus validated reason/note; blocker cleared |
| `resume` / `reopen` | `resumed` | `buildResumePatch` applied |

- [ ] Implement `buildProcessActionCommand({ process, actionId, payload, today })`. For `add_blocker`, `pause`, and `lost`, call `validateStateAction`; return `{ ok: false, errors }` on validation failure. For `check_later`, validate `payload.reviewDate` as a date-only value and return a field error when absent/invalid. For `offer_decline`, require `payload.confirmed === true` but keep the note optional.

- [ ] Add a private UTC-safe `addDaysDateOnly(today, days)` helper inside `processActionPolicy.js`; do not import the tracker's local date function. Derive `options.calendarAfterSave` only from `PROCESS_ACTIONS[actionId].calendarAfterSave` so the policy definition and the mutation command cannot drift.

- [ ] Correct `suggestNextAction` in `src/processBlockers.js`: connection, messaging, contact, application, and platform blockers must resolve to `Проверить доступ и выбрать следующий шаг`, never `Написать рекрутеру` or `Отправить отклик`.

- [ ] In the tracker, add one handler next to `appendEvent`:

```jsx
const runProcessAction = async (process, actionId, payload = {}) => {
  const command = buildProcessActionCommand({ process, actionId, payload, today: todayISO() });
  if (!command.ok) return command;
  const savedProcess = await appendEvent(
    process,
    command.eventType,
    command.note,
    command.patch,
    command.options,
  );
  return { ok: true, process: savedProcess };
};
```

- [ ] Keep Edit and Calendar out of `buildProcessActionCommand`; they call local `setDraft(process)` and existing `syncCalendar(process)` respectively.

- [ ] Run `node --test src/processActionPolicy.test.js src/processBlockers.test.js`, then `npm run test`; expect all tests to pass.

- [ ] Commit:

```text
git add src/processActionPolicy.js src/processActionPolicy.test.js src/processBlockers.js src/processBlockers.test.js src/RecruitingPipelineTracker.jsx
git commit -m "refactor: centralize process action execution"
```

## Task 4: Build the semantic dense process list item

**Files:**

- Create: `src/processWorkspace.jsx`
- Create: `src/processWorkspace.css`
- Modify: `src/RecruitingPipelineTracker.jsx:1000-1070`
- Modify: `src/RecruitingPipelineTracker.jsx:1370-1700`
- Modify: `src/RecruitingPipelineTracker.jsx:2010-2190`
- Modify: `src/visualSafety.test.js`

- [ ] Add failing static tests that reject the old all-in-one buttons and require separate controls:

```js
test('process list items separate row selection, source, and quick actions', () => {
  const source = readFileSync(new URL('./processWorkspace.jsx', import.meta.url), 'utf8');
  assert.match(source, /className="process-list-item"/);
  assert.match(source, /className="process-list-item__open"/);
  assert.match(source, /target="_blank"/);
  assert.match(source, /rel="noreferrer"/);
  assert.doesNotMatch(source, /<button[^>]*className="process-list-item"/);
});
```

- [ ] Run `node --test src/visualSafety.test.js`; expect failure.

- [ ] Create `ProcessListItem` with this prop contract:

| Prop | Type / behavior |
| --- | --- |
| `process` | current process object; required |
| `lastEvent` | newest event or `null` |
| `selected` | boolean used for visual and `aria-current` state |
| `syncStatus` | `synced`, `pending`, or `failed` |
| `today` | local `YYYY-MM-DD` value used for overdue presentation |
| `stage`, `state` | already-resolved display definitions |
| `blockerLabel`, `nextActionLabel` | human-readable derived labels |
| `sourceAction` | result of `getProcessSourceAction(process)` or `null` |
| `actionPolicy` | result of `getProcessActionPolicy(process, today, lastEvent)` |
| `onOpen(processId)` | select/open details |
| `onAction(process, actionId)` | execute or open the relevant action form |
| `onEdit(process)` | open the existing edit form |
| `onRetrySync(processId)` | retry the process's failed outbox mutation |
| `variant` | `standard`, `due`, `blocked`, or `funnel`; defaults to `standard` |

- [ ] Use this semantic DOM hierarchy:

```jsx
<article className="process-list-item" data-variant={variant} data-selected={selected || undefined}>
  <button
    type="button"
    className="process-list-item__open"
    onClick={() => onOpen(process.id)}
    aria-label={`Открыть процесс ${process.title || process.companyName}`}
    aria-current={selected ? 'true' : undefined}
  >
    {/* identity, company/recruiter, stage/state, next action, salary/location */}
  </button>
  <ProcessActionRail {...actionProps} />
</article>
```

- [ ] `ProcessActionRail` renders sibling controls in this order: valid source anchor, recommended action, supporting actions, overflow. Render all supporting actions once and control density with CSS `data-action-priority="1|2|3"`; do not recompute different policies for different layouts.

- [ ] Implement overflow without a dependency using `<details className="process-action-overflow">` and an accessible `<summary aria-label="Другие действия">`. Its menu contains policy overflow actions, Edit, and Calendar. Close the `<details>` element after an action.

- [ ] The row information hierarchy is exactly: title; company/recruiter; source/stage/state; next-action text/date; optional salary/location; actions. Long titles truncate in rows, while missing optional values reserve no empty cells.

- [ ] Replace `ProcessRow`, `BlockerRow`, and `ProcessCard` calls in Today and Funnel with `ProcessListItem`. The parent supplies `variant="due"`, `variant="blocked"`, or `variant="funnel"`; the component remains one implementation.

- [ ] Pass `selectedId`, `runProcessAction`, source/action policy, Edit, Calendar, and retry callbacks down from the tracker. A quick action must not change `selectedId`.

- [ ] Remove the obsolete `ProcessRow`, `BlockerRow`, and `ProcessCard` functions after every call site is migrated.

- [ ] Add responsive density rules:

```css
.process-list-item { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; }
.process-list-item__open { min-width: 0; text-align: left; }
.process-action-rail { display: flex; align-items: center; gap: 0.375rem; }
.process-action-button, .process-source-action, .process-action-overflow > summary { min-width: 44px; min-height: 44px; }

@media (max-width: 1299px) {
  .process-action-button[data-action-priority="2"],
  .process-action-button[data-action-priority="3"] { display: none; }
}

@media (max-width: 699px) {
  .process-action-button[data-action-priority="1"] .process-action-label,
  .process-source-action .process-action-label { display: none; }
}
```

- [ ] Run `npm run test`, `npm run lint`, and `npm run build`; expect all to pass.

- [ ] Commit:

```text
git add src/processWorkspace.jsx src/processWorkspace.css src/RecruitingPipelineTracker.jsx src/visualSafety.test.js
git commit -m "feat: add dense process action rows"
```

## Task 5: Add narrow-screen history and list restoration helpers

**Files:**

- Create: `src/processWorkspaceState.js`
- Create: `src/processWorkspaceState.test.js`
- Modify: `package.json:8-14`
- Modify: `src/RecruitingPipelineTracker.jsx:420-470`
- Modify: `src/RecruitingPipelineTracker.jsx:780-890`

- [ ] Write pure tests for history entry recognition and Back decisions:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROCESS_HISTORY_KEY,
  createProcessHistoryState,
  getBackNavigationMode,
  isProcessHistoryState,
} from './processWorkspaceState.js';

test('creates and recognizes tracker-owned process history state', () => {
  const state = createProcessHistoryState('proc_1');
  assert.equal(state[PROCESS_HISTORY_KEY], 'proc_1');
  assert.equal(isProcessHistoryState(state, 'proc_1'), true);
});

test('visible Back uses browser history only for tracker-owned entries', () => {
  assert.equal(getBackNavigationMode(createProcessHistoryState('proc_1'), 'proc_1'), 'history');
  assert.equal(getBackNavigationMode(null, 'proc_1'), 'close');
});
```

- [ ] Implement:

```js
export const PROCESS_HISTORY_KEY = 'recruitingPipelineProcessId';
export const PROCESS_WORKSPACE_QUERY = '(min-width: 1100px)';

export const createProcessHistoryState = (processId) => ({ [PROCESS_HISTORY_KEY]: processId });
export const isProcessHistoryState = (state, processId) =>
  Boolean(state && state[PROCESS_HISTORY_KEY] && (!processId || state[PROCESS_HISTORY_KEY] === processId));
export const getBackNavigationMode = (state, processId) =>
  isProcessHistoryState(state, processId) ? 'history' : 'close';
```

- [ ] Add the test file to `npm run test` and run it.

- [ ] In the tracker, add `isWideWorkspace`, a `listScrollRef`, and an `openProcess` callback. Use `matchMedia(PROCESS_WORKSPACE_QUERY)` and subscribe to `change`; clean up the listener.

- [ ] `openProcess(processId)` stores `window.scrollY`, sets `selectedId`, and calls `history.pushState(createProcessHistoryState(processId), '')` only when narrow and the current entry is not already for that process.

- [ ] Add a `popstate` listener. If a narrow process is selected and the new state is not its tracker-owned process entry, clear `selectedId` and restore `window.scrollTo({ top: listScrollRef.current, behavior: 'auto' })` inside `requestAnimationFrame`.

- [ ] Implement visible Back as:

```jsx
const closeProcess = () => {
  if (!isWideWorkspace && getBackNavigationMode(history.state, selectedId) === 'history') {
    history.back();
    return;
  }
  setSelectedId(null);
  requestAnimationFrame(() => window.scrollTo({ top: listScrollRef.current, behavior: 'auto' }));
};
```

- [ ] Do not intercept Back while the list is already visible. If the selected process disappears after reload, clear `selectedId` without modifying history.

- [ ] Replace every `onOpen={setSelectedId}` with `onOpen={openProcess}`.

- [ ] Run `npm run test`, `npm run lint`, and `npm run build`.

- [ ] Commit:

```text
git add src/processWorkspaceState.js src/processWorkspaceState.test.js src/RecruitingPipelineTracker.jsx package.json
git commit -m "feat: preserve process workspace navigation"
```

## Task 6: Replace the drawer with shared inspector/mobile detail content

**Files:**

- Modify: `src/processWorkspace.jsx`
- Modify: `src/processWorkspace.css`
- Modify: `src/RecruitingPipelineTracker.jsx:780-890`
- Modify: `src/RecruitingPipelineTracker.jsx:2193-2600`
- Modify: `src/visualSafety.test.js`

- [ ] Add failing static assertions that `ProcessDrawer` and its backdrop no longer exist and that the new detail shell exposes Back and sticky actions:

```js
test('process details use an adaptive workspace rather than a drawer overlay', () => {
  const tracker = readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');
  const workspace = readFileSync(new URL('./processWorkspace.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(tracker, /function ProcessDrawer/);
  assert.doesNotMatch(tracker, /drawer-backdrop/);
  assert.match(workspace, /process-workspace-detail/);
  assert.match(workspace, /process-detail-back/);
  assert.match(workspace, /process-detail-actions--mobile/);
});
```

- [ ] Run `node --test src/visualSafety.test.js`; expect failure.

- [ ] Extract these components into `src/processWorkspace.jsx` without duplicating process business logic:

| Component | Required inputs | Responsibility |
| --- | --- | --- |
| `ProcessWorkspaceDetail` | `process`, `events`, `actionPolicy`, `sourceAction`, `syncStatus`, `calendarSyncing`, `onBack`, `onEdit`, `onAction`, `onSyncCalendar`, `onRetrySync` | one shared detail shell for desktop inspector and narrow process screen |
| `ProcessQuickActions` | `policy`, `note`, `onNoteChange`, `onAction`, `activeForm`, `onOpenForm` | labelled command area and optional note; no process mutation logic |
| `ProcessStateActionForm` | `actionId`, `process`, `onSubmit`, `onCancel` | exact reason/date/confirmation inputs and inline validation |
| `ProcessHistoryPreview` | `events`, `expanded`, `onToggle` | latest three events by default and full-history disclosure |

- [ ] Preserve this detail content order: title/company/recruiter/stage/state; direct source; next action/date; salary/location/Calendar; quick commands; optional note; secondary actions; blocker/pause context; latest three events and a full-history toggle.

- [ ] Quick event buttons call `onAction(actionId, { note })`. Clear the note only after `{ ok: true }`. Validation failures from reason forms stay inline and focus the first invalid field.

- [ ] `offer_decline` opens a compact confirmation/note panel. `add_blocker`, `check_later`, `pause`, and `lost` open their exact fields. `resolve_blocker`, `resume`, and `reopen` require a labelled confirmation action but no reason.

- [ ] Move the existing blocker/state form behavior into `ProcessStateActionForm`; reuse `BLOCKER_REASONS`, `PAUSE_REASONS`, `LOST_REASONS`, and `getBlockerReasonOptions` rather than copying label maps.

- [ ] In the tracker layout, keep the list `<main>` mounted and render one detail component when selected:

```jsx
<div className="process-workspace" data-detail-open={Boolean(selected) || undefined}>
  <main className="process-workspace__list app-main">{/* existing view */}</main>
  {selected && <ProcessWorkspaceDetail {...detailProps} />}
</div>
```

- [ ] Editing from details calls `setDraft(selected)` without clearing `selectedId`, so closing the existing form restores the inspector/process screen.

- [ ] Remove `ProcessDrawer`, its quick action function, duplicated state submit logic, and overlay markup only after every behavior is represented by `runProcessAction` and `ProcessWorkspaceDetail`.

- [ ] Keep Calendar independent: `onSyncCalendar(process)` uses the existing separate handler; quick actions carrying `calendarAfterSave` continue to sync only after successful Sheet save.

- [ ] Run `npm run test`, `npm run lint`, and `npm run build`; expect all to pass.

- [ ] Commit:

```text
git add src/processWorkspace.jsx src/processWorkspace.css src/RecruitingPipelineTracker.jsx src/visualSafety.test.js
git commit -m "feat: replace process drawer with adaptive detail workspace"
```

## Task 7: Implement the responsive list/detail layout and accessibility contract

**Files:**

- Modify: `src/processWorkspace.css`
- Modify: `src/tracker.css`
- Modify: `src/visualSafety.test.js`

- [ ] Add static safety tests for the breakpoint, inspector dimensions, mobile safe area, target size, selected treatment, and reduced motion:

```js
test('process workspace has wide inspector and safe mobile action bar', () => {
  const css = readFileSync(new URL('./processWorkspace.css', import.meta.url), 'utf8');
  assert.match(css, /@media\s*\(min-width:\s*1100px\)/);
  assert.match(css, /minmax\(380px,\s*480px\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /\[data-selected/);
});
```

- [ ] Run the static test; expect failure.

- [ ] Implement wide layout with exact sizing:

```css
@media (min-width: 1100px) {
  .process-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(380px, 480px);
    align-items: start;
    gap: 1rem;
    padding-inline: 1.5rem;
  }
  .process-workspace__list { padding-inline: 0; }
  .process-workspace-detail {
    position: sticky;
    top: 1rem;
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
  }
  .process-detail-back, .process-detail-actions--mobile { display: none; }
}
```

- [ ] Implement narrow layout so the list and detail never compete for width:

```css
@media (max-width: 1099px) {
  .process-workspace[data-detail-open] .process-workspace__list { display: none; }
  .process-workspace-detail { min-height: calc(100dvh - var(--header-height, 0px)); padding-bottom: 7rem; }
  .process-detail-actions--mobile {
    position: fixed;
    inset: auto 0 0;
    z-index: 40;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding: 0.5rem max(0.75rem, env(safe-area-inset-right))
      calc(0.5rem + env(safe-area-inset-bottom)) max(0.75rem, env(safe-area-inset-left));
  }
}
```

- [ ] The mobile sticky bar contains at most four controls: source, recommended action, one context-supporting action, overflow. The process body retains the complete labelled command section for accessibility and discoverability.

- [ ] Selected rows use a visible marker plus surface/border change and `aria-current`; overdue, blocker, sync, stage, and state retain text/icon labels in addition to color.

- [ ] Ensure overflow menus use `max-width: min(22rem, calc(100vw - 1.5rem))`, right anchoring, and vertical scrolling when needed. No horizontal scroller is allowed.

- [ ] Ensure every icon-only action has `aria-label` and `title`; every visible action can be reached and activated by keyboard; focus outlines are not clipped by row overflow.

- [ ] Run `npm run test`, `npm run lint`, and `npm run build`.

- [ ] Commit:

```text
git add src/processWorkspace.css src/tracker.css src/visualSafety.test.js
git commit -m "feat: adapt process workspace across screen sizes"
```

## Task 8: Verify the complete workspace on the cloud deployment

**Files:**

- Modify only if verification finds a defect: workspace/action/source files and focused tests.

- [ ] Run the complete repository checks:

```text
npm run test
npm run lint
npm run build
```

Expected: all commands exit with code `0`.

- [ ] Deploy through the existing GitHub Pages workflow and verify these cloud scenarios:

1. At `1440 × 900`, list and inspector render side by side; inspector stays between `380px` and `480px` and does not overlay the list.
2. Selecting rows changes the inspector and selected treatment without changing list scroll.
3. LinkedIn and Djinni open from their row in one action without selecting the process.
4. The recommended action changes the row and inspector immediately while Sheet/Calendar sync continues in the background.
5. Two rapid actions on one process preserve FIFO optimistic ordering and the latest visible state.
6. A contact blocker such as `connection_pending` never recommends messaging.
7. At `1024px` and `390 × 844`, selecting a process shows one full-width detail pane, not a drawer or squeezed split view.
8. Browser Back and visible Back restore the prior list, open funnel stage/filter state, and scroll position.
9. The mobile bar remains above the safe area and the page has no horizontal overflow.
10. Keyboard order is row-open, source, recommended, supporting, overflow; focus is visible in both themes.
11. Sheet sync failure leaves optimistic data visible and exposes Retry in both row/detail contexts.
12. Calendar failure does not roll back the process event and remains separately retryable.

- [ ] Check the cloud browser console; expect no nested-control, key, runtime, or relevant accessibility warnings.

- [ ] If QA requires a fix, first add a focused regression test, then rerun all commands and commit:

```text
git add src/processActionPolicy.js src/processActionPolicy.test.js src/processSource.js src/processSource.test.js src/processWorkspace.jsx src/processWorkspace.css src/processWorkspaceState.js src/processWorkspaceState.test.js src/RecruitingPipelineTracker.jsx src/visualSafety.test.js
git commit -m "fix: polish adaptive process workspace after cloud QA"
```
