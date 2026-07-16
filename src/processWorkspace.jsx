import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import {PROCESS_ACTIONS, getProcessActionPolicy} from './processActionPolicy.js';
import {
  BLOCKER_REASONS,
  LOST_REASONS,
  PAUSE_REASONS,
  getBlockerReasonOptions,
  isProcessBlocked,
} from './processBlockers.js';
import {getProcessSourceAction} from './processSource.js';
import {
  getActionMenuPlacement,
  getProcessDetailViewportMetrics,
} from './processWorkspaceLayout.js';
import {PROCESS_WORKSPACE_QUERY} from './processWorkspaceState.js';
import './processWorkspace.css';

const IMMEDIATE_ACTIONS = new Set([
  'message_sent',
  'reply_received',
  'interview_scheduled',
  'interview_completed',
  'feedback_received',
  'offer_received',
  'offer_accept',
]);

const CONFIRM_ACTIONS = new Set(['offer_decline', 'resolve_blocker', 'resume', 'reopen']);

const addDays = (dateOnly, amount) => {
  const [year, month, day] = String(dateOnly || '').split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
};

const fmtDate = (value) => {
  if (!value) return 'дата не задана';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('ru-RU', {day: '2-digit', month: 'short'}).format(date);
};

const fmtDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
};

const actionLabel = (actionId, compact = false) => {
  const action = PROCESS_ACTIONS[actionId];
  return compact ? action?.shortLabel || action?.label || actionId : action?.label || actionId;
};

function closeMenuAndInvoke(event, callback) {
  const details = event.currentTarget.closest('details');
  if (details) details.open = false;
  return callback();
}

function placeActionMenu(event) {
  const menu = event.currentTarget;
  if (!menu.open) return;
  const bounds = menu.getBoundingClientRect();
  const forcePlacement = menu.classList.contains('process-action-menu--mobile') ? 'top' : undefined;
  const {placement, maxHeight} = getActionMenuPlacement(
    bounds.top,
    bounds.bottom,
    window.innerHeight,
    {forcePlacement},
  );
  menu.dataset.placement = placement;
  menu.style.setProperty('--process-action-menu-max-height', `${maxHeight}px`);
}

function SourceLink({sourceAction, compact = false}) {
  if (!sourceAction) return null;
  return (
    <a
      className="process-list-item__source"
      href={sourceAction.url}
      target="_blank"
      rel="noreferrer"
      title={sourceAction.label}
      aria-label={sourceAction.label}
    >
      <ExternalLink size={15}/>
      <span>{compact ? sourceAction.kind === 'linkedin' ? 'LinkedIn' : sourceAction.kind === 'djinni' ? 'Djinni' : 'Источник' : sourceAction.label}</span>
    </a>
  );
}

function ActionButton({actionId, onInvoke, primary = false, className = ''}) {
  if (!actionId) return null;
  return (
    <button
      type="button"
      className={`process-action-button${primary ? ' process-action-button--primary' : ''}${className ? ` ${className}` : ''}`}
      onClick={() => onInvoke(actionId)}
    >
      {actionLabel(actionId, true)}
    </button>
  );
}

function ProcessActionRail({policy, onInvoke, onEdit, onSyncCalendar}) {
  const supporting = policy.supporting?.[0];
  const overflow = [...new Set([...(policy.supporting || []).slice(1), ...(policy.overflow || [])])];
  return (
    <div className="process-action-rail" aria-label="Быстрые действия">
      <ActionButton actionId={policy.recommended} onInvoke={onInvoke} primary/>
      <ActionButton actionId={supporting} onInvoke={onInvoke} className="process-action-button--supporting"/>
      <details className="process-action-menu" onToggle={placeActionMenu}>
        <summary aria-label="Ещё действия" title="Ещё действия"><MoreHorizontal size={18}/></summary>
        <div className="process-action-menu__popover">
          {overflow.map((actionId) => actionId === 'edit' || actionId === 'sync_calendar' ? null : (
            <button type="button" key={actionId} onClick={(event) => closeMenuAndInvoke(event, () => onInvoke(actionId))}>{actionLabel(actionId)}</button>
          ))}
          <button type="button" onClick={(event) => closeMenuAndInvoke(event, onEdit)}><Pencil size={14}/>Редактировать</button>
          <button type="button" onClick={(event) => closeMenuAndInvoke(event, onSyncCalendar)}><CalendarDays size={14}/>Calendar</button>
        </div>
      </details>
    </div>
  );
}

