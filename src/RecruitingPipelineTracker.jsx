import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    AlertTriangle,
    Activity,
    BarChart3,
    Briefcase,
    CalendarDays,
    Check,
    ChevronDown,
    ChevronRight,
    CircleAlert,
    CircleCheck,
    Clock,
    Copy,
    FileText,
    Inbox,
    Link,
    Loader2,
    MessageCircle,
    Moon,
    Plus,
    RefreshCw,
    Search,
    Settings,
    Sparkles,
    Sun,
    Trash2,
    UserRound,
    X,
} from 'lucide-react';
import {
    DIAGNOSTIC_STAGE_LABELS,
    DIAGNOSTIC_STATUS,
    filterDiagnostics,
    formatDiagnosticReport,
    maskDiagnosticUrl,
    normalizeDiagnostic,
} from './importDiagnostics.js';
import {
    LOST_REASONS,
    PAUSE_REASONS,
    getBlockerReasonOptions,
    isProcessBlocked,
    partitionTodayItems,
    validateStateAction,
} from './processBlockers.js';
import { DEFAULT_TARGET_ROLE, cleanScraperText, normalizeTargetRole, resolveUpdatedAt } from './processDefaults.js';
import {
    FUNNEL_GROUPS,
    FUNNEL_PAGE_SIZE,
    buildFunnelStageIndex,
    getNextVisibleCount,
} from './funnelModel.js';
import {
    PENDING_WRITES_KEY,
    applyPendingWritesToSnapshot,
    createSaveProcessMutation,
    getFirstFlushableWrite,
    getProcessSyncStatus,
    hasNewerPendingProcessWrite,
    markPendingWriteFailed,
    removePendingWrite,
    retryPendingWrite,
    upsertEventInList,
    upsertProcessInList,
} from './optimisticSave.js';
import {applyTheme, getNextTheme} from './theme.js';
import {updateImportInput} from './sourceImport.js';
import {buildProcessActionCommand} from './processActionPolicy.js';
import {ProcessListItem, ProcessWorkspaceDetail} from './processWorkspace.jsx';
import {
    PROCESS_WORKSPACE_QUERY,
    createProcessActionRequest,
    createProcessHistoryState,
    getBackNavigationMode,
} from './processWorkspaceState.js';
import './tracker.css';

const HIRING_STAGES = {
    application: {label: 'Заявка / контакт', short: 'Заявка', color: 'var(--color-text-muted)'},
    recruiter_talk: {label: 'Общение с рекрутером', short: 'Рекрутер', color: 'var(--color-link)'},
    hr_screen: {label: 'Первое интервью / HR screen', short: 'HR screen', color: 'var(--color-stage-screen)'},
    tech_interview: {label: 'Тех интервью', short: 'Тех', color: 'var(--color-stage-tech)'},
    client_tech_or_final: {label: 'Клиентское тех / финальное', short: 'Клиент', color: 'var(--color-stage-client)'},
    pre_offer_final: {label: 'Финальное пред оффером', short: 'Пред оффер', color: 'var(--color-warning)'},
    offer: {label: 'Оффер', short: 'Оффер', color: 'var(--color-success)'},
};

const HIRING_STAGE_ORDER = Object.keys(HIRING_STAGES);

const WORK_STATES = {
    active: {label: 'Активно', color: 'var(--color-success)'},
    waiting: {label: 'Ждём ответ', color: 'var(--color-link)'},
    action_required: {label: 'Нужно действие', color: 'var(--color-warning)'},
    paused: {label: 'Пауза', color: 'var(--color-paused)'},
    lost: {label: 'Отвалилось', color: 'var(--color-danger)'},
    offer_received: {label: 'Оффер получен', color: 'var(--color-offer)'},
    offer_accepted: {label: 'Оффер принят', color: 'var(--color-success)'},
    offer_declined: {label: 'Оффер отклонён', color: 'var(--color-declined)'},
};

const ACTIVE_WORK_STATES = ['active', 'waiting', 'action_required', 'paused', 'offer_received'];

const STATUS_REASONS = {...PAUSE_REASONS, ...LOST_REASONS};

const STATUS_REASON_COLORS = {
    client_rejected: 'var(--color-danger)',
    failed_interview: 'var(--color-stage-client)',
    position_closed: 'var(--color-warning)',
    internal_hire: 'var(--color-stage-screen)',
    recruiter_ghosted: 'var(--color-stage-tech)',
    no_response_after_followups: 'var(--color-stage-tech)',
    project_postponed: 'var(--color-paused)',
    candidate_withdrew: 'var(--color-text-muted)',
    no_budget: 'var(--color-declined)',
    other: 'var(--color-text-faint)',
};

const EVENT_TYPES = {
    created: {label: 'Процесс создан', icon: Plus},
    source_imported: {label: 'Источник импортирован', icon: Link},
    stage_changed: {label: 'Этап изменён', icon: ChevronRight},
    message_sent: {label: 'Сообщение отправлено', icon: MessageCircle},
    reply_received: {label: 'Ответ получен', icon: MessageCircle},
    interview_scheduled: {label: 'Интервью назначено', icon: CalendarDays},
    interview_completed: {label: 'Интервью пройдено', icon: Check},
    feedback_received: {label: 'Фидбек получен', icon: FileText},
    paused: {label: 'Поставлено на паузу', icon: Clock},
    lost: {label: 'Процесс отвалился', icon: X},
    blocker_added: {label: 'Добавлен блокер', icon: AlertTriangle},
    blocker_resolved: {label: 'Блокер снят', icon: CircleCheck},
    resumed: {label: 'Процесс возобновлён', icon: RefreshCw},
    offer_received: {label: 'Оффер получен', icon: Briefcase},
    offer_decided: {label: 'Решение по офферу', icon: Check},
    note_added: {label: 'Заметка', icon: FileText},
};

const SOURCE_TYPES = {
    linkedin: 'LinkedIn',
    djinni: 'Djinni',
    manual: 'Вручную',
    other: 'Другое',
};

const NEXT_ACTION_TYPES = {
    follow_up: 'Follow-up',
    interview: 'Интервью',
    send_cv: 'Отправить CV',
    prepare: 'Подготовиться',
    decision: 'Принять решение',
    none: 'Нет действия',
};

const HIRING_STAGE_LABELS = Object.fromEntries(
    Object.entries(HIRING_STAGES).map(([key, item]) => [key, item.label]),
);
const WORK_STATE_LABELS = Object.fromEntries(
    Object.entries(WORK_STATES).map(([key, item]) => [key, item.label]),
);
const EVENT_LABELS = Object.fromEntries(
    Object.entries(EVENT_TYPES).map(([key, item]) => [key, item.label]),
);

const CONFIG_KEY = 'recruiting-pipeline-config-v1';
const CONFIDENCE_LABELS = {high: 'высокая', medium: 'средняя', low: 'низкая'};
const STAGE_PREVIEW_LIMIT = 3;
const WORK_STATE_FILTER_ORDER = [
    'action_required',
    'waiting',
    'active',
    'paused',
    'lost',
    'offer_received',
    'offer_accepted',
    'offer_declined',
];

const pad2 = (value) => String(value).padStart(2, '0');

const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
};

const toDateParts = (date) => {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

const normalizeDateOnly = (value) => {
    if (!value) return '';
    if (value instanceof Date) return toDateParts(value);
    if (typeof value === 'number') {
        const date = new Date(Math.round((value - 25569) * 86400 * 1000));
        return toDateParts(date);
    }

    const raw = textValue(value).trim();
    if (!raw) return '';

    const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
        const [, year, month, day] = isoMatch;
        return `${year}-${pad2(month)}-${pad2(day)}`;
    }

    const localMatch = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (localMatch) {
        const [, day, month, year] = localMatch;
        return `${year}-${pad2(month)}-${pad2(day)}`;
    }

    const parsed = new Date(raw);
    return toDateParts(parsed);
};

const safeDate = (value) => {
    const iso = normalizeDateOnly(value);
    if (!iso) return null;
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
};

const addDays = (iso, days) => {
    const base = safeDate(iso) || safeDate(todayISO()) || new Date();
    base.setDate(base.getDate() + days);
    return toDateParts(base);
};

const fmtDate = (iso) => {
    const d = safeDate(iso);
    if (!d) return '—';
    return d.toLocaleDateString('ru-RU', {day: 'numeric', month: 'short'});
};

const fmtDateTime = (iso) => {
    if (!iso) return '—';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const genId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const storageGet = async (key) => {
    try {
        if (window.storage) {
            const res = await window.storage.get(key, false);
            return res?.value ? JSON.parse(res.value) : null;
        }
    } catch (error) {
        console.warn('Config storage read failed', error);
    }
    try {
        const raw = window.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch (error) {
        console.warn('Local config read failed', error);
        return null;
    }
};

const storageSet = async (key, value) => {
    try {
        if (window.storage) {
            await window.storage.set(key, JSON.stringify(value), false);
            return;
        }
    } catch (error) {
        console.warn('Config storage save failed', error);
    }
    try {
        window.localStorage?.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.warn('Local config save failed', error);
    }
};

const textValue = (value) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(', ');
    if (typeof value === 'object') {
        const parsed = value.parsed && typeof value.parsed === 'object' ? value.parsed : {};
        return (
            textValue(value.default) ||
            textValue(value.short) ||
            textValue(value.linkedinText) ||
            textValue(value.text) ||
            textValue(value.name) ||
            textValue(value.title) ||
            textValue(value.companyName) ||
            textValue(parsed.text) ||
            [parsed.city || value.city, parsed.state || value.state, parsed.country || value.country].filter(Boolean).join(', ')
        );
    }
    return '';
};

const cleanProcess = (process) => ({
    id: process.id || genId(),
    title: textValue(process.title),
    companyName: textValue(process.companyName),
  role: normalizeTargetRole(textValue(process.role)),
    recruiterName: textValue(process.recruiterName),
  recruiterTitle: cleanScraperText(textValue(process.recruiterTitle)),
    recruiterLinkedinUrl: textValue(process.recruiterLinkedinUrl),
    recruiterEmail: textValue(process.recruiterEmail),
    sourceType: textValue(process.sourceType) || 'manual',
    sourceUrl: textValue(process.sourceUrl),
    sourceRawText: textValue(process.sourceRawText),
    hiringStage: process.hiringStage || 'application',
    workState: process.workState || 'active',
    statusReason: textValue(process.statusReason),
    statusNote: textValue(process.statusNote),
    blockerReason: textValue(process.blockerReason),
    blockerNote: textValue(process.blockerNote),
    blockedAt: textValue(process.blockedAt),
    blockerReviewDate: normalizeDateOnly(process.blockerReviewDate),
    nextActionType: process.nextActionType || 'follow_up',
    nextActionDate: normalizeDateOnly(process.nextActionDate) || todayISO(),
    nextActionTime: textValue(process.nextActionTime),
    nextActionNote: textValue(process.nextActionNote),
    salary: textValue(process.salary),
    location: textValue(process.location),
    calendarEventId: textValue(process.calendarEventId),
    createdAt: process.createdAt || new Date().toISOString(),
    updatedAt: resolveUpdatedAt(process.updatedAt, new Date().toISOString()),
    lastEventAt: process.lastEventAt || '',
});

const emptyProcess = () =>
    cleanProcess({
        title: '',
        hiringStage: 'application',
        workState: 'active',
        nextActionType: 'follow_up',
        nextActionDate: todayISO(),
    });

const createEvent = (process, type, note = '', patch = {}) => ({
    id: genId(),
    processId: process.id,
    type,
    occurredAt: new Date().toISOString(),
    title: EVENT_TYPES[type]?.label || type,
    note,
    hiringStage: patch.hiringStage || process.hiringStage,
    workState: patch.workState || process.workState,
    statusReason: patch.statusReason ?? process.statusReason ?? '',
    blockerReason: patch.eventBlockerReason ?? patch.blockerReason ?? process.blockerReason ?? '',
    sourceType: patch.sourceType || process.sourceType || '',
    sourceUrl: patch.sourceUrl || process.sourceUrl || '',
    calendarEventId: patch.calendarEventId || process.calendarEventId || '',
});

const getFilteredStageItems = (items, filter) => (filter && filter !== 'all' ? items.filter((process) => process.workState === filter) : items);

const getVisiblePreviewItems = (items, limit = STAGE_PREVIEW_LIMIT) => items.slice(0, limit);

const getStageFilterOptions = (items) => {
    const counts = new Map();
    items.forEach((process) => {
        counts.set(process.workState, (counts.get(process.workState) || 0) + 1);
    });
    const ordered = WORK_STATE_FILTER_ORDER.filter((state) => counts.has(state));
    const extras = [...counts.keys()].filter((state) => !WORK_STATE_FILTER_ORDER.includes(state)).sort();
    return [
        {key: 'all', label: 'Все', count: items.length},
        ...[...ordered, ...extras].map((state) => ({
            key: state,
            label: WORK_STATES[state]?.label || state,
            count: counts.get(state) || 0,
        })),
    ];
};

const isCoarsePointer = () =>
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;

const daysBetween = (fromIso, toIso = todayISO()) => {
    const from = safeDate(fromIso);
    const to = safeDate(toIso);
    if (!from || !to) return 0;
    return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86400000));
};

