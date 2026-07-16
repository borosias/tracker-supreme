import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROCESS_ACTIONS,
  buildProcessActionCommand,
  getProcessActionPolicy,
} from './processActionPolicy.js';

const baseProcess = {
  id: 'proc_1',
  hiringStage: 'application',
  workState: 'active',
  blockerReason: '',
  blockerReviewDate: '',
  nextActionType: 'follow_up',
  nextActionDate: '2026-07-17',
};

const policyFor = (patch = {}, lastEvent = null) => getProcessActionPolicy({
  ...baseProcess,
  ...patch,
}, '2026-07-16', lastEvent);

test('active contact recommends marking the message as sent', () => {
  const policy = policyFor();
  assert.equal(policy.recommended, 'message_sent');
  assert.deepEqual(policy.supporting.slice(0, 2), ['reply_received', 'interview_scheduled']);
});

test('waiting recommends reply received', () => {
  assert.equal(policyFor({workState: 'waiting'}).recommended, 'reply_received');
});

test('interview context advances from scheduling to completion and feedback', () => {
  assert.equal(policyFor({hiringStage: 'tech_interview'}).recommended, 'interview_scheduled');
  assert.equal(policyFor({hiringStage: 'tech_interview'}, {type: 'interview_scheduled'}).recommended, 'interview_completed');
  assert.equal(policyFor({hiringStage: 'tech_interview'}, {type: 'interview_completed'}).recommended, 'feedback_received');
});

test('offer recommends accept but keeps decline in overflow', () => {
  const policy = policyFor({hiringStage: 'offer', workState: 'offer_received'});
  assert.equal(policy.recommended, 'offer_accept');
  assert.ok(policy.overflow.includes('offer_decline'));
  assert.ok(!policy.supporting.includes('offer_decline'));
});

test('paused and terminal processes expose only safe recovery actions', () => {
  assert.equal(policyFor({workState: 'paused'}).recommended, 'resume');
  assert.equal(policyFor({workState: 'lost'}).recommended, 'reopen');
  assert.equal(policyFor({workState: 'offer_declined'}).recommended, 'reopen');
});

test('contact blocker never recommends messaging', () => {
  const policy = policyFor({
    workState: 'waiting',
    blockerReason: 'connection_pending',
    blockerReviewDate: '2026-07-20',
  });
  assert.equal(policy.recommended, 'check_later');
  assert.ok(![policy.recommended, ...policy.supporting].includes('message_sent'));
  assert.deepEqual(policy.hidden.find(({id}) => id === 'message_sent'), {
    id: 'message_sent',
    reason: 'Сначала сними ограничение контакта.',
  });
});

test('due or ordinary blockers recommend an explicit resolution review', () => {
  assert.equal(policyFor({blockerReason: 'connection_pending', blockerReviewDate: '2026-07-16'}).recommended, 'resolve_blocker');
  const ordinary = policyFor({blockerReason: 'materials_missing'});
  assert.equal(ordinary.recommended, 'resolve_blocker');
  assert.deepEqual(ordinary.supporting, ['check_later']);
});

test('calendar behavior is declared by the action definition', () => {
  assert.equal(PROCESS_ACTIONS.message_sent.calendarAfterSave, true);
  assert.equal(PROCESS_ACTIONS.interview_scheduled.calendarAfterSave, true);
  assert.equal(PROCESS_ACTIONS.offer_received.calendarAfterSave, true);
  assert.equal(Boolean(PROCESS_ACTIONS.reply_received.calendarAfterSave), false);
});

