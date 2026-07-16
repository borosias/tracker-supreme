import {
  BLOCKER_REASONS,
  LOST_REASONS,
  PAUSE_REASONS,
  buildResolveBlockerPatch,
  buildResumePatch,
  validateStateAction,
} from './processBlockers.js';

export const PROCESS_ACTIONS = {
  message_sent: {label: 'Сообщение отправлено', shortLabel: 'Отправлено', kind: 'event', calendarAfterSave: true},
  reply_received: {label: 'Ответ получен', shortLabel: 'Ответ', kind: 'event'},
  interview_scheduled: {label: 'Интервью назначено', shortLabel: 'Интервью', kind: 'event', calendarAfterSave: true},
  interview_completed: {label: 'Интервью пройдено', shortLabel: 'Пройдено', kind: 'event'},
  feedback_received: {label: 'Фидбек получен', shortLabel: 'Фидбек', kind: 'event'},
  offer_received: {label: 'Оффер получен', shortLabel: 'Оффер', kind: 'event', calendarAfterSave: true},
  offer_accept: {label: 'Принять оффер', shortLabel: 'Принять', kind: 'event'},
  offer_decline: {label: 'Отклонить оффер', shortLabel: 'Отклонить', kind: 'confirm'},
  check_later: {label: 'Проверить позже', shortLabel: 'Позже', kind: 'form'},
  add_blocker: {label: 'Добавить блокер', shortLabel: 'Блокер', kind: 'form'},
  resolve_blocker: {label: 'Снять блокер', shortLabel: 'Снять блокер', kind: 'confirm'},
  pause: {label: 'Поставить на паузу', shortLabel: 'Пауза', kind: 'form'},
  lost: {label: 'Завершить процесс', shortLabel: 'Завершить', kind: 'form'},
  resume: {label: 'Возобновить', shortLabel: 'Возобновить', kind: 'confirm'},
  reopen: {label: 'Открыть снова', shortLabel: 'Открыть', kind: 'confirm'},
  edit: {label: 'Редактировать', shortLabel: 'Изменить', kind: 'local'},
  sync_calendar: {label: 'Синхронизировать Calendar', shortLabel: 'Calendar', kind: 'calendar'},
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

const isValidDateOnly = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const addDaysDateOnly = (value, days) => {
  if (!isValidDateOnly(value)) return value;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export function getProcessActionPolicy(process, today, lastEvent = null) {
  const workState = process?.workState || 'active';
  const blockerReason = process?.blockerReason || '';
  const hidden = [];

  if (TERMINAL_STATES.has(workState)) {
    return {recommended: 'reopen', supporting: [], overflow: ['edit', 'sync_calendar'], hidden};
  }
  if (workState === 'paused') {
    return {recommended: 'resume', supporting: [], overflow: ['edit', 'sync_calendar'], hidden};
  }
  if (blockerReason) {
    hidden.push(
      {id: 'message_sent', reason: 'Сначала сними ограничение контакта.'},
      {id: 'interview_scheduled', reason: 'Сначала сними активный блокер.'},
    );
    const reviewInFuture = Boolean(process.blockerReviewDate && process.blockerReviewDate > today);
    const recommended = CONTACT_BLOCKERS.has(blockerReason) && reviewInFuture ? 'check_later' : 'resolve_blocker';
    return {
      recommended,
      supporting: [recommended === 'check_later' ? 'resolve_blocker' : 'check_later'],
      overflow: ['edit', 'sync_calendar'],
      hidden,
    };
  }
  if (workState === 'offer_received' || process?.hiringStage === 'offer') {
    return {
      recommended: 'offer_accept',
      supporting: ['message_sent', 'reply_received'],
      overflow: ['offer_decline', 'edit', 'sync_calendar'],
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
      supporting: unique(['reply_received', 'feedback_received', 'offer_received']).filter((id) => id !== recommended).slice(0, 3),
      overflow: BASE_OVERFLOW,
      hidden,
    };
  }
  if (workState === 'waiting') {
    return {
      recommended: 'reply_received',
      supporting: ['message_sent', 'add_blocker'],
      overflow: ['interview_scheduled', 'offer_received', 'pause', 'lost', 'edit', 'sync_calendar'],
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

const successCommand = (actionId, eventType, note, patch) => ({
  ok: true,
  eventType,
  note,
  patch,
  options: {calendarAfterSave: Boolean(PROCESS_ACTIONS[actionId]?.calendarAfterSave)},
});

export function buildProcessActionCommand({process, actionId, payload = {}, today, now = new Date().toISOString()}) {
  const note = String(payload.note || '').trim();
  if (!process || !PROCESS_ACTIONS[actionId] || ['edit', 'sync_calendar'].includes(actionId)) {
    return {ok: false, errors: {action: 'Неизвестное действие процесса.'}};
  }

  if (actionId === 'message_sent') {
    return successCommand(actionId, 'message_sent', note || 'Отправлено сообщение / follow-up', {
      workState: 'waiting',
      nextActionDate: addDaysDateOnly(today, 3),
      nextActionType: 'follow_up',
      nextActionNote: 'Проверить, ответил ли рекрутер',
    });
  }
  if (actionId === 'reply_received') {
    return successCommand(actionId, 'reply_received', note || 'Получен ответ', {workState: 'active'});
  }
  if (actionId === 'interview_scheduled') {
    return successCommand(actionId, 'interview_scheduled', note || 'Назначено интервью', {
      workState: 'active',
      nextActionType: 'interview',
      nextActionDate: process.nextActionDate || today,
      nextActionNote: process.nextActionNote || 'Подготовиться к интервью',
    });
  }
  if (actionId === 'interview_completed') {
    return successCommand(actionId, 'interview_completed', note || 'Интервью пройдено', {
      workState: 'waiting',
      nextActionType: 'follow_up',
      nextActionDate: addDaysDateOnly(today, 2),
      nextActionNote: 'Дождаться и проверить фидбек',
    });
  }
  if (actionId === 'feedback_received') {
    return successCommand(actionId, 'feedback_received', note || 'Получен фидбек', {
      workState: 'action_required',
      nextActionType: 'follow_up',
      nextActionDate: today,
      nextActionNote: 'Определить следующий шаг после фидбека',
    });
  }
  if (actionId === 'offer_received') {
    return successCommand(actionId, 'offer_received', note || 'Получен оффер', {
      hiringStage: 'offer',
      workState: 'offer_received',
      nextActionType: 'decision',
      nextActionDate: addDaysDateOnly(today, 2),
      nextActionNote: 'Принять решение по офферу',
    });
  }
  if (actionId === 'offer_accept') {
    return successCommand(actionId, 'offer_decided', note || 'Оффер принят', {
      hiringStage: 'offer',
      workState: 'offer_accepted',
      nextActionType: 'none',
      nextActionNote: 'Оффер принят',
    });
  }
  if (actionId === 'offer_decline') {
    if (payload.confirmed !== true) return {ok: false, errors: {confirmation: 'Подтверди отклонение оффера.'}};
    return successCommand(actionId, 'offer_decided', note || 'Оффер отклонён', {
      hiringStage: 'offer',
      workState: 'offer_declined',
      nextActionType: 'none',
      nextActionNote: 'Оффер отклонён',
    });
  }
  if (actionId === 'check_later') {
    if (!isValidDateOnly(payload.reviewDate) || payload.reviewDate <= today) {
      return {ok: false, errors: {reviewDate: 'Выбери будущую дату проверки.'}};
    }
    return successCommand(actionId, 'note_added', note || `Проверить блокер ${payload.reviewDate}`, {
      blockerReviewDate: payload.reviewDate,
    });
  }
  if (actionId === 'add_blocker') {
    const errors = validateStateAction({
      action: 'blocker',
      reason: payload.reason,
      note,
      reviewDate: payload.reviewDate,
    });
    if (Object.keys(errors).length) return {ok: false, errors};
    return successCommand(actionId, 'blocker_added', note || BLOCKER_REASONS[payload.reason], {
      blockerReason: payload.reason,
      blockerNote: note,
      blockedAt: now,
      blockerReviewDate: payload.reviewDate || addDaysDateOnly(today, 7),
    });
  }
  if (actionId === 'resolve_blocker') {
    return successCommand(actionId, 'blocker_resolved', note || 'Блокер снят', {
      ...buildResolveBlockerPatch(process, today),
      eventBlockerReason: process.blockerReason,
    });
  }
  if (actionId === 'pause' || actionId === 'lost') {
    const errors = validateStateAction({action: actionId, reason: payload.reason, note});
    if (Object.keys(errors).length) return {ok: false, errors};
    if (actionId === 'pause') {
      return successCommand(actionId, 'paused', note || PAUSE_REASONS[payload.reason], {
        workState: 'paused',
        statusReason: payload.reason,
        statusNote: note,
      });
    }
    return successCommand(actionId, 'lost', note || LOST_REASONS[payload.reason], {
      workState: 'lost',
      statusReason: payload.reason,
      statusNote: note,
      eventBlockerReason: process.blockerReason,
      blockerReason: '',
      blockerNote: '',
      blockedAt: '',
      blockerReviewDate: '',
    });
  }
  if (actionId === 'resume' || actionId === 'reopen') {
    return successCommand(actionId, 'resumed', note || (actionId === 'reopen' ? 'Процесс открыт снова' : 'Процесс возобновлён'), buildResumePatch(today));
  }

  return {ok: false, errors: {action: 'Неизвестное действие процесса.'}};
}