export function ProcessListItem({
  process,
  lastEvent = null,
  selected = false,
  syncStatus = 'synced',
  variant = 'default',
  stageLabel = '',
  stateLabel = '',
  nextActionLabel = '',
  today,
  onOpen,
  onAction,
  onEdit,
  onSyncCalendar,
  onRetrySync,
}) {
  const sourceAction = getProcessSourceAction(process);
  const policy = getProcessActionPolicy(process, today, lastEvent);
  const invoke = (actionId) => {
    const definition = PROCESS_ACTIONS[actionId];
    if (definition?.kind === 'local') return onEdit(process);
    if (definition?.kind === 'calendar') return onSyncCalendar(process);
    if (!IMMEDIATE_ACTIONS.has(actionId)) return onOpen(process.id, actionId);
    return onAction(process, actionId);
  };

  return (
    <article
      className={`process-list-item process-list-item--${variant}${isProcessBlocked(process) ? ' process-list-item--blocker' : ''}${selected ? ' process-list-item--selected' : ''}`}
      data-sync-status={syncStatus}
    >
      <button
        type="button"
        className="process-list-item__open"
        onClick={() => onOpen(process.id)}
        aria-label={`Открыть процесс ${process.title || process.companyName || ''}`}
        aria-current={selected ? 'true' : undefined}
      >
        <span className="process-list-item__identity">
          <strong>{process.title || process.companyName || 'Hiring process'}</strong>
          <span>{process.companyName || 'Компания не указана'}{process.recruiterName ? ` · ${process.recruiterName}` : ''}</span>
        </span>
        <span className="process-list-item__status">
          {selected && <span className="process-list-item__selected-marker">Открыт</span>}
          {isProcessBlocked(process) && <span className="process-list-item__blocker"><AlertTriangle size={13}/>{BLOCKER_REASONS[process.blockerReason] || 'Блокер'}</span>}
          <span>{stageLabel}</span>
          <span>{stateLabel}</span>
        </span>
        <span className="process-list-item__next">
          <Clock size={14}/>
          <span><b>{fmtDate(process.nextActionDate)}</b>{nextActionLabel ? ` · ${nextActionLabel}` : ''}</span>
        </span>
        <ChevronRight className="process-list-item__chevron" size={18}/>
      </button>

      <div className="process-list-item__tools">
        <SourceLink sourceAction={sourceAction} compact/>
        <ProcessActionRail
          policy={policy}
          onInvoke={invoke}
          onEdit={() => onEdit(process)}
          onSyncCalendar={() => onSyncCalendar(process)}
        />
        {syncStatus !== 'synced' && (
          <button
            type="button"
            className={`process-sync-chip process-sync-chip--${syncStatus}`}
            onClick={syncStatus === 'failed' ? onRetrySync : undefined}
            disabled={syncStatus !== 'failed'}
          >
            {syncStatus === 'failed' ? 'Повторить sync' : 'Синхронизация…'}
          </button>
        )}
      </div>
    </article>
  );
}

function DetailFact({icon: Icon, label, value, wide = false}) {
  return (
    <div className={`process-detail__fact${wide ? ' process-detail__fact--wide' : ''}`}>
      <span><Icon size={14}/>{label}</span>
      <strong>{value || 'Не указано'}</strong>
    </div>
  );
}