test('builds optimistic event commands for the main recruiting flow', () => {
  const cases = [
    ['message_sent', 'message_sent', 'waiting', '2026-07-19'],
    ['reply_received', 'reply_received', 'active', undefined],
    ['interview_scheduled', 'interview_scheduled', 'active', '2026-07-17'],
    ['interview_completed', 'interview_completed', 'waiting', '2026-07-18'],
    ['feedback_received', 'feedback_received', 'action_required', '2026-07-16'],
    ['offer_received', 'offer_received', 'offer_received', '2026-07-18'],
    ['offer_accept', 'offer_decided', 'offer_accepted', undefined],
  ];

  for (const [actionId, eventType, workState, nextActionDate] of cases) {
    const command = buildProcessActionCommand({
      process: baseProcess,
      actionId,
      payload: {},
      today: '2026-07-16',
      now: '2026-07-16T10:00:00.000Z',
    });
    assert.equal(command.ok, true, actionId);
    assert.equal(command.eventType, eventType, actionId);
    assert.equal(command.patch.workState, workState, actionId);
    if (nextActionDate) assert.equal(command.patch.nextActionDate, nextActionDate, actionId);
  }
});

test('offer decline requires explicit confirmation', () => {
  assert.deepEqual(
    buildProcessActionCommand({process: baseProcess, actionId: 'offer_decline', payload: {}, today: '2026-07-16'}),
    {ok: false, errors: {confirmation: 'Подтверди отклонение оффера.'}},
  );
  const command = buildProcessActionCommand({
    process: baseProcess,
    actionId: 'offer_decline',
    payload: {confirmed: true, note: 'Не подходит формат'},
    today: '2026-07-16',
  });
  assert.equal(command.patch.workState, 'offer_declined');
  assert.equal(command.note, 'Не подходит формат');
});

test('reason actions return validation errors before building a command', () => {
  const blocker = buildProcessActionCommand({process: baseProcess, actionId: 'add_blocker', payload: {}, today: '2026-07-16'});
  const pause = buildProcessActionCommand({process: baseProcess, actionId: 'pause', payload: {}, today: '2026-07-16'});
  const lost = buildProcessActionCommand({process: baseProcess, actionId: 'lost', payload: {}, today: '2026-07-16'});
  assert.ok(blocker.errors.reason);
  assert.ok(pause.errors.reason);
  assert.ok(lost.errors.reason);
});

test('check later validates and updates only the blocker review date', () => {
  assert.equal(buildProcessActionCommand({
    process: {...baseProcess, blockerReason: 'connection_pending'},
    actionId: 'check_later',
    payload: {reviewDate: ''},
    today: '2026-07-16',
  }).ok, false);

  const command = buildProcessActionCommand({
    process: {...baseProcess, blockerReason: 'connection_pending'},
    actionId: 'check_later',
    payload: {reviewDate: '2026-07-23'},
    today: '2026-07-16',
  });
  assert.equal(command.ok, true);
  assert.deepEqual(command.patch, {blockerReviewDate: '2026-07-23'});
});

test('resolve, pause, lost and resume commands preserve explicit state semantics', () => {
  const blocked = {...baseProcess, blockerReason: 'connection_pending', blockerNote: 'pending'};
  const resolved = buildProcessActionCommand({process: blocked, actionId: 'resolve_blocker', payload: {}, today: '2026-07-16'});
  assert.equal(resolved.patch.blockerReason, '');
  assert.equal(resolved.patch.nextActionNote, 'Проверить доступ и выбрать следующий шаг');

  const paused = buildProcessActionCommand({process: baseProcess, actionId: 'pause', payload: {reason: 'project_postponed'}, today: '2026-07-16'});
  assert.equal(paused.patch.workState, 'paused');

  const lost = buildProcessActionCommand({process: blocked, actionId: 'lost', payload: {reason: 'position_closed'}, today: '2026-07-16'});
  assert.equal(lost.patch.workState, 'lost');
  assert.equal(lost.patch.blockerReason, '');

  const resumed = buildProcessActionCommand({process: baseProcess, actionId: 'resume', payload: {}, today: '2026-07-16'});
  assert.equal(resumed.patch.workState, 'action_required');
});

test('unknown actions fail without mutating process state', () => {
  assert.deepEqual(
    buildProcessActionCommand({process: baseProcess, actionId: 'unknown', payload: {}, today: '2026-07-16'}),
    {ok: false, errors: {action: 'Неизвестное действие процесса.'}},
  );
});