const getLastActivityDate = (process, eventsByProcess) => {
    const events = eventsByProcess.get(process.id) || [];
    return normalizeDateOnly(events[0]?.occurredAt || process.lastEventAt || process.updatedAt || process.createdAt);
};

const countBy = (items, getKey) =>
    items.reduce((map, item) => {
        const key = getKey(item) || 'other';
        map.set(key, (map.get(key) || 0) + 1);
        return map;
    }, new Map());

const getRecentActivityBuckets = (events, days = 14) => {
    const today = todayISO();
    const counts = countBy(events, (event) => normalizeDateOnly(event.occurredAt));
    return Array.from({length: days}, (_, index) => {
        const date = addDays(today, index - days + 1);
        return {date, count: counts.get(date) || 0};
    });
};

function callAppsScript(config, payload) {
    if (!config.apiUrl) {
        throw new Error('Добавь Apps Script Web App URL в настройках.');
    }

    return fetch(config.apiUrl, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify({...payload, sharedSecret: config.sharedSecret || ''}),
    }).then(async (response) => {
        const text = await response.text();
        const data = text ? JSON.parse(text) : {};
        if (!response.ok || data.ok === false) {
            throw new Error(data.error || `Apps Script error ${response.status}`);
        }
        return data;
    });
}

export default function RecruitingPipelineTracker() {
    const [config, setConfig] = useState({apiUrl: '', sharedSecret: ''});
    const [loaded, setLoaded] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [outboxLoaded, setOutboxLoaded] = useState(false);
    const [pendingWrites, setPendingWrites] = useState([]);
    const [calendarSyncing, setCalendarSyncing] = useState({});
    const [view, setView] = useState('today');
    const [processes, setProcesses] = useState([]);
    const [events, setEvents] = useState([]);
    const [draft, setDraft] = useState(null);
    const [selectedId, setSelectedId] = useState(null);
    const [actionRequest, setActionRequest] = useState({actionId: '', requestId: 0});
    const [isWideWorkspace, setIsWideWorkspace] = useState(
        () => window.matchMedia(PROCESS_WORKSPACE_QUERY).matches,
    );
    const [toast, setToast] = useState('');
    const [theme, setTheme] = useState(
        () => document.documentElement.getAttribute('data-theme') || 'dark',
    );
    const [importState, setImportState] = useState({
        sourceType: 'linkedin',
        url: '',
        rawText: '',
        loading: false,
        result: null,
        diagnostic: null,
        warnings: [],
    });
    const configRef = useRef(config);
    const pendingWritesRef = useRef(pendingWrites);
    const flushInFlightRef = useRef(false);
    const selectedIdRef = useRef(selectedId);
    const listScrollTopRef = useRef(0);

    useEffect(() => {
        configRef.current = config;
    }, [config]);

    useEffect(() => {
        pendingWritesRef.current = pendingWrites;
    }, [pendingWrites]);

    useEffect(() => {
        selectedIdRef.current = selectedId;
    }, [selectedId]);

    useEffect(() => {
        const query = window.matchMedia(PROCESS_WORKSPACE_QUERY);
        const handleChange = (event) => setIsWideWorkspace(event.matches);
        setIsWideWorkspace(query.matches);
        query.addEventListener('change', handleChange);
        return () => query.removeEventListener('change', handleChange);
    }, []);

    const restoreListScroll = useCallback(() => {
        window.requestAnimationFrame(() => window.scrollTo({top: listScrollTopRef.current, behavior: 'auto'}));
    }, []);

    const closeProcess = useCallback(() => {
        setSelectedId(null);
        setActionRequest((current) => ({...current, actionId: ''}));
        restoreListScroll();
    }, [restoreListScroll]);

    useEffect(() => {
        const handlePopState = () => {
            if (!selectedIdRef.current) return;
            setSelectedId(null);
            setActionRequest((current) => ({...current, actionId: ''}));
            restoreListScroll();
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [restoreListScroll]);

    const openProcess = useCallback((processId, actionId = '') => {
        if (!processId) return;
        listScrollTopRef.current = window.scrollY;
        if (!isWideWorkspace && selectedIdRef.current !== processId) {
            window.history.pushState(createProcessHistoryState(processId), '');
        }
        setActionRequest((current) => createProcessActionRequest(actionId, current.requestId));
        setSelectedId(processId);
    }, [isWideWorkspace]);

    const backFromProcess = useCallback(() => {
        if (!isWideWorkspace && getBackNavigationMode(window.history.state, selectedIdRef.current) === 'history') {
            window.history.back();
            return;
        }
        closeProcess();
    }, [closeProcess, isWideWorkspace]);

    const changeView = useCallback((nextView) => {
        if (!isWideWorkspace && getBackNavigationMode(window.history.state, selectedIdRef.current) === 'history') {
            window.history.replaceState(null, '', window.location.href);
        }
        setSelectedId(null);
        setActionRequest((current) => ({...current, actionId: ''}));
        setView(nextView);
    }, [isWideWorkspace]);

    const selected = useMemo(
        () => processes.find((process) => process.id === selectedId) || null,
        [processes, selectedId]
    );

    useEffect(() => {
        if (selectedId && loaded && !selected) {
            setSelectedId(null);
            setActionRequest((current) => ({...current, actionId: ''}));
        }
    }, [loaded, selected, selectedId]);

    const eventsByProcess = useMemo(() => {
        const map = new Map();
        events.forEach((event) => {
            const current = map.get(event.processId) || [];
            current.push(event);
            map.set(event.processId, current);
        });
        map.forEach((items) => items.sort((a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || '')));
        return map;
    }, [events]);

    const stats = useMemo(() => {
        const active = processes.filter((process) => ACTIVE_WORK_STATES.includes(process.workState)).length;
        const action = processes.filter((process) => process.workState === 'action_required').length;
        const waiting = processes.filter((process) => process.workState === 'waiting').length;
        const offers = processes.filter((process) => process.workState.startsWith('offer')).length;
        const blocked = processes.filter((process) => ['active', 'waiting', 'action_required', 'offer_received'].includes(process.workState) && isProcessBlocked(process)).length;
        return {active, action, waiting, offers, blocked};
    }, [processes]);

    const todayWork = useMemo(() => partitionTodayItems(processes, todayISO()), [processes]);
    const todayItems = todayWork.due;
    const blockedItems = todayWork.blocked;
    const failedPendingWrites = useMemo(() => pendingWrites.filter((mutation) => mutation.lastError), [pendingWrites]);
    const getSyncStatus = useCallback(
        (processId) => getProcessSyncStatus(pendingWrites, processId),
        [pendingWrites],
    );

    const showToast = useCallback((message) => {
        setToast(message);
        window.setTimeout(() => setToast(''), 2600);
    }, []);

    const toggleTheme = () => {
        setTheme((current) => applyTheme(getNextTheme(current)));
    };

    const applyPendingWritesLocally = useCallback((queue) => {
        const writes = Array.isArray(queue) ? queue : [];
        if (!writes.length) return;
        setProcesses((current) => applyPendingWritesToSnapshot({
            processes: current,
            events: [],
            pendingWrites: writes,
        }).processes);
        setEvents((current) => applyPendingWritesToSnapshot({
            processes: [],
            events: current,
            pendingWrites: writes,
        }).events);
    }, []);

    useEffect(() => {
        (async () => {
            const saved = await storageGet(PENDING_WRITES_KEY);
            const queue = Array.isArray(saved) ? saved : [];
            setPendingWrites(queue);
            pendingWritesRef.current = queue;
            applyPendingWritesLocally(queue);
            setOutboxLoaded(true);
        })();
    }, [applyPendingWritesLocally]);

    useEffect(() => {
        if (!outboxLoaded) return;
        storageSet(PENDING_WRITES_KEY, pendingWrites);
    }, [outboxLoaded, pendingWrites]);

    const loadFromApi = useCallback(
        async (targetConfig) => {
            if (!targetConfig.apiUrl) return;
            setLoading(true);
            try {
                const data = await callAppsScript(targetConfig, {action: 'listProcesses'});
                const snapshot = applyPendingWritesToSnapshot({
                    processes: (data.processes || []).map(cleanProcess),
                    events: data.events || [],
                    pendingWrites: pendingWritesRef.current,
                });
                setProcesses(snapshot.processes);
                setEvents(snapshot.events);
            } catch (error) {
                showToast(error.message);
            } finally {
                setLoading(false);
            }
        },
        [showToast]
    );

    useEffect(() => {
        (async () => {
            const saved = await storageGet(CONFIG_KEY);
            const nextConfig = saved || {apiUrl: '', sharedSecret: ''};
            setConfig(nextConfig);
            setLoaded(true);
            if (nextConfig.apiUrl) {
                await loadFromApi(nextConfig);
            }
        })();
    }, [loadFromApi]);

    const reload = async (overrideConfig = config) => {
        await loadFromApi(overrideConfig);
    };

    const saveConfig = async (nextConfig) => {
        const trimmed = {
            apiUrl: nextConfig.apiUrl.trim(),
            sharedSecret: nextConfig.sharedSecret.trim(),
        };
        setConfig(trimmed);
        await storageSet(CONFIG_KEY, trimmed);
        showToast('Настройки сохранены');
        if (trimmed.apiUrl) await reload(trimmed);
    };

    const enqueueSaveProcess = useCallback(({process, event = null, calendarAfterSave = false}) => {
        const mutation = createSaveProcessMutation({
            process,
            event,
            calendarAfterSave,
        });
        setPendingWrites((current) => [...current, mutation]);
        return mutation;
    }, []);

    const persistProcess = async (process, event = null, options = {}) => {
        setSaving(true);
        try {
            const cleaned = cleanProcess(process);
            const normalizedEvent = event
                ? {
                    ...event,
                    processId: cleaned.id,
                    hiringStage: event.hiringStage || cleaned.hiringStage,
                    workState: event.workState || cleaned.workState,
                }
                : null;
            setProcesses((prev) => upsertProcessInList(prev, cleaned));
            if (normalizedEvent) setEvents((prev) => upsertEventInList(prev, normalizedEvent));
            setDraft(null);
            enqueueSaveProcess({
                process: cleaned,
                event: normalizedEvent,
                calendarAfterSave: options.calendarAfterSave,
            });
            showToast('Сохранено локально, синхронизирую Google Sheet...');
            return cleaned;
        } catch (error) {
            showToast(error.message);
            return null;
        } finally {
            setSaving(false);
        }
    };

    const saveDraft = async () => {
        if (!draft?.title?.trim() && !draft?.companyName?.trim()) {
            showToast('Нужно хотя бы название роли или компании');
            return;
        }
        if (draft.workState === 'paused' || draft.workState === 'lost') {
            const action = draft.workState === 'paused' ? 'pause' : 'lost';
            const errors = validateStateAction({action, reason: draft.statusReason, note: draft.statusNote});
            if (Object.keys(errors).length) {
                showToast(errors.reason || errors.note);
                return;
            }
        }
        const isNew = !processes.some((process) => process.id === draft.id);
        const process = cleanProcess(draft);
        const pendingEvent = draft.pendingEvent
            ? {
                ...draft.pendingEvent,
                processId: process.id,
                hiringStage: process.hiringStage,
                workState: process.workState
            }
            : null;
        const event = isNew ? pendingEvent || createEvent(process, 'created', 'Создана карточка hiring process') : null;
        await persistProcess(process, event);
    };

    const appendEvent = async (process, type, note, patch = {}, options = {}) => {
        const nextProcess = cleanProcess({
            ...process,
            ...patch,
            lastEventAt: new Date().toISOString(),
        });
        const event = createEvent(process, type, note, patch);
        return await persistProcess(nextProcess, event, options);
    };

    const runProcessAction = async (process, actionId, payload = {}) => {
        const command = buildProcessActionCommand({
            process,
            actionId,
            payload,
            today: todayISO(),
        });
        if (!command.ok) return command;
        const savedProcess = await appendEvent(
            process,
            command.eventType,
            command.note,
            command.patch,
            command.options,
        );
        return savedProcess
            ? {ok: true, process: savedProcess}
            : {ok: false, errors: {save: 'Не удалось сохранить действие.'}};
    };

    const importSource = async () => {
        setImportState((state) => ({...state, loading: true, result: null, diagnostic: null, warnings: []}));
        try {
            const data = await callAppsScript(config, {
                action: 'importSource',
                sourceType: importState.sourceType,
                url: importState.url.trim(),
                rawText: importState.rawText.trim(),
            });
            const processDraft = cleanProcess(data.processDraft || {});
            setImportState((state) => ({
                ...state,
                loading: false,
                result: {processDraft, eventDraft: data.eventDraft || null, confidence: data.confidence || 'low'},
                diagnostic: data.diagnosticSummary ? normalizeDiagnostic(data.diagnosticSummary) : null,
                warnings: data.warnings || [],
            }));
            // Review-only import metadata is intentionally excluded by the cleanProcess whitelist before persistence.
            setDraft({
                ...processDraft,
                pendingEvent: data.eventDraft || null,
                importMeta: {
                    confidence: data.confidence || 'low',
                    fieldWarnings: data.fieldWarnings || {},
                },
            });
            changeView('today');
            showToast('Черновик импорта готов');
        } catch (error) {
            const fallback = cleanProcess({
                title: importState.sourceType === 'djinni' ? 'Djinni opportunity' : 'LinkedIn contact',
                sourceType: importState.sourceType,
                sourceUrl: importState.url.trim(),
                sourceRawText: importState.rawText.trim(),
                nextActionNote: 'Проверить импорт и заполнить недостающие поля',
                workState: 'action_required',
            });
            setDraft(fallback);
            setImportState((state) => ({
                ...state,
                loading: false,
                result: null,
                warnings: [error.message, 'Открыт ручной fallback-черновик.'],
            }));
        }
    };

    const syncCalendar = useCallback(async (process, options = {}) => {
        setCalendarSyncing((current) => ({...current, [process.id]: true}));
        try {
            const data = await callAppsScript(configRef.current, {
                action: 'syncCalendar',
                processId: process.id,
                process: cleanProcess(process)
            });
            if (data.process) {
                const cleaned = cleanProcess(data.process);
                setProcesses((prev) => upsertProcessInList(prev, cleaned));
            }
            if (data.event) setEvents((prev) => upsertEventInList(prev, data.event));
            if (options.background) return;
            showToast('Calendar синхронизирован');
        } catch (error) {
            showToast(error.message);
        } finally {
            setCalendarSyncing((current) => {
                const next = {...current};
                delete next[process.id];
                return next;
            });
        }
    }, [showToast]);

    const flushNextPendingWrite = useCallback(async () => {
        if (!outboxLoaded || flushInFlightRef.current || !configRef.current.apiUrl) return;
        const mutation = getFirstFlushableWrite(pendingWritesRef.current);
        if (!mutation) return;

        flushInFlightRef.current = true;
        try {
            const data = await callAppsScript(configRef.current, {
                action: 'saveProcess',
                process: mutation.process,
                event: mutation.event || null,
            });
            const currentQueue = pendingWritesRef.current;
            const hasNewerWrite = hasNewerPendingProcessWrite(currentQueue, mutation);
            const calendarProcess = data.process ? cleanProcess(data.process) : mutation.process;

            if (data.process && !hasNewerWrite) {
                setProcesses((prev) => upsertProcessInList(prev, calendarProcess));
            }
            if (data.event) setEvents((prev) => upsertEventInList(prev, data.event));
            setPendingWrites((current) => removePendingWrite(current, mutation.id));
            if (mutation.calendarAfterSave && !hasNewerWrite) {
                void syncCalendar(calendarProcess, {background: true});
            }
        } catch (error) {
            setPendingWrites((current) => markPendingWriteFailed(current, mutation.id, error.message));
            showToast(`Google Sheet sync failed: ${error.message}`);
        } finally {
            flushInFlightRef.current = false;
        }
    }, [outboxLoaded, showToast, syncCalendar]);

    useEffect(() => {
        if (!outboxLoaded || pendingWrites.length === 0) return;
        void flushNextPendingWrite();
    }, [config.apiUrl, flushNextPendingWrite, outboxLoaded, pendingWrites]);

    const retryPendingSync = useCallback((mutationId) => {
        setPendingWrites((current) => retryPendingWrite(current, mutationId));
        showToast('Retrying Google Sheet sync...');
    }, [showToast]);

    const retryProcessSync = useCallback((processId) => {
        const failed = pendingWritesRef.current.find((mutation) => mutation.process?.id === processId && mutation.lastError);
        if (failed) retryPendingSync(failed.id);
    }, [retryPendingSync]);

    if (!loaded) {
        return (
            <Shell>
                <EmptyState icon={Loader2} title="Загрузка..." text="Поднимаю настройки треккера." spin/>
            </Shell>
        );
    }

    return (
        <Shell>
            <Header stats={stats} loading={loading} onReload={() => reload()} theme={theme} onToggleTheme={toggleTheme}/>

            {!config.apiUrl && (
                <Notice
                    tone="warning"
                    title="Нужен Apps Script Web App URL"
                    text="Google Sheet будет базой данных. Добавь URL в настройках, после деплоя backend скрипта."
                    actionLabel="Открыть настройки"
                    onAction={() => changeView('settings')}
                />
            )}

            {failedPendingWrites.length > 0 && (
                <Notice
                    tone="warning"
                    title="Google Sheet sync failed"
                    text={`${failedPendingWrites.length} local change(s) are safe in this browser and waiting for retry.`}
                    actionLabel="Retry sync"
                    onAction={() => retryPendingSync(failedPendingWrites[0].id)}
                />
            )}

            <Nav view={view} onChangeView={changeView}/>

            <div className="process-workspace" data-detail-open={selected ? 'true' : undefined}>
                <main className="process-workspace__list app-main px-4 pb-28 sm:px-6">
                    {view === 'today' && (
                        <TodayView
                            items={todayItems}
                            blockedItems={blockedItems}
                            processes={processes}
                            eventsByProcess={eventsByProcess}
                            selectedId={selectedId}
                            today={todayISO()}
                            onOpen={openProcess}
                            onAction={runProcessAction}
                            onEdit={setDraft}
                            onSyncCalendar={syncCalendar}
                            onRetrySync={retryProcessSync}
                            onAdd={() => setDraft(emptyProcess())}
                            getSyncStatus={getSyncStatus}
                        />
                    )}
                    {view === 'funnel' && (
                        <FunnelView
                            processes={processes}
                            eventsByProcess={eventsByProcess}
                            selectedId={selectedId}
                            today={todayISO()}
                            onOpen={openProcess}
                            onAction={runProcessAction}
                            onEdit={setDraft}
                            onSyncCalendar={syncCalendar}
                            onRetrySync={retryProcessSync}
                            onAdd={() => setDraft(emptyProcess())}
                            getSyncStatus={getSyncStatus}
                        />
                    )}
                    {view === 'stats' && (
                        <StatsView
                            processes={processes}
                            events={events}
                            eventsByProcess={eventsByProcess}
                            todayItems={todayItems}
                            onOpen={openProcess}
                            onAdd={() => setDraft(emptyProcess())}
                            getSyncStatus={getSyncStatus}
                        />
                    )}
                    {view === 'import' && (
                        <ImportView
                            state={importState}
                            setState={setImportState}
                            onImport={importSource}
                            disabled={!config.apiUrl}
                        />
                    )}
                    {view === 'settings' && (
                        <SettingsView
                            config={config}
                            onSave={saveConfig}
                            loading={loading}
                            onRetry={(diagnostic) => {
                                setImportState((current) => ({
                                    ...current,
                                    sourceType: diagnostic.sourceType || 'linkedin',
                                    url: diagnostic.sourceUrl || '',
                                    rawText: '',
                                }));
                                changeView('import');
                            }}
                        />
                    )}
                </main>

                {selected && (
                    <ProcessWorkspaceDetail
                        key={selected.id}
                        process={selected}
                        events={eventsByProcess.get(selected.id) || []}
                        actionId={actionRequest.actionId}
                        actionRequestId={actionRequest.requestId}
                        today={todayISO()}
                        stageLabels={HIRING_STAGE_LABELS}
                        stateLabels={WORK_STATE_LABELS}
                        eventLabels={EVENT_LABELS}
                        nextActionLabel={selected.nextActionNote || NEXT_ACTION_TYPES[selected.nextActionType]}
                        syncStatus={getSyncStatus(selected.id)}
                        calendarSyncing={Boolean(calendarSyncing[selected.id])}
                        onBack={backFromProcess}
                        onEdit={setDraft}
                        onAction={runProcessAction}
                        onSyncCalendar={syncCalendar}
                        onRetrySync={() => retryProcessSync(selected.id)}
                    />
                )}
            </div>

            {view !== 'settings' && !selected && (
                <button
                    onClick={() => setDraft(emptyProcess())}
                    className="fab fixed bottom-5 right-5 flex items-center justify-center shadow-lg"
                    style={{width: 52, height: 52, background: 'var(--color-warning)', color: 'var(--color-text-inverted)', borderRadius: 6}}
                    title="Добавить hiring process"
                >
                    <Plus size={23}/>
                </button>
            )}

            {draft && (
                <ProcessForm
                    draft={draft}
                    setDraft={setDraft}
                    saving={saving}
                    onClose={() => setDraft(null)}
                    onSave={saveDraft}
                />
            )}

            {toast && (
                <div
                    className="toast fixed bottom-5 left-1/2 -translate-x-1/2 px-4 py-2 font-mono text-xs"
                    style={{zIndex: 80}}
                >
                    {toast}
                </div>
            )}
        </Shell>
    );
}

function Shell({children}) {
    return (
        <div className="app-shell">{children}</div>
    );
}

function Header({stats, loading, onReload, theme, onToggleTheme}) {
    return (
        <header className="app-header px-4 pt-5 pb-4 sm:px-6" style={{borderBottom: '1px solid var(--color-border)'}}>
            <div className="app-header-bar flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="app-title font-display text-2xl font-semibold">Recruiting Pipeline</h1>
                    <p className="font-mono mt-1 text-xs" style={{color: 'var(--color-text-muted)'}}>
                        {stats.active} активных · {stats.blocked} блокеров · {stats.action} требуют действия
                        · {stats.waiting} ждут · {stats.offers} офферов
                    </p>
                </div>
                <div className="app-header-actions flex items-center gap-2">
                    <button
                        type="button"
                        className="icon-button header-theme-toggle"
                        onClick={onToggleTheme}
                        aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
                        title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
                    >
                        {theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}
                    </button>
                    <button
                        type="button"
                        onClick={onReload}
                        className="header-sync flex items-center gap-2 px-3 py-2 font-mono text-xs"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''}/>
                        Sync
                    </button>
                </div>
            </div>
        </header>
    );
}

function Nav({view, onChangeView}) {
    const items = [
        ['today', 'Дела', Clock],
        ['funnel', 'Воронка', Briefcase],
        ['stats', 'Статистика', BarChart3],
        ['import', 'Импорт', Sparkles],
        ['settings', 'API', Settings],
    ];
    return (
        <nav className="app-tabs flex gap-1 px-4 pt-4 sm:px-6">
            {items.map(([key, label, Icon]) => (
                <button
                    key={key}
                    onClick={() => onChangeView(key)}
                    className="flex items-center gap-1.5 px-3 py-2 font-mono text-xs"
                    style={{
                        color: view === key ? 'var(--color-text-inverted)' : 'var(--color-text-muted)',
                        background: view === key ? 'var(--color-text)' : 'transparent',
                        border: '1px solid ' + (view === key ? 'var(--color-text)' : 'var(--color-border)'),
                        borderRadius: 5,
                    }}
                >
                    <Icon size={14}/>
                    {label}
                </button>
            ))}
        </nav>
    );
}

function Notice({tone, title, text, actionLabel, onAction}) {
    const color = tone === 'warning' ? 'var(--color-warning)' : 'var(--color-link)';
    return (
        <div className="mx-4 mt-4 p-3 sm:mx-6" style={{border: `1px solid ${color}`, background: 'var(--color-surface)'}}>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <div className="font-mono text-xs font-semibold" style={{color}}>
                        {title}
                    </div>
                    <p className="font-mono mt-1 text-xs" style={{color: 'var(--color-text-secondary)'}}>
                        {text}
                    </p>
                </div>
                {actionLabel && (
                    <button onClick={onAction} className="px-2 py-1 font-mono text-xs"
                            style={{color, border: `1px solid ${color}`}}>
                        {actionLabel}
                    </button>
                )}
            </div>
        </div>
    );
}

function TodayView({
                       items,
                       blockedItems,
                       processes,
                       eventsByProcess,
                       selectedId,
                       today,
                       onOpen,
                       onAction,
                       onEdit,
                       onSyncCalendar,
                       onRetrySync,
                       onAdd,
                       getSyncStatus,
                   }) {
    const riskItems = processes
        .filter((process) => process.workState === 'paused' || process.workState === 'lost')
        .slice(0, 5);

    if (processes.length === 0) {
        return (
            <EmptyState
                icon={Inbox}
                title="Пока нет hiring processes"
                text="Создай процесс вручную или импортируй LinkedIn/Djinni источник."
                actionLabel="Создать процесс"
                onAction={onAdd}
            />
        );
    }

    return (
        <div className="pt-4">
            <SectionTitle title="Блокеры" count={blockedItems.length} color="var(--color-warning)"/>
            {blockedItems.length === 0 ? (
                <InlineEmpty text="Нет препятствий, которые мешают следующему действию."/>
            ) : (
                <div className="blocker-list">
                    {blockedItems.map((process) => (
                        <ProcessListItem
                            key={process.id}
                            process={process}
                            lastEvent={(eventsByProcess.get(process.id) || [])[0]}
                            selected={selectedId === process.id}
                            syncStatus={getSyncStatus(process.id)}
                            variant="blocker"
                            stageLabel={HIRING_STAGES[process.hiringStage]?.short || process.hiringStage}
                            stateLabel={WORK_STATES[process.workState]?.label || process.workState}
                            nextActionLabel={process.nextActionNote || NEXT_ACTION_TYPES[process.nextActionType]}
                            today={today}
                            onOpen={onOpen}
                            onAction={onAction}
                            onEdit={onEdit}
                            onSyncCalendar={onSyncCalendar}
                            onRetrySync={() => onRetrySync(process.id)}
                        />
                    ))}
                </div>
            )}

            <SectionTitle title="Сегодня и просрочено" count={items.length} color="var(--color-warning)"/>
            {items.length === 0 ? (
                <InlineEmpty text="На сегодня нет обязательных действий."/>
            ) : (
                <div>
                    {items.map((process) => (
                        <ProcessListItem
                            key={process.id}
                            process={process}
                            lastEvent={(eventsByProcess.get(process.id) || [])[0]}
                            selected={selectedId === process.id}
                            onOpen={onOpen}
                            syncStatus={getSyncStatus(process.id)}
                            variant="due"
                            stageLabel={HIRING_STAGES[process.hiringStage]?.short || process.hiringStage}
                            stateLabel={WORK_STATES[process.workState]?.label || process.workState}
                            nextActionLabel={process.nextActionNote || NEXT_ACTION_TYPES[process.nextActionType]}
                            today={today}
                            onAction={onAction}
                            onEdit={onEdit}
                            onSyncCalendar={onSyncCalendar}
                            onRetrySync={() => onRetrySync(process.id)}
                        />
                    ))}
                </div>
            )}

            <SectionTitle title="Риски и паузы" count={riskItems.length} color="var(--color-danger)"/>
            {riskItems.length === 0 ? (
                <InlineEmpty text="Нет процессов на паузе или в отвале."/>
            ) : (
                riskItems.map((process) => (
                    <ProcessListItem
                        key={process.id}
                        process={process}
                        lastEvent={(eventsByProcess.get(process.id) || [])[0]}
                        selected={selectedId === process.id}
                        onOpen={onOpen}
                        syncStatus={getSyncStatus(process.id)}
                        variant="risk"
                        stageLabel={HIRING_STAGES[process.hiringStage]?.short || process.hiringStage}
                        stateLabel={WORK_STATES[process.workState]?.label || process.workState}
                        nextActionLabel={process.nextActionNote || NEXT_ACTION_TYPES[process.nextActionType]}
                        today={today}
                        onAction={onAction}
                        onEdit={onEdit}
                        onSyncCalendar={onSyncCalendar}
                        onRetrySync={() => onRetrySync(process.id)}
                    />
                ))
            )}
        </div>
    );
}

function ProcessIdentity({process}) {
    const stage = HIRING_STAGES[process.hiringStage] || HIRING_STAGES.application;
    return (
        <div className="process-identity min-w-0">
            <div className="flex items-center gap-2">
                <span aria-hidden="true" style={{width: 7, height: 7, background: stage.color, display: 'inline-block', flexShrink: 0}}/>
                <span className="truncate font-mono text-sm">
                    {process.title || process.role || process.companyName || 'Без названия'}
                </span>
            </div>
            <div className="process-identity-context mt-0.5 pl-4 font-mono text-xs" style={{color: 'var(--color-text-muted)'}}>
                <span>{process.companyName || 'Компания не указана'}</span>
                <span aria-hidden="true">·</span>
                <span>{stage.short}</span>
            </div>
            {process.recruiterName && (
                <div className="process-identity-recruiter mt-1 pl-4 font-mono text-xs">
                    <UserRound size={12}/><span>{process.recruiterName}</span>
                </div>
            )}
        </div>
    );
}

function StatsView({processes, events, eventsByProcess, todayItems, onOpen, onAdd}) {
    if (processes.length === 0) {
        return (
            <EmptyState
                icon={BarChart3}
                title="Статистика пустая"
                text="Добавь несколько процессов, и тут появятся срезы по воронке, состояниям и активности."
                actionLabel="Добавить процесс"
                onAction={onAdd}
            />
        );
    }

    const total = processes.length;
    const activeItems = processes.filter((process) => ACTIVE_WORK_STATES.includes(process.workState));
    const lostItems = processes.filter((process) => process.workState === 'lost');
    const pausedItems = processes.filter((process) => process.workState === 'paused');
    const blockedItems = processes.filter((process) => ['active', 'waiting', 'action_required', 'offer_received'].includes(process.workState) && isProcessBlocked(process));
    const offerItems = processes.filter((process) => process.workState.startsWith('offer'));
    const acceptedOffers = processes.filter((process) => process.workState === 'offer_accepted').length;
    const overdueItems = todayItems.filter((process) => normalizeDateOnly(process.nextActionDate) < todayISO());
    const recentActivity = getRecentActivityBuckets(events);
    const maxActivity = Math.max(1, ...recentActivity.map((item) => item.count));

    const stageRows = HIRING_STAGE_ORDER.map((stageKey) => {
        const count = processes.filter((process) => process.hiringStage === stageKey).length;
        const active = processes.filter(
            (process) => process.hiringStage === stageKey && ACTIVE_WORK_STATES.includes(process.workState)
        ).length;
        return {
            key: stageKey,
            label: HIRING_STAGES[stageKey].label,
            count,
            active,
            color: HIRING_STAGES[stageKey].color
        };
    });
    const agingRows = HIRING_STAGE_ORDER.map((stageKey) => {
        const stageItems = activeItems.filter((process) => process.hiringStage === stageKey);
        const idleDays = stageItems.map((process) => daysBetween(getLastActivityDate(process, eventsByProcess) || process.createdAt));
        const totalIdle = idleDays.reduce((sum, value) => sum + value, 0);
        const avgDays = idleDays.length ? Math.round(totalIdle / idleDays.length) : 0;
        const maxDays = idleDays.length ? Math.max(...idleDays) : 0;
        return {
            key: stageKey,
            label: HIRING_STAGES[stageKey].label,
            count: stageItems.length,
            avgDays,
            maxDays,
            color: HIRING_STAGES[stageKey].color,
        };
    });

    const stateCounts = countBy(processes, (process) => process.workState);
    const stateRows = WORK_STATE_FILTER_ORDER.filter((state) => stateCounts.has(state)).map((state) => ({
        key: state,
        label: WORK_STATES[state]?.label || state,
        count: stateCounts.get(state) || 0,
        color: WORK_STATES[state]?.color || 'var(--color-text-muted)',
    }));

    const reasonCounts = countBy(lostItems, (process) => process.statusReason || 'other');
    const reasonRows = [...reasonCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([reason, count]) => ({
            key: reason,
            label: STATUS_REASONS[reason] || reason,
            count,
            color: STATUS_REASON_COLORS[reason] || STATUS_REASON_COLORS.other,
        }));

    const sourceCounts = countBy(processes, (process) => process.sourceType || 'manual');
    const sourceRows = [...sourceCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([source, count]) => ({
            key: source,
            label: SOURCE_TYPES[source] || source,
            count,
            color: source === 'linkedin' ? 'var(--color-link)' : source === 'djinni' ? 'var(--color-stage-screen)' : 'var(--color-text-muted)',
        }));

    const staleItems = activeItems
        .map((process) => {
            const lastActivity = getLastActivityDate(process, eventsByProcess);
            const daysIdle = daysBetween(lastActivity || process.createdAt);
            const actionDate = normalizeDateOnly(process.nextActionDate);
            const overdue = actionDate && actionDate < todayISO();
            return {process, lastActivity, daysIdle, overdue};
        })
        .filter((item) => item.overdue || item.daysIdle >= 7)
        .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.daysIdle - a.daysIdle)
        .slice(0, 5);

    const agingMax = Math.max(1, ...agingRows.map((row) => row.avgDays));

    return (
        <div className="stats-view pt-4">
            <div className="stats-kpi-grid">
                <StatsKpi label="В работе" value={activeItems.length}
                          detail={`${Math.round((activeItems.length / total) * 100)}% пайплайна`} color="var(--color-link)"
                          icon={Activity}/>
                <StatsKpi label="Требуют внимания" value={todayItems.length + blockedItems.length}
                          detail={`${blockedItems.length} блокеров · ${overdueItems.length} просрочено`} color="var(--color-warning)"
                          icon={AlertTriangle}/>
                <StatsKpi label="Офферы" value={offerItems.length} detail={`${acceptedOffers} принято`} color="var(--color-success)"
                          icon={Briefcase}/>
                <StatsKpi label="Пауза / отвал" value={pausedItems.length + lostItems.length}
                          detail={`${lostItems.length} отвалилось`} color="var(--color-danger)" icon={Clock}/>
            </div>

            <div className="stats-layout">
                <section className="stats-panel stats-panel-wide stats-panel-focus">
                    <StatsPanelHeader title="Воронка по этапам" meta={`${total} процессов`}/>
                    <div className="stats-stage-list">
                        {stageRows.map((row) => (
                            <StatsSegmentedStageRow key={row.key} row={row}/>
                        ))}
                    </div>
                </section>

                <section className="stats-panel stats-panel-wide stats-panel-diagnostic">
                    <StatsPanelHeader title="Где застревает пайплайн" meta="средние дни без активности"/>
                    <div className="stats-bars">
                        {agingRows.map((row) => (
                            <StatsBarRow
                                key={row.key}
                                label={row.label}
                                count={row.avgDays}
                                max={agingMax}
                                color={row.color}
                                meta={row.count ? `${row.avgDays} дн. ср · ${row.maxDays} max` : 'нет активных'}
                                tone="quiet"
                            />
                        ))}
                    </div>
                </section>

                <section className="stats-panel stats-panel-composition">
                    <StatsPanelHeader title="Состояния" meta={`${activeItems.length} активных`}/>
                    <StatsCompositionChart rows={stateRows} total={total}/>
                </section>

                <section className="stats-panel">
                    <StatsPanelHeader title="Требуют внимания" meta={staleItems.length}/>
                    {staleItems.length === 0 ? (
                        <InlineEmpty text="Нет зависших или просроченных активных процессов."/>
                    ) : (
                        <div className="stats-watchlist">
                            {staleItems.map(({process, daysIdle, overdue}) => (
                                <button key={process.id} type="button" className="stats-watch-row"
                                        onClick={() => onOpen(process.id)}>
                                    <ProcessIdentity process={process}/>
                                    <span className="font-mono text-xs"
                                          style={{color: overdue ? 'var(--color-danger)' : 'var(--color-text-muted)'}}>
                    {overdue ? 'просрочено' : `${daysIdle} дн.`}
                  </span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                <section className="stats-panel stats-panel-composition">
                    <StatsPanelHeader title="Причины отвалов" meta={lostItems.length}/>
                    {reasonRows.length === 0 ? (
                        <InlineEmpty text="Пока нет процессов в отвале."/>
                    ) : (
                        <StatsCompositionChart rows={reasonRows} total={lostItems.length}/>
                    )}
                </section>

                <section className="stats-panel stats-panel-composition">
                    <StatsPanelHeader title="Источники" meta={sourceRows.length}/>
                    <StatsCompositionChart rows={sourceRows} total={total}/>
                </section>

                <section className="stats-panel stats-panel-wide stats-panel-activity">
                    <StatsPanelHeader title="Активность за 14 дней" meta={`${events.length} событий`}/>
                    <div className="stats-activity-bars" aria-label="Активность за последние 14 дней">
                        {recentActivity.map((item) => (
                            <div key={item.date} className="stats-activity-day"
                                 title={`${fmtDate(item.date)}: ${item.count}`}>
                <span
                    style={{
                        height: item.count ? `${Math.max(8, (item.count / maxActivity) * 100)}%` : '0%',
                        minHeight: item.count ? 8 : 0,
                    }}
                />
                                <small>{fmtDate(item.date).replace('.', '')}</small>
                            </div>
                        ))}
                    </div>
                </section>
            </div>
        </div>
    );
}

function StatsKpi({label, value, detail, color, icon: Icon}) {
    return (
        <div className="stats-kpi" style={{'--stats-color': color}}>
            <div className="stats-kpi-top">
                <span className="font-mono text-xs">{label}</span>
                <Icon size={16}/>
            </div>
            <div className="font-display stats-kpi-value">{value}</div>
            <div className="font-mono stats-kpi-detail">{detail}</div>
        </div>
    );
}

function StatsPanelHeader({title, meta}) {
    return (
        <div className="stats-panel-head">
            <h2 className="font-display text-sm font-semibold">{title}</h2>
            <span className="font-mono text-xs">{meta}</span>
        </div>
    );
}

function StatsSegmentedStageRow({row}) {
    const inactive = Math.max(0, row.count - row.active);
    const hint = `${row.label}: всего ${row.count}, активных ${row.active}, неактивных ${inactive}`;
    const segments = Array.from({length: row.count});

    return (
        <div className="stats-stage-row" title={hint}>
            <div className="stats-stage-row-head">
                <span className="font-mono text-xs">{row.label}</span>
                <span className="font-mono text-xs">
          {row.active}/{row.count} активных
        </span>
            </div>
            <div className="stats-segmented-track" role="img" aria-label={hint}>
                {segments.length === 0 ? (
                    <span className="stats-segment-empty"/>
                ) : (
                    segments.map((_, index) => (
                        <span
                            key={index}
                            className={`stats-segment ${index < row.active ? 'is-active' : 'is-inactive'}`}
                            style={{'--segment-color': row.color}}
                        />
                    ))
                )}
            </div>
        </div>
    );
}

function StatsCompositionChart({rows, total}) {
    const visibleRows = rows.filter((row) => row.count > 0);
    const safeTotal = Math.max(1, total || visibleRows.reduce((sum, row) => sum + row.count, 0));

    if (visibleRows.length === 0) {
        return <InlineEmpty text="Нет данных для среза."/>;
    }

    return (
        <div className="stats-composition">
            <div className="stats-composition-track" role="img" aria-label="Распределение процессов">
                {visibleRows.map((row) => {
                    const width = Math.max(4, (row.count / safeTotal) * 100);
                    return (
                        <span
                            key={row.key}
                            title={`${row.label}: ${row.count}`}
                            style={{width: `${width}%`, '--composition-color': row.color}}
                        />
                    );
                })}
            </div>
            <div className="stats-composition-legend">
                {visibleRows.map((row) => {
                    const percent = Math.round((row.count / safeTotal) * 100);
                    return (
                        <div key={row.key} className="stats-composition-item">
                            <span style={{'--composition-color': row.color}}/>
                            <strong className="font-mono text-xs">{row.label}</strong>
                            <em className="font-mono text-xs">
                                {row.count} · {percent}%
                            </em>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function StatsBarRow({label, count, max, color, meta, tone = 'default'}) {
    const width = count && max ? Math.max(4, Math.round((count / max) * 100)) : 0;
    return (
        <div className={`stats-bar-row ${tone === 'quiet' ? 'is-quiet' : ''}`}>
            <div className="stats-bar-label">
                <span className="font-mono text-xs">{label}</span>
                <span className="font-mono text-xs">{meta || count}</span>
            </div>
            <div className="stats-bar-track" aria-hidden="true">
                <span style={{width: `${width}%`, minWidth: count ? 4 : 0, background: color}}/>
            </div>
        </div>
    );
}

function FunnelView({
                        processes,
                        eventsByProcess,
                        selectedId,
                        today,
                        onOpen,
                        onAction,
                        onEdit,
                        onSyncCalendar,
                        onRetrySync,
                        onAdd,
                        getSyncStatus,
                    }) {
    const [activeGroup, setActiveGroup] = useState('working');
    const [hoveredStageId, setHoveredStageId] = useState(null);
    const [pinnedStageId, setPinnedStageId] = useState(null);
    const [mobileExpandedStageId, setMobileExpandedStageId] = useState(null);
    const [stageFilters, setStageFilters] = useState({});
    const [stageVisibleLimits, setStageVisibleLimits] = useState({});
    const hoverOpenTimerRef = useRef(null);
    const hoverCloseTimerRef = useRef(null);
    const funnelIndex = useMemo(
        () => buildFunnelStageIndex(processes, HIRING_STAGE_ORDER),
        [processes],
    );

    const clearHoverTimers = useCallback(() => {
        window.clearTimeout(hoverOpenTimerRef.current);
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverOpenTimerRef.current = null;
        hoverCloseTimerRef.current = null;
    }, []);

    const resetStageVisibleLimit = useCallback((stageKey) => {
        setStageVisibleLimits((current) => ({...current, [stageKey]: FUNNEL_PAGE_SIZE}));
    }, []);

    const cancelHoverClose = useCallback(() => {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
    }, []);

    const startHoverOpen = useCallback((stageKey) => {
        if (isCoarsePointer()) return;
        clearHoverTimers();
        hoverOpenTimerRef.current = window.setTimeout(() => {
            resetStageVisibleLimit(stageKey);
            setHoveredStageId(stageKey);
            hoverOpenTimerRef.current = null;
        }, 150);
    }, [clearHoverTimers, resetStageVisibleLimit]);

    const scheduleHoverClose = useCallback((stageKey) => {
        if (isCoarsePointer()) return;
        window.clearTimeout(hoverOpenTimerRef.current);
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverOpenTimerRef.current = null;
        hoverCloseTimerRef.current = window.setTimeout(() => {
            resetStageVisibleLimit(stageKey);
            setHoveredStageId((current) => (current === stageKey ? null : current));
            hoverCloseTimerRef.current = null;
        }, 200);
    }, [resetStageVisibleLimit]);

    const focusStage = useCallback((stageKey) => {
        if (isCoarsePointer()) return;
        clearHoverTimers();
        resetStageVisibleLimit(stageKey);
        setHoveredStageId(stageKey);
    }, [clearHoverTimers, resetStageVisibleLimit]);

    useEffect(() => {
        const closeOpenStage = (event) => {
            const target = event.target;
            const element = target?.closest ? target : target?.parentElement;
            if (!element?.closest?.('[data-stage-folder="true"]')) {
                clearHoverTimers();
                setHoveredStageId(null);
                setPinnedStageId(null);
                setMobileExpandedStageId(null);
                setStageVisibleLimits({});
            }
        };

        document.addEventListener('pointerdown', closeOpenStage);
        return () => {
            document.removeEventListener('pointerdown', closeOpenStage);
            clearHoverTimers();
        };
    }, [clearHoverTimers]);

    if (processes.length === 0) {
        return (
            <EmptyState
                icon={Briefcase}
                title="Воронка пустая"
                text="Добавь первую заявку, рекрутера или оффер-процесс."
                actionLabel="Добавить"
                onAction={onAdd}
            />
        );
    }

    const openStageId = mobileExpandedStageId || pinnedStageId || hoveredStageId;
    const activeGroupDefinition = FUNNEL_GROUPS.find((group) => group.key === activeGroup) || FUNNEL_GROUPS[0];

    const selectGroup = (groupKey) => {
        clearHoverTimers();
        setActiveGroup(groupKey);
        setHoveredStageId(null);
        setPinnedStageId(null);
        setMobileExpandedStageId(null);
        setStageFilters({});
        setStageVisibleLimits({});
    };

    return (
        <div className="funnel-view pt-4">
            <div className="funnel-group-toolbar" aria-label="Режим воронки">
                {FUNNEL_GROUPS.map((group) => {
                    const active = activeGroup === group.key;
                    return (
                        <button
                            key={group.key}
                            type="button"
                            className={`funnel-group-button font-mono text-xs ${active ? 'is-active' : ''}`}
                            onClick={() => selectGroup(group.key)}
                            aria-pressed={active}
                        >
                            <span>{group.label}</span>
                            <strong>{funnelIndex.totals[group.key]}</strong>
                        </button>
                    );
                })}
            </div>

            <div className="funnel-grid grid gap-4 xl:grid-cols-2">
                {HIRING_STAGE_ORDER.map((stageKey) => {
                    const stage = HIRING_STAGES[stageKey];
                    const stageBucket = funnelIndex.stages[stageKey];
                    const items = stageBucket[activeGroup];
                    const filter = stageFilters[stageKey] || 'all';
                    const isPinned = pinnedStageId === stageKey;
                    const isOpen = openStageId === stageKey;
                    return (
                        <StageFolder
                            key={`${stageKey}:${activeGroup}`}
                            stageKey={stageKey}
                            stage={stage}
                            groupKey={activeGroup}
                            groupDefinition={activeGroupDefinition}
                            counts={stageBucket.counts}
                            items={items}
                            filter={filter}
                            visibleLimit={stageVisibleLimits[stageKey] || FUNNEL_PAGE_SIZE}
                            isOpen={isOpen}
                            isPinned={isPinned}
                            eventsByProcess={eventsByProcess}
                            selectedId={selectedId}
                            today={today}
                            onOpen={onOpen}
                            onAction={onAction}
                            onEdit={onEdit}
                            onSyncCalendar={onSyncCalendar}
                            onRetrySync={onRetrySync}
                            getSyncStatus={getSyncStatus}
                            onHoverStart={startHoverOpen}
                            onHoverCancel={cancelHoverClose}
                            onHoverEnd={scheduleHoverClose}
                            onFocusStage={focusStage}
                            onToggle={() => {
                                clearHoverTimers();
                                resetStageVisibleLimit(stageKey);
                                setHoveredStageId(null);
                                if (isCoarsePointer()) {
                                    setPinnedStageId(null);
                                    setMobileExpandedStageId((current) => (current === stageKey ? null : stageKey));
                                    return;
                                }
                                setMobileExpandedStageId(null);
                                setPinnedStageId((current) => (current === stageKey ? null : stageKey));
                            }}
                            onFilterChange={(nextFilter) => {
                                resetStageVisibleLimit(stageKey);
                                setStageFilters((current) => ({
                                    ...current,
                                    [stageKey]: nextFilter,
                                }));
                            }}
                            onShowMore={(total) =>
                                setStageVisibleLimits((current) => ({
                                    ...current,
                                    [stageKey]: getNextVisibleCount(
                                        current[stageKey] || FUNNEL_PAGE_SIZE,
                                        total,
                                        FUNNEL_PAGE_SIZE,
                                    ),
                                }))
                            }
                        />
                    );
                })}
            </div>
        </div>
    );
}

function StageFolder({
                         stageKey,
                         stage,
                         groupKey,
                         groupDefinition,
                         counts,
                         items,
                         filter,
                         visibleLimit,
                         isOpen,
                         isPinned,
                         eventsByProcess,
                         selectedId,
                         today,
                         onOpen,
                         onAction,
                         onEdit,
                         onSyncCalendar,
                         onRetrySync,
                         getSyncStatus,
                         onHoverStart,
                         onHoverCancel,
                         onHoverEnd,
                         onFocusStage,
                         onToggle,
                         onFilterChange,
                         onShowMore,
                     }) {
    const filterOptions = getStageFilterOptions(items);
    const selectedFilter = filterOptions.some((option) => option.key === filter) ? filter : 'all';
    const filteredItems = getFilteredStageItems(items, selectedFilter);
    const previewItems = getVisiblePreviewItems(items);
    const hiddenCount = Math.max(items.length - previewItems.length, 0);
    const visibleExpandedItems = filteredItems.slice(0, visibleLimit);
    const remainingCount = Math.max(filteredItems.length - visibleExpandedItems.length, 0);

    return (
        <section
            data-stage-folder="true"
            data-stage-key={stageKey}
            className={`stage-folder min-w-0 ${isOpen ? 'is-open' : ''} ${isPinned ? 'is-pinned' : ''}`}
            style={{'--stage-color': stage.color}}
            onMouseEnter={onHoverCancel}
            onMouseLeave={() => onHoverEnd(stageKey)}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    onHoverEnd(stageKey);
                }
            }}
        >
            <button
                type="button"
                className="stage-folder-head"
                onClick={onToggle}
                onMouseEnter={() => onHoverStart(stageKey)}
                onFocus={() => onFocusStage(stageKey)}
                aria-expanded={isOpen}
                aria-controls={`stage-folder-${stageKey}-${groupKey}`}
            >
                <span className="stage-folder-title font-display text-sm font-semibold">{stage.label}</span>
                <span className="stage-folder-meta font-mono text-xs">
          <span className="stage-folder-selected-count">{items.length}</span>
                    {groupKey !== 'blocked' && counts.blocked > 0 && <span>{counts.blocked} блок.</span>}
                    {groupKey !== 'closed' && counts.closed > 0 && <span>{counts.closed} заверш.</span>}
          <span className="stage-folder-indicator">{isOpen ? 'открыто' : 'папка'}</span>
        </span>
            </button>

            {items.length === 0 ? (
                <InlineEmpty text={groupDefinition.empty}/>
            ) : (
                <>
                    {!isOpen && (
                    <div className="stage-folder-preview">
                        <div className="stage-folder-card-stack">
                            {previewItems.map((process, index) => (
                                <div key={process.id} className="stage-folder-preview-item"
                                     style={{'--stack-index': index}}>
                                    <ProcessListItem
                                        process={process}
                                        lastEvent={(eventsByProcess.get(process.id) || [])[0]}
                                        selected={selectedId === process.id}
                                        onOpen={onOpen}
                                        syncStatus={getSyncStatus(process.id)}
                                        variant="funnel"
                                        stageLabel={HIRING_STAGES[process.hiringStage]?.short || process.hiringStage}
                                        stateLabel={WORK_STATES[process.workState]?.label || process.workState}
                                        nextActionLabel={process.nextActionNote || NEXT_ACTION_TYPES[process.nextActionType]}
                                        today={today}
                                        onAction={onAction}
                                        onEdit={onEdit}
                                        onSyncCalendar={onSyncCalendar}
                                        onRetrySync={() => onRetrySync(process.id)}
                                    />
                                </div>
                            ))}
                        </div>
                        {hiddenCount > 0 && (
                            <button type="button" className="stage-folder-more font-mono text-xs" onClick={onToggle}
                                    onMouseEnter={() => onHoverStart(stageKey)}>
                                +{hiddenCount} ещё
                            </button>
                        )}
                    </div>
                    )}

                    {isOpen && (
                        <div className="stage-folder-expanded" id={`stage-folder-${stageKey}-${groupKey}`}
                             role="region" aria-label={`${stage.label}: ${groupDefinition.label}`}>
                            <div className="stage-filter-chips">
                                {filterOptions.map((option) => {
                                    const active = selectedFilter === option.key;
                                    return (
                                        <button
                                            key={option.key}
                                            type="button"
                                            className={`stage-filter-chip font-mono text-xs ${active ? 'is-active' : ''}`}
                                            onClick={() => onFilterChange(option.key)}
                                            aria-pressed={active}
                                        >
                                            {option.label}
                                            <span>{option.count}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {filteredItems.length === 0 ? (
                                <InlineEmpty text="Нет процессов с этим состоянием."/>
                            ) : (
                                <div className="stage-folder-list scroll-thin" style={{overscrollBehavior: 'contain'}}>
                                    {visibleExpandedItems.map((process) => (
                                        <ProcessListItem
                                            key={process.id}
                                            process={process}
                                            lastEvent={(eventsByProcess.get(process.id) || [])[0]}
                                            selected={selectedId === process.id}
                                            onOpen={onOpen}
                                            syncStatus={getSyncStatus(process.id)}
                                            variant="funnel"
                                            stageLabel={HIRING_STAGES[process.hiringStage]?.short || process.hiringStage}
                                            stateLabel={WORK_STATES[process.workState]?.label || process.workState}
                                            nextActionLabel={process.nextActionNote || NEXT_ACTION_TYPES[process.nextActionType]}
                                            today={today}
                                            onAction={onAction}
                                            onEdit={onEdit}
                                            onSyncCalendar={onSyncCalendar}
                                            onRetrySync={() => onRetrySync(process.id)}
                                        />
                                    ))}
                                    {remainingCount > 0 && (
                                        <button
                                            type="button"
                                            className="stage-folder-show-more font-mono text-xs"
                                            onClick={() => onShowMore(filteredItems.length)}
                                            aria-label={`Показать ещё процессы, осталось ${remainingCount}`}
                                        >
                                            Показать ещё <span>{remainingCount}</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

function ImportView({state, setState, onImport, disabled}) {
    const set = (key, value) => setState((current) =>
        key === 'sourceType' ? {...current, sourceType: value} : updateImportInput(current, key, value)
    );
    return (
        <div className="pt-4">
            <div className="max-w-2xl p-4" style={{background: 'var(--color-surface)', border: '1px solid var(--color-border)'}}>
                <div className="flex items-center gap-2">
                    <Sparkles size={18} style={{color: 'var(--color-warning)'}}/>
                    <h2 className="font-display text-lg font-semibold">Импорт источника</h2>
                </div>
                <p className="font-mono mt-1 text-xs" style={{color: 'var(--color-text-muted)'}}>
                    Для Djinni достаточно URL, но вставленный текст вакансии или переписки даст более точные поля.
                    Страница не скрапится. LinkedIn по-прежнему обрабатывается через Apps Script.
                </p>

                <label className="mt-4 block font-mono text-xs" style={{color: 'var(--color-text-muted)'}}>
                    Источник
                </label>
                <Segmented
                    value={state.sourceType}
                    onChange={(value) => set('sourceType', value)}
                    items={[
                        ['linkedin', 'LinkedIn'],
                        ['djinni', 'Djinni'],
                        ['other', 'Другое'],
                    ]}
                />

                <Field label="URL">
                    <input
                        value={state.url}
                        onChange={(event) => set('url', event.target.value)}
                        placeholder="https://www.linkedin.com/in/... или https://djinni.co/jobs/..."
                        className="w-full p-2 font-mono text-sm"
                        style={inputStyle}
                    />
                </Field>

                <Field label="Скопированный текст / описание">
          <textarea
              value={state.rawText}
              onChange={(event) => set('rawText', event.target.value)}
              rows={6}
              placeholder="Для Djinni вставь текст вакансии или переписки. Для LinkedIn можно оставить пустым."
              className="w-full p-2 font-mono text-sm"
              style={inputStyle}
          />
                </Field>

                {state.warnings.length > 0 && (
                    <div className="mt-3 p-3 font-mono text-xs" style={{border: '1px solid var(--color-danger)', color: 'var(--color-danger-soft)'}}>
                        {state.warnings.map((warning) => (
                            <div key={warning}>{warning}</div>
                        ))}
                    </div>
                )}

                {state.diagnostic && <ImportDiagnosticSummary diagnostic={state.diagnostic}/>}

                <button
                    onClick={onImport}
                    disabled={disabled || state.loading || (!state.url.trim() && !state.rawText.trim())}
                    className="mt-4 flex w-full items-center justify-center gap-2 py-2.5 font-mono text-xs"
                    style={{background: 'var(--color-text)', color: 'var(--color-text-inverted)'}}
                >
                    {state.loading ? <Loader2 size={14} className="animate-spin"/> : <Search size={14}/>}
                    Создать черновик
                </button>
            </div>
        </div>
    );
}

function ImportDiagnosticSummary({diagnostic}) {
    const status = DIAGNOSTIC_STATUS[diagnostic.outcome] || DIAGNOSTIC_STATUS.failed;
    return (
        <div className="diagnostic-summary mt-3 p-3" style={{border: `1px solid ${status.color}`}}>
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                    {diagnostic.outcome === 'success' ? <CircleCheck size={16} style={{color: status.color}}/> :
                        <CircleAlert size={16} style={{color: status.color}}/>}
                    <div>
                        <div className="font-mono text-xs font-semibold"
                             style={{color: status.color}}>{status.label}</div>
                        <p className="mt-1 font-mono text-xs" style={{color: 'var(--color-text-secondary)'}}>{diagnostic.message}</p>
                    </div>
                </div>
                <span className="font-mono text-xs" style={{color: 'var(--color-text-faint)'}}>{diagnostic.durationMs} ms</span>
            </div>
            <div className="mt-2 font-mono text-xs" style={{color: 'var(--color-text-faint)'}}>
                {diagnostic.provider} · {diagnostic.reasonCode} · ID {diagnostic.shortRequestId}
            </div>
        </div>
    );
}

function SettingsView({config, onSave, loading, onRetry}) {
    const [local, setLocal] = useState(config);
    const [tab, setTab] = useState('connection');
    const [diagnostics, setDiagnostics] = useState([]);
    const [diagnosticFilter, setDiagnosticFilter] = useState('problems');
    const [expandedId, setExpandedId] = useState('');
    const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
    const [diagnosticsError, setDiagnosticsError] = useState('');

    const loadDiagnostics = useCallback(async () => {
        if (!config.apiUrl) return;
        setDiagnosticsLoading(true);
        setDiagnosticsError('');
        try {
            const data = await callAppsScript(config, {action: 'listDiagnostics', limit: 50});
            setDiagnostics((data.diagnostics || []).map(normalizeDiagnostic));
        } catch (error) {
            setDiagnosticsError(error.message);
        } finally {
            setDiagnosticsLoading(false);
        }
    }, [config]);

    const clearDiagnostics = async () => {
        if (!window.confirm('Удалить историю диагностики?')) return;
        setDiagnosticsLoading(true);
        try {
            await callAppsScript(config, {action: 'clearDiagnostics'});
            setDiagnostics([]);
            setExpandedId('');
        } catch (error) {
            setDiagnosticsError(error.message);
        } finally {
            setDiagnosticsLoading(false);
        }
    };

    const visibleDiagnostics = filterDiagnostics(diagnostics, diagnosticFilter);

    return (
        <div className="pt-4">
            <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Раздел API">
                <button type="button" role="tab" aria-selected={tab === 'connection'}
                        onClick={() => setTab('connection')} className="px-3 py-2 font-mono text-xs"
                        style={tab === 'connection' ? primaryButtonStyle : secondaryButtonStyle}>Подключение
                </button>
                <button type="button" role="tab" aria-selected={tab === 'diagnostics'} onClick={() => {
                    setTab('diagnostics');
                    loadDiagnostics();
                }} className="px-3 py-2 font-mono text-xs"
                        style={tab === 'diagnostics' ? primaryButtonStyle : secondaryButtonStyle}>Диагностика
                </button>
            </div>

            {tab === 'connection' ? (
                <div className="max-w-2xl p-4 mt-3" style={{background: 'var(--color-surface)', border: '1px solid var(--color-border)'}}>
                    <div className="flex items-center gap-2">
                        <Settings size={18} style={{color: 'var(--color-link)'}}/>
                        <h2 className="font-display text-lg font-semibold">Apps Script API</h2>
                    </div>
                    <p className="font-mono mt-1 text-xs" style={{color: 'var(--color-text-muted)'}}>
                        Вставь Web App URL деплоймента. Shared secret опционален, но лучше включить его в Script
                        Properties.
                    </p>

                    <Field label="Web App URL">
                        <input
                            value={local.apiUrl}
                            onChange={(event) => setLocal((current) => ({...current, apiUrl: event.target.value}))}
                            placeholder="https://script.google.com/macros/s/.../exec"
                            className="w-full p-2 font-mono text-sm"
                            style={inputStyle}
                        />
                    </Field>

                    <Field label="Shared secret">
                        <input
                            value={local.sharedSecret}
                            onChange={(event) => setLocal((current) => ({
                                ...current,
                                sharedSecret: event.target.value
                            }))}
                            placeholder="тот же SHARED_SECRET, если задан в Apps Script"
                            className="w-full p-2 font-mono text-sm"
                            style={inputStyle}
                        />
                    </Field>

                    <button
                        onClick={() => onSave(local)}
                        disabled={loading}
                        className="mt-4 flex w-full items-center justify-center gap-2 py-2.5 font-mono text-xs"
                        style={{background: 'var(--color-text)', color: 'var(--color-text-inverted)'}}
                    >
                        {loading ? <Loader2 size={14} className="animate-spin"/> : <Check size={14}/>}
                        Сохранить и синхронизировать
                    </button>
                </div>
            ) : (
                <section className="diagnostics-panel max-w-3xl p-4 mt-3"
                         style={{background: 'var(--color-surface)', border: '1px solid var(--color-border)'}}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <div className="flex items-center gap-2"><Activity size={18} style={{color: 'var(--color-link)'}}/><h2
                                className="font-display text-lg font-semibold">Журнал импорта</h2></div>
                            <p className="mt-1 font-mono text-xs" style={{color: 'var(--color-text-muted)'}}>Показывает точный этап,
                                провайдера и безопасные детали без токенов и raw HTML.</p>
                        </div>
                        <div className="flex gap-2">
                            <button type="button" onClick={loadDiagnostics}
                                    disabled={diagnosticsLoading || !config.apiUrl} className="diagnostic-icon-button"
                                    title="Обновить"><RefreshCw size={15}
                                                                className={diagnosticsLoading ? 'animate-spin' : ''}/>
                            </button>
                            <button type="button" onClick={clearDiagnostics}
                                    disabled={diagnosticsLoading || diagnostics.length === 0}
                                    className="diagnostic-icon-button diagnostic-icon-danger" title="Очистить журнал">
                                <Trash2 size={15}/></button>
                        </div>
                    </div>

                    <Segmented value={diagnosticFilter} onChange={setDiagnosticFilter}
                               items={[["problems", "Проблемы"], ["all", "Все"], ["success", "Успешные"]]}/>
                    {diagnosticsError && <div className="mt-3 p-3 font-mono text-xs" role="status" style={{
                        border: '1px solid var(--color-danger)',
                        color: 'var(--color-danger-soft)'
                    }}>{diagnosticsError}</div>}
                    {!config.apiUrl ? <InlineEmpty
                        text="Сначала добавь Web App URL во вкладке «Подключение»."/> : diagnosticsLoading && diagnostics.length === 0 ?
                        <InlineEmpty text="Загружаю журнал…"/> : visibleDiagnostics.length === 0 ?
                            <InlineEmpty text="Для этого фильтра записей нет."/> : (
                                <div className="diagnostic-list mt-3">
                                    {visibleDiagnostics.map((diagnostic) => (
                                        <DiagnosticCard
                                            key={diagnostic.requestId}
                                            diagnostic={diagnostic}
                                            expanded={expandedId === diagnostic.requestId}
                                            onToggle={() => setExpandedId((current) => current === diagnostic.requestId ? '' : diagnostic.requestId)}
                                            onRetry={() => onRetry(diagnostic)}
                                        />
                                    ))}
                                </div>
                            )}
                </section>
            )}
        </div>
    );
}

function DiagnosticCard({diagnostic, expanded, onToggle, onRetry}) {
    const status = DIAGNOSTIC_STATUS[diagnostic.outcome] || DIAGNOSTIC_STATUS.failed;
    const copyReport = async () => {
        await navigator.clipboard.writeText(formatDiagnosticReport(diagnostic));
    };
    return (
        <article className="diagnostic-card" style={{'--diagnostic-color': status.color}}>
            <button type="button" className="diagnostic-card-summary" onClick={onToggle} aria-expanded={expanded}>
                <span className="diagnostic-status-dot" aria-hidden="true"/>
                <span className="min-w-0 text-left">
          <span className="block font-mono text-xs font-semibold"
                style={{color: status.color}}>{status.label} · {diagnostic.provider}</span>
          <span className="diagnostic-message mt-1 block truncate font-mono text-xs">{diagnostic.message}</span>
          <span className="mt-1 block font-mono text-xs"
                style={{color: 'var(--color-text-faint)'}}>{maskDiagnosticUrl(diagnostic.sourceUrl)} · {fmtDateTime(diagnostic.completedAt || diagnostic.startedAt)}</span>
        </span>
                <span className="text-right font-mono text-xs"
                      style={{color: 'var(--color-text-faint)'}}>{diagnostic.durationMs} ms<br/>{expanded ? <ChevronDown size={15}/> :
                    <ChevronRight size={15}/>}</span>
            </button>
            {expanded && (
                <div className="diagnostic-details">
                    <div className="diagnostic-facts font-mono text-xs">
                        <span><b>Код</b>{diagnostic.reasonCode}</span><span><b>Этап сбоя</b>{DIAGNOSTIC_STAGE_LABELS[diagnostic.failedStage] || diagnostic.failedStage || '—'}</span><span><b>Request ID</b>{diagnostic.requestId}</span>
                    </div>
                    {diagnostic.traceCorrupted &&
                        <div className="mt-3 font-mono text-xs" style={{color: 'var(--color-warning)'}}>Trace повреждён, но итоговая
                            запись сохранена.</div>}
                    <ol className="diagnostic-trace mt-3">
                        {diagnostic.trace.map((entry, index) => (
                            <li key={`${entry.stage}-${entry.sequence || index}`}>
                                <span
                                    className={`diagnostic-trace-state diagnostic-trace-${entry.status || 'failed'}`}/>
                                <div>
                                    <div
                                        className="font-mono text-xs font-semibold">{DIAGNOSTIC_STAGE_LABELS[entry.stage] || entry.stage}</div>
                                    <div className="font-mono text-xs"
                                         style={{color: 'var(--color-text-muted)'}}>{entry.message || entry.reasonCode}</div>
                                    {entry.details && Object.keys(entry.details).length > 0 &&
                                        <pre>{JSON.stringify(entry.details, null, 2)}</pre>}</div>
                            </li>
                        ))}
                    </ol>
                    <details className="diagnostic-json mt-3">
                        <summary className="font-mono text-xs">Безопасный JSON</summary>
                        <pre>{formatDiagnosticReport(diagnostic)}</pre>
                    </details>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={copyReport} className="px-3 py-2 font-mono text-xs"
                                style={secondaryButtonStyle}><span className="inline-flex items-center gap-1"><Copy
                            size={13}/> Копировать JSON</span></button>
                        {diagnostic.sourceUrl &&
                            <button type="button" onClick={onRetry} className="px-3 py-2 font-mono text-xs"
                                    style={secondaryButtonStyle}><span
                                className="inline-flex items-center gap-1"><RefreshCw
                                size={13}/> Повторить импорт</span></button>}
                    </div>
                </div>
            )}
        </article>
    );
}

function ProcessForm({draft, setDraft, saving, onClose, onSave}) {
    const fieldWarnings = draft.importMeta?.fieldWarnings || {};
    const set = (key, value) => setDraft((current) => {
        const next = {...current, [key]: value};
        if (!current.importMeta?.fieldWarnings?.[key]) return next;
        const nextWarnings = {...current.importMeta.fieldWarnings};
        delete nextWarnings[key];
        return {...next, importMeta: {...current.importMeta, fieldWarnings: nextWarnings}};
    });

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    return (
        <div className="form-backdrop fixed inset-0 flex items-end justify-center sm:items-center"
             style={{zIndex: 70, background: 'rgba(0,0,0,0.58)'}}>
            <div className="form-panel scroll-thin max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5"
                 style={{background: 'var(--color-surface)', overscrollBehavior: 'contain', border: '1px solid var(--color-border)'}}>
                <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold">Hiring process</h2>
                    <button onClick={onClose}>
                        <X size={18} style={{color: 'var(--color-text-muted)'}}/>
                    </button>
                </div>

                {draft.importMeta && (
                    <div className="import-confidence" data-confidence={draft.importMeta.confidence}>
                        <AlertTriangle size={15}/>
                        <span>
                            Точность импорта: {CONFIDENCE_LABELS[draft.importMeta.confidence] || 'низкая'}.
                            Проверь отмеченные поля.
                        </span>
                    </div>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field label="Название процесса" warning={fieldWarnings.title}>
                        <input value={draft.title} onChange={(event) => set('title', event.target.value)}
                               placeholder="Frontend Engineer — Fintech client" className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                    <Field label="Компания / клиент" warning={fieldWarnings.companyName}>
                        <input value={draft.companyName} onChange={(event) => set('companyName', event.target.value)}
                               placeholder="Company name" className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                    </Field>
                    <Field label="Вакансия / позиция" warning={fieldWarnings.role}>
                        <input value={draft.role} onChange={(event) => set('role', event.target.value)}
                               placeholder={DEFAULT_TARGET_ROLE} className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                    <Field label="Рекрутер" warning={fieldWarnings.recruiterName}>
                        <input value={draft.recruiterName}
                               onChange={(event) => set('recruiterName', event.target.value)} placeholder="Name Surname"
                               className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                    </Field>
                    <Field label="Должность рекрутера" warning={fieldWarnings.recruiterTitle}>
                        <input value={draft.recruiterTitle}
                               onChange={(event) => set('recruiterTitle', event.target.value)}
                               placeholder="Recruitment Specialist" className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                    <Field label="LinkedIn рекрутера">
                        <input value={draft.recruiterLinkedinUrl}
                               onChange={(event) => set('recruiterLinkedinUrl', event.target.value)}
                               placeholder="https://www.linkedin.com/in/..." className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                    <Field label="Email рекрутера">
                        <input value={draft.recruiterEmail}
                               onChange={(event) => set('recruiterEmail', event.target.value)}
                               placeholder="name@company.com" className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                    <Field label="Локация" warning={fieldWarnings.location}>
                        <input value={draft.location} onChange={(event) => set('location', event.target.value)}
                               placeholder="Remote / EU / Kyiv" className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                    <Field label="Компенсация" warning={fieldWarnings.salary}>
                        <input value={draft.salary} onChange={(event) => set('salary', event.target.value)}
                               placeholder="$5000/mo, B2B, gross..." className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                </div>

                <Field label="Этап">
                    <select value={draft.hiringStage} onChange={(event) => set('hiringStage', event.target.value)}
                            className="w-full p-2 font-mono text-sm" style={inputStyle}>
                        {Object.entries(HIRING_STAGES).map(([key, item]) => (
                            <option key={key} value={key}>
                                {item.label}
                            </option>
                        ))}
                    </select>
                </Field>

                <Field label="Состояние">
                    <Segmented value={draft.workState} onChange={(value) => set('workState', value)}
                               items={Object.entries(WORK_STATES).map(([key, item]) => [key, item.label])}/>
                </Field>

                {(draft.workState === 'paused' || draft.workState === 'lost') && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Причина">
                            <select value={draft.statusReason}
                                    onChange={(event) => set('statusReason', event.target.value)}
                                    className="w-full p-2 font-mono text-sm" style={inputStyle}>
                                <option value="">Не выбрано</option>
                                {Object.entries(draft.workState === 'paused' ? PAUSE_REASONS : LOST_REASONS).map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Комментарий к статусу">
                            <input value={draft.statusNote} onChange={(event) => set('statusNote', event.target.value)}
                                   placeholder="например: проект перенесли на август"
                                   className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                        </Field>
                    </div>
                )}

                {isProcessBlocked(draft) && (
                    <div className="active-blocker mt-3 grid gap-3 p-3 sm:grid-cols-2">
                        <Field label="Активный блокер">
                            <select value={draft.blockerReason}
                                    onChange={(event) => set('blockerReason', event.target.value)}
                                    className="w-full p-2 font-mono text-sm" style={inputStyle}>
                                {getBlockerReasonOptions(draft.sourceType).map(({key, label}) => <option key={key}
                                                                                                         value={key}>{label}</option>)}
                            </select>
                        </Field>
                        <Field label="Проверить блокер">
                            <input type="date" value={draft.blockerReviewDate || ''}
                                   onChange={(event) => set('blockerReviewDate', event.target.value)}
                                   className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                        </Field>
                        <div className="sm:col-span-2">
                            <Field label="Комментарий к блокеру">
                                <input value={draft.blockerNote}
                                       onChange={(event) => set('blockerNote', event.target.value)}
                                       className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                            </Field>
                        </div>
                    </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Next action type">
                        <select value={draft.nextActionType}
                                onChange={(event) => set('nextActionType', event.target.value)}
                                className="w-full p-2 font-mono text-sm" style={inputStyle}>
                            {Object.entries(NEXT_ACTION_TYPES).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Дата">
                        <input type="date" value={draft.nextActionDate || ''}
                               onChange={(event) => set('nextActionDate', event.target.value)}
                               className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                    </Field>
                    <Field label="Время">
                        <input type="time" value={draft.nextActionTime || ''}
                               onChange={(event) => set('nextActionTime', event.target.value)}
                               className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                    </Field>
                </div>

                <Field label="Что сделать дальше">
                    <input value={draft.nextActionNote} onChange={(event) => set('nextActionNote', event.target.value)}
                           placeholder="написать follow-up, подготовить вопросы, подтвердить слот..."
                           className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Тип источника">
                        <select value={draft.sourceType} onChange={(event) => set('sourceType', event.target.value)}
                                className="w-full p-2 font-mono text-sm" style={inputStyle}>
                            {Object.entries(SOURCE_TYPES).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field label="URL источника">
                        <input value={draft.sourceUrl} onChange={(event) => set('sourceUrl', event.target.value)}
                               placeholder="LinkedIn / Djinni / company URL" className="w-full p-2 font-mono text-sm"
                               style={inputStyle}/>
                    </Field>
                </div>

                <Field label="Описание / исходный текст вакансии">
                    <textarea value={draft.sourceRawText} onChange={(event) => set('sourceRawText', event.target.value)}
                              rows={3} className="w-full p-2 font-mono text-sm" style={inputStyle}/>
                </Field>

                <div className="mt-5 flex gap-2">
                    <button onClick={onSave} disabled={saving} className="flex-1 py-2.5 font-mono text-xs"
                            style={{background: 'var(--color-text)', color: 'var(--color-text-inverted)'}}>
                        {saving ? 'Сохраняю...' : 'Сохранить'}
                    </button>
                    <button onClick={onClose} className="px-4 py-2.5 font-mono text-xs" style={secondaryButtonStyle}>
                        Отмена
                    </button>
                </div>
            </div>
        </div>
    );
}

function Field({label, warning, children}) {
    return (
        <label className="mt-3 block">
      <span className="field-label font-mono text-xs" style={{color: 'var(--color-text-muted)'}}>
        {label}
      </span>
            <div className="mt-1">{children}</div>
            {warning && <span className="field-warning mt-1 block font-mono text-xs" role="status">{warning}</span>}
        </label>
    );
}

function Segmented({value, onChange, items}) {
    return (
        <div className="mt-1 flex flex-wrap gap-1.5">
            {items.map(([key, label]) => (
                <button
                    key={key}
                    onClick={() => onChange(key)}
                    type="button"
                    className="px-2.5 py-1.5 font-mono text-xs"
                    style={{
                        background: value === key ? 'var(--color-text)' : 'transparent',
                        color: value === key ? 'var(--color-text-inverted)' : 'var(--color-text-muted)',
                        border: '1px solid ' + (value === key ? 'var(--color-text)' : 'var(--color-border)'),
                        borderRadius: 4,
                    }}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

function SectionTitle({title, count, color}) {
    return (
        <div className="mb-2 mt-5 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold" style={{color}}>
                {title}
            </h2>
            <span className="font-mono text-xs" style={{color: 'var(--color-text-faint)'}}>
        {count}
      </span>
        </div>
    );
}

function InlineEmpty({text}) {
    return (
        <div className="mt-3 p-4 text-center font-mono text-xs"
             style={{border: '1px dashed var(--color-border)', color: 'var(--color-text-faint)'}}>
            {text}
        </div>
    );
}

function EmptyState({icon: Icon, title, text, actionLabel, onAction, spin}) {
    return (
        <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 text-center">
            <Icon size={30} className={spin ? 'animate-spin' : ''} style={{color: 'var(--color-border-strong)'}}/>
            <h2 className="font-display mt-4 text-lg font-semibold">{title}</h2>
            <p className="font-mono mt-1 max-w-md text-xs" style={{color: 'var(--color-text-muted)'}}>
                {text}
            </p>
            {actionLabel && (
                <button onClick={onAction} className="mt-5 px-4 py-2 font-mono text-xs"
                        style={{background: 'var(--color-text)', color: 'var(--color-text-inverted)'}}>
                    {actionLabel}
                </button>
            )}
        </div>
    );
}

const inputStyle = {
    background: 'var(--color-page)',
    border: '1px solid var(--color-border)',
    color: 'var(--color-text)',
    borderRadius: 4,
};

const primaryButtonStyle = {
    background: 'var(--color-text)',
    border: '1px solid var(--color-text)',
    color: 'var(--color-text-inverted)',
    borderRadius: 4,
};

const secondaryButtonStyle = {
    border: '1px solid var(--color-border)',
    color: 'var(--color-text-secondary)',
    borderRadius: 4,
};