function DetailActionForm({process, actionId, today, onSubmit, onCancel}) {
  const [draft, setDraft] = useState({reason: '', note: '', reviewDate: addDays(today, 7)});
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const needsReason = ['add_blocker', 'pause', 'lost'].includes(actionId);
  const needsReviewDate = ['add_blocker', 'check_later'].includes(actionId);
  const reasonOptions = actionId === 'add_blocker'
    ? getBlockerReasonOptions(process.sourceType)
    : Object.entries(actionId === 'pause' ? PAUSE_REASONS : LOST_REASONS).map(([key, label]) => ({key, label}));

  const submit = async () => {
    setSubmitting(true);
    const result = await onSubmit(actionId, {...draft, confirmed: CONFIRM_ACTIONS.has(actionId)});
    setSubmitting(false);
    if (result?.ok) return;
    setErrors(result?.errors || {save: 'Не удалось сохранить действие.'});
  };

  return (
    <section className="process-detail__action-form" aria-label={actionLabel(actionId)}>
      <div>
        <strong>{actionLabel(actionId)}</strong>
        <button type="button" onClick={onCancel}>Закрыть</button>
      </div>
      {CONFIRM_ACTIONS.has(actionId) && (
        <p>Подтверди действие: оно изменит рабочее состояние процесса, но останется в истории.</p>
      )}
      {needsReason && (
        <label>
          <span>Причина</span>
          <select value={draft.reason} onChange={(event) => setDraft((current) => ({...current, reason: event.target.value}))}>
            <option value="">Не выбрано</option>
            {reasonOptions.map(({key, label}) => <option key={key} value={key}>{label}</option>)}
          </select>
          {errors.reason && <em>{errors.reason}</em>}
        </label>
      )}
      {needsReviewDate && (
        <label>
          <span>Вернуть во внимание</span>
          <input type="date" value={draft.reviewDate} onChange={(event) => setDraft((current) => ({...current, reviewDate: event.target.value}))}/>
          {errors.reviewDate && <em>{errors.reviewDate}</em>}
        </label>
      )}
      <label>
        <span>Заметка</span>
        <textarea
          rows={3}
          value={draft.note}
          onChange={(event) => setDraft((current) => ({...current, note: event.target.value}))}
          placeholder="Короткий контекст для истории процесса"
        />
        {errors.note && <em>{errors.note}</em>}
      </label>
      {errors.confirmation && <em>{errors.confirmation}</em>}
      {errors.save && <em>{errors.save}</em>}
      <div className="process-detail__form-actions">
        <button type="button" className="process-action-button process-action-button--primary" disabled={submitting} onClick={submit}>
          {submitting ? 'Сохраняю…' : CONFIRM_ACTIONS.has(actionId) ? 'Подтвердить' : 'Сохранить'}
        </button>
        <button type="button" className="process-action-button" disabled={submitting} onClick={onCancel}>Отмена</button>
      </div>
    </section>
  );
}

function DetailEvent({event, eventLabels, stageLabels, stateLabels}) {
  return (
    <li className="process-detail__event">
      <span aria-hidden="true"/>
      <div>
        <strong>{eventLabels[event.type] || event.type}</strong>
        <small>{fmtDateTime(event.occurredAt)}{event.hiringStage ? ` · ${stageLabels[event.hiringStage] || event.hiringStage}` : ''}</small>
        {event.note && <p>{event.note}</p>}
        {event.workState && <em>{stateLabels[event.workState] || event.workState}</em>}
      </div>
    </li>
  );
}

export function ProcessWorkspaceDetail({
  process,
  events = [],
  actionId = '',
  actionRequestId = 0,
  today,
  stageLabels = {},
  stateLabels = {},
  eventLabels = {},
  nextActionLabel = '',
  syncStatus = 'synced',
  calendarSyncing = false,
  onBack,
  onEdit,
  onAction,
  onSyncCalendar,
  onRetrySync,
}) {
  const [activeActionState, setActiveActionState] = useState({actionId, requestId: actionRequestId});
  const activeAction = activeActionState.requestId === actionRequestId
    ? activeActionState.actionId
    : actionId;
  const setActiveAction = (nextActionId) => {
    setActiveActionState({actionId: nextActionId, requestId: actionRequestId});
  };
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const detailRef = useRef(null);
  const sourceAction = getProcessSourceAction(process);
  const policy = useMemo(
    () => getProcessActionPolicy(process, today, events[0] || null),
    [events, process, today],
  );
  const visibleEvents = historyExpanded ? events : events.slice(0, 3);
  const detailSupporting = (policy.supporting || []).filter((actionId) => !['edit', 'sync_calendar'].includes(actionId));
  const detailOverflow = policy.overflow.filter((actionId) => !['edit', 'sync_calendar'].includes(actionId));
  const mobileMenuActions = [...new Set([...detailSupporting, ...detailOverflow])];
  const hasSingleOptionalFact = Boolean(process.location) !== Boolean(process.salary);

  useLayoutEffect(() => {
    const detail = detailRef.current;
    if (!detail) return undefined;

    const wideViewport = window.matchMedia(PROCESS_WORKSPACE_QUERY);
    let animationFrame = null;
    let disposed = false;

    const updateViewportHeight = () => {
      animationFrame = null;
      if (disposed) return;
      if (!wideViewport.matches) {
        detail.style.removeProperty('--process-detail-viewport-height');
        return;
      }

      const {height} = getProcessDetailViewportMetrics(
        detail.getBoundingClientRect().top,
        window.innerHeight,
      );
      detail.style.setProperty('--process-detail-viewport-height', `${height}px`);
    };

    const scheduleViewportHeightUpdate = () => {
      if (disposed || animationFrame !== null) return;
      animationFrame = window.requestAnimationFrame(updateViewportHeight);
    };

    scheduleViewportHeightUpdate();
    window.addEventListener('resize', scheduleViewportHeightUpdate);
    window.addEventListener('scroll', scheduleViewportHeightUpdate, {passive: true});
    wideViewport.addEventListener('change', scheduleViewportHeightUpdate);
    void document.fonts?.ready.then(scheduleViewportHeightUpdate);

    return () => {
      disposed = true;
      window.removeEventListener('resize', scheduleViewportHeightUpdate);
      window.removeEventListener('scroll', scheduleViewportHeightUpdate);
      wideViewport.removeEventListener('change', scheduleViewportHeightUpdate);
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      detail.style.removeProperty('--process-detail-viewport-height');
    };
  }, []);

  const invoke = async (actionId) => {
    const definition = PROCESS_ACTIONS[actionId];
    if (definition?.kind === 'local') return onEdit(process);
    if (definition?.kind === 'calendar') return onSyncCalendar(process);
    if (!IMMEDIATE_ACTIONS.has(actionId)) {
      setActiveAction(actionId);
      return null;
    }
    return onAction(process, actionId);
  };

  const submitAction = async (actionId, payload) => {
    const result = await onAction(process, actionId, payload);
    if (result?.ok) setActiveAction('');
    return result;
  };

  return (
    <aside ref={detailRef} className="process-detail" aria-label="Детали hiring process">
      <header className="process-detail__header">
        <button type="button" className="process-detail__back" onClick={onBack} aria-label="Назад к списку процессов">
          <ArrowLeft size={18}/><span>Назад</span>
        </button>
        <div>
          <h2>{process.title || process.companyName || 'Hiring process'}</h2>
          <p>{process.companyName || 'Компания не указана'} · {stageLabels[process.hiringStage] || process.hiringStage}</p>
        </div>
        <button type="button" className="process-detail__edit" onClick={() => onEdit(process)} aria-label="Редактировать процесс"><Pencil size={17}/></button>
      </header>

      <div className="process-detail__scroll">
          <div className="process-detail__primary-actions">
            <SourceLink sourceAction={sourceAction}/>
            <ActionButton actionId={policy.recommended} onInvoke={invoke} primary/>
            {detailSupporting.slice(0, 2).map((actionId) => <ActionButton key={actionId} actionId={actionId} onInvoke={invoke}/>)}
            {detailOverflow.length > 0 ? (
              <details className="process-action-menu" onToggle={placeActionMenu}>
                <summary aria-label="Ещё действия"><MoreHorizontal size={18}/></summary>
                <div className="process-action-menu__popover process-action-menu__popover--detail">
                  {detailOverflow.map((actionId) => (
                    <button type="button" key={actionId} onClick={(event) => closeMenuAndInvoke(event, () => invoke(actionId))}>{actionLabel(actionId)}</button>
                  ))}
                </div>
              </details>
            ) : null}
          </div>

        {activeAction && (
          <DetailActionForm
            key={`${actionRequestId}:${activeAction}`}
            process={process}
            actionId={activeAction}
            today={today}
            onSubmit={submitAction}
            onCancel={() => setActiveAction('')}
          />
        )}

        {syncStatus !== 'synced' && (
          <section className={`process-detail__sync process-detail__sync--${syncStatus}`} aria-live="polite">
            <RefreshCw size={15}/>
            <span>{syncStatus === 'failed' ? 'Локальные данные сохранены, но Google Sheet не обновилась.' : 'Изменения синхронизируются с Google Sheet…'}</span>
            {syncStatus === 'failed' && <button type="button" onClick={onRetrySync}>Повторить</button>}
          </section>
        )}

        <section className="process-detail__facts">
          <DetailFact icon={Briefcase} label="Позиция" value={process.role} wide/>
          <DetailFact icon={Building2} label="Компания" value={process.companyName}/>
          <DetailFact icon={UserRound} label="Рекрутер" value={[process.recruiterName, process.recruiterTitle].filter(Boolean).join(' · ')}/>
          {process.location && <DetailFact icon={MapPin} wide={hasSingleOptionalFact} label="Локация" value={process.location}/>}
          {process.salary && <DetailFact icon={Briefcase} wide={hasSingleOptionalFact} label="Salary" value={process.salary}/>}
          <DetailFact icon={Clock} label="Следующее действие" value={`${fmtDate(process.nextActionDate)} · ${nextActionLabel || 'не задано'}`} wide/>
          <DetailFact icon={AlertTriangle} label="Состояние" value={stateLabels[process.workState] || process.workState}/>
          <DetailFact icon={CalendarDays} label="Calendar" value={process.calendarEventId ? 'Синхронизирован' : 'Не синхронизирован'}/>
        </section>

        {isProcessBlocked(process) && (
          <section className="process-detail__blocker">
            <AlertTriangle size={17}/>
            <div className="process-detail__blocker-copy">
              <strong className="process-detail__blocker-reason">{BLOCKER_REASONS[process.blockerReason] || process.blockerReason}</strong>
              {process.blockerNote && <p className="process-detail__blocker-note">{process.blockerNote}</p>}
              <small className="process-detail__blocker-review">Проверить: {fmtDate(process.blockerReviewDate)}</small>
            </div>
          </section>
        )}

        {process.sourceRawText && (
          <details className="process-detail__source-text">
            <summary><FileText size={15}/>Исходный текст вакансии</summary>
            <p>{process.sourceRawText}</p>
          </details>
        )}

        <section className="process-detail__utility-actions">
          <button type="button" onClick={() => onSyncCalendar(process)} disabled={calendarSyncing}>
            <CalendarDays size={15}/>{calendarSyncing ? 'Calendar синхронизируется…' : process.calendarEventId ? 'Обновить Calendar' : 'Добавить в Calendar'}
          </button>
        </section>

        <section className="process-detail__history">
          <div><h3>История</h3><span>{events.length}</span></div>
          {events.length ? (
            <ol>{visibleEvents.map((event) => <DetailEvent key={event.id} event={event} eventLabels={eventLabels} stageLabels={stageLabels} stateLabels={stateLabels}/>)}</ol>
          ) : <p className="process-detail__empty">Событий пока нет.</p>}
          {events.length > 3 && (
            <button type="button" className="process-detail__history-toggle" onClick={() => setHistoryExpanded((current) => !current)}>
              {historyExpanded ? 'Свернуть историю' : `Показать ещё ${events.length - 3}`}
            </button>
          )}
        </section>
      </div>

      <div className="process-detail__mobile-actions">
        {sourceAction ? <SourceLink sourceAction={sourceAction} compact/> : <span/>}
        <ActionButton actionId={policy.recommended} onInvoke={invoke} primary/>
        <details className="process-action-menu process-action-menu--mobile" onToggle={placeActionMenu}>
          <summary aria-label="Ещё действия"><MoreHorizontal size={18}/></summary>
          <div className="process-action-menu__popover process-action-menu__popover--mobile">
            {mobileMenuActions.map((actionId) => (
              <button type="button" key={actionId} onClick={(event) => closeMenuAndInvoke(event, () => invoke(actionId))}>{actionLabel(actionId)}</button>
            ))}
            <button type="button" onClick={(event) => closeMenuAndInvoke(event, () => onSyncCalendar(process))}><CalendarDays size={14}/>Calendar</button>
          </div>
        </details>
      </div>
    </aside>
  );
}
