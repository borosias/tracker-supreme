# Process Workspace, Quick Actions, Djinni Import, and Theme Design

**Status:** approved direction, pending written-spec review
**Date:** 2026-07-15

## 1. Goal

Reduce the time and visual effort required to inspect and update recruiting processes in the existing solo-user v1 application.

The selected direction combines the dense operational list from visual concept 1 with the persistent list/detail workspace from concept 3:

- the default desktop state is a fast, information-rich process list;
- selecting a process keeps the list visible and opens a persistent inspector on the right;
- narrow screens switch to a stacked list-to-detail flow rather than shrinking the inspector or opening an overlay drawer;
- LinkedIn and Djinni sources are reachable directly from each process;
- common event actions no longer require opening and scrolling through the current drawer;
- the existing dark interface gains a complete light theme;
- Djinni import becomes more predictable without adding a scraper.

## 2. Constraints

- Keep React, Apps Script, Google Sheets, GitHub Pages, and the current optimistic outbox.
- Keep the product optimized for one user and current v1 data volumes.
- Do not add a Djinni scraper, browser extension, new backend, routing library, state-management library, or component library.
- Preserve the current hiring stages, work states, blockers, event history, Calendar behavior, and Apps Script save contract.
- Keep Space Grotesk, IBM Plex Mono, Lucide icons, and the existing restrained semantic accent colors.
- Do not run the product or any scraper locally for visual verification; use the deployed cloud application for rendered QA.
- Theme and layout work must not weaken keyboard, touch, contrast, or safe-area behavior.

### Alternatives considered

1. Keep the existing drawer and only add quick buttons to it. This does not solve source-link depth, nested scrolling, or loss of list context.
2. Expand details inline beneath the selected row. This creates unstable row heights, scroll jumps, and poor comparison between nearby processes.
3. Use compact cards with action footers. This is viable but consumes more vertical space and gives secondary metadata more visual weight than the operational next action.
4. Combine a dense list with an adaptive persistent inspector. This is the selected approach because it preserves scan speed, keeps context on wide screens, and collapses into a conventional stacked list/detail flow on narrow screens.

## 3. Current problems confirmed in `master`

- `ProcessCard`, `ProcessRow`, and `BlockerRow` are single large buttons. Correct nested links and quick-action buttons cannot be added without changing their structure.
- LinkedIn or Djinni opens only after selecting the process and finding the raw source URL inside the drawer.
- The four communication actions sit below process information, sync controls, and source content, so they often require opening and scrolling the drawer.
- The drawer is long enough to create a nested scrolling workflow and obscures the process list.
- Cards expose many details with similar visual weight, while the next required action is not dominant enough.
- The selected process is not represented as a persistent workspace state.
- Djinni parsing currently relies on the first non-meta line, exact labelled values, salary detection, and URL slug fallback. It does not reliably separate vacancy title, company, recruiter, location, and copied platform boilerplate.
- Theme colors are primarily hard-coded. The audited frontend contains roughly 300 hex-color occurrences and about 100 inline style objects, so a reliable light theme requires semantic tokens rather than a surface-level inversion.

## 4. Selected interaction model

### 4.1 Wide workspace

At an available content width of at least `1100px`, render a side-by-side list/detail workspace:

- process list: approximately 60–64% of the content width;
- inspector: approximately 36–40%;
- inspector minimum width: `380px`;
- inspector preferred maximum width: `480px`;
- the selected list item receives a clear non-color-only selected treatment;
- the inspector remains sticky within the viewport and owns its own vertical scroll only when its content exceeds the viewport.

The breakpoint is based on available content width, not device identity. A CSS container query is preferred when the surrounding application layout makes viewport width inaccurate; a media-query fallback is acceptable.

### 4.2 Narrow and mobile workspace

Below `1100px`, show one pane at a time:

1. the user starts in the process list;
2. selecting a process opens a full-width process screen;
3. a visible Back control and browser Back return to the previous list state;
4. the list restores the prior view, funnel group, open stage, filters, and scroll position.

This is an in-app stacked view, not a modal, drawer, inline-expanding row, or temporary overlay. The transition may use the existing `selectedId` state plus `history.pushState`; a routing dependency is unnecessary.

On mobile, the process screen includes a sticky bottom action bar with safe-area padding. It exposes the most frequent actions and moves the rest into an overflow menu.

## 5. Process list item

The current all-in-one button becomes a semantic row container with sibling interactive regions:

- a primary row button opens process details;
- an external anchor opens LinkedIn or Djinni in a new tab;
- quick-action buttons execute events without opening details;
- the overflow button opens secondary actions.

Interactive elements must never be nested inside another button.

### 5.1 Information hierarchy

Each desktop row shows, in this order:

1. vacancy/process title;
2. company and recruiter;
3. source, hiring stage, and work state;
4. next-action text and due date;
5. salary and location when available;
6. quick actions.

The next required action and an overdue state receive the strongest operational emphasis after the title. Salary, location, and the last event remain secondary. Status must not be communicated by color alone.

The row uses spacing and separators before borders or individual card surfaces. Dense mode must remain readable at 14px or larger for ordinary content.

### 5.2 Direct source action

Source-link resolution is explicit:

- LinkedIn: prefer `recruiterLinkedinUrl`, then fall back to `sourceUrl` when it is a LinkedIn URL;
- Djinni: use `sourceUrl`;
- other sources: use a valid `sourceUrl`;
- missing or invalid URLs do not render a dead external-link control; the overflow menu offers Edit instead.

Labels are source-specific: `Открыть LinkedIn`, `Открыть Djinni`, or `Открыть источник`. Desktop may use a labelled control; compact rows may use a recognizable icon with an accessible label and tooltip.

## 6. Quick-action policy

Quick actions are derived from process state through one pure policy function rather than hard-coded separately in the row, inspector, and mobile bar.

The policy returns:

- the recommended action;
- up to three visible supporting actions for wide layouts;
- compact actions for mobile;
- overflow actions;
- disabled or hidden actions with a reason;
- whether Calendar follow-up should run after save.

### 6.1 Default mappings

| Context | Recommended action | Supporting actions |
| --- | --- | --- |
| Active application/contact | `Сообщение отправлено` | `Ответ получен`, `Интервью назначено` |
| Waiting for reply | `Ответ получен` | `Сообщение отправлено`, `Добавить блокер` |
| Recruiter/interview stage | `Интервью назначено` or `Интервью пройдено`, based on current next action | `Ответ получен`, `Фидбек получен` |
| Offer received | `Оффер принят` | `Оффер отклонён`, `Сообщение отправлено` |
| Terminal state | `Открыть снова` | Edit and source actions only |
| Paused | `Возобновить` | Edit and source actions only |

The existing optimistic save/outbox remains the execution path. A successful click updates the visible row and inspector immediately; Sheet and Calendar synchronization continue in the background.

### 6.2 Blocked contact behavior

When a recruiter has not accepted a connection/application or the platform prevents messaging:

- messaging is not presented as the recommended action;
- the row displays the explicit blocker, for example `Не приняла заявку`;
- the recommended action becomes `Проверить позже` or `Снять блокер`, depending on the review date;
- the direct source action remains available;
- the user can change the review date from the overflow or inspector.

This applies to LinkedIn connection blockers and equivalent Djinni application/contact restrictions.

### 6.3 Notes and destructive actions

- Quick events work without a note and use the existing default event text.
- The inspector exposes an optional note field that is applied to the next quick action.
- Pause, complete/lost, blocker creation, offer decline, and other reason-dependent actions open a compact inline form in the inspector or mobile process screen.
- Destructive or terminal actions are never executed directly from a small row icon.

## 7. Inspector and mobile process screen

The desktop inspector and mobile process screen share the same content components and policy; only layout differs.

Content order:

1. title, company, recruiter, stage, state;
2. direct source button;
3. next action and due date;
4. salary, location, and Calendar status;
5. quick-action command bar;
6. optional note;
7. secondary actions;
8. active blocker or pause context;
9. latest three events with a control to reveal full history.

The inspector replaces the current `ProcessDrawer` for ordinary details. Editing may continue to use the existing process form in this increment, but returning from the form must restore the selected inspector or mobile process screen.

## 8. Responsive action density

- Wide rows: source action, recommended action, two supporting actions, overflow.
- Medium rows: source action, recommended action, overflow.
- Mobile list rows: source action, at most one recommended action, overflow.
- Mobile process screen: four 44px primary controls in the sticky bottom bar; remaining actions live in overflow.

All frequent touch targets are designed for approximately `44px × 44px`. Controls expose visible focus, keyboard activation, accessible names, and tooltips when icons appear without text.

## 9. Light and dark themes

### 9.1 Behavior

- First visit follows `prefers-color-scheme`.
- The header exposes a light/dark toggle.
- A manual selection persists under `recruiting-pipeline-theme-v1` and overrides the system preference until changed.
- Apply the resolved theme through `data-theme` on the root document element before or at initial render to avoid a visible theme flash.

### 9.2 Token model

Replace literal layout colors with semantic CSS custom properties, including:

- page, surface, elevated surface, and selected surface;
- primary, secondary, muted, and inverted text;
- subtle, default, and strong borders;
- focus ring;
- brand/action accent;
- semantic success, waiting, warning, danger, offer, and source colors;
- input, hover, disabled, sync, and toast states.

Stage and state definitions may continue to own semantic color identities, but components consume theme-aware variables instead of hard-coded foreground/background pairs.

Light mode uses an off-white page, white or lightly tinted surfaces, charcoal text, and restrained borders. Dark mode preserves the current visual identity. Both themes must maintain readable contrast and visible selected/focus states.

## 10. Djinni import without a scraper

The product remains paste-first. Apps Script does not fetch authenticated Djinni pages.

### 10.1 Input behavior

- Detect Djinni automatically from a `djinni.co` URL found in either field.
- Explain that URL-only import can recover a title from the slug but copied vacancy or conversation text produces better data.
- Accept copied vacancy pages, recruiter messages, and short conversation fragments.
- Preserve the original URL and raw text in every fallback draft.

### 10.2 Parsing pipeline

Normalize the text before extraction:

- remove repeated blank lines and surrounding whitespace;
- ignore common navigation, apply, view-count, publication-date, remote/office, and platform boilerplate lines;
- reject masked values, placeholder-only values, and punctuation-only fields through the existing cleanup policy;
- retain the cleaned original text for review.

Extract independently:

- vacancy title/role;
- company/client;
- recruiter name and recruiter role when explicitly labelled;
- salary or range;
- location/remote policy;
- source URL;
- the first useful message or description as context.

Support English, Ukrainian, and Russian label variants. Do not infer a recruiter name or company from arbitrary prose with high confidence.

### 10.3 Confidence and fallback

- `high`: title plus at least two reliable labelled fields;
- `medium`: title plus one reliable field;
- `low`: URL slug, first useful line, or generic fallback only.

Low confidence never blocks the flow. The import opens the existing process form with extracted fields, preserved raw text, and concise warnings beside uncertain fields.

If the role is missing, masked, or placeholder-only, use the established `Senior Frontend Developer` default. Do not copy the recruiter role into the vacancy role.

## 11. Component and module boundaries

The current tracker component is large, so this change extracts only the units required by the new workflow:

- `processActionPolicy.js`: pure state-to-action policy and labels;
- `processSource.js`: source detection, URL validation, label, and preferred external link;
- `ProcessListItem`: semantic row and responsive metadata;
- `ProcessActionRail`: visible quick actions and overflow trigger;
- `ProcessInspector`: persistent wide-screen details;
- `MobileProcessScreen`: stacked narrow-screen details and Back behavior;
- `ProcessQuickActions`: shared commands, optional note, and reason forms;
- `theme.js` or an equivalent small hook/provider: system preference, persistence, and resolved theme;
- Apps Script Djinni parser helpers: pure text normalization and field extraction where feasible.

`RecruitingPipelineTracker.jsx` remains the owner of process/event state, selected process, optimistic persistence, sync badges, and current top-level views. The refactor must not become a full application rewrite.

## 12. State and navigation flow

1. The list renders from current optimistic process state.
2. Selecting the row stores `selectedId` and, in stacked mode, pushes a lightweight history entry.
3. Wide mode updates the inspector without leaving the list.
4. Narrow mode displays the process screen and restores the list on Back or `popstate`.
5. Direct source and quick-action controls stop row selection and perform their own action.
6. Quick actions call the existing event/optimistic-save path.
7. The list item, inspector, and mobile screen derive their next visible actions from the same policy.

Selection does not write backend data. Changing viewport width preserves the selected process where possible: widening reveals it in the inspector; narrowing shows the stacked process screen only if the user already selected it.

## 13. Error and edge-case behavior

- Missing/invalid source URL: hide the external action and expose Edit.
- Popup blocked or external navigation fails: leave process state unchanged.
- Optimistic Sheet sync fails: keep the existing sync-failed badge and retry flow in both list and inspector.
- Calendar sync fails: process event remains saved; Calendar retry stays separate.
- A process changes state after a quick action: recompute visible actions immediately from optimistic state.
- A selected process disappears after reload: close the inspector/process screen and return to the previous list.
- Very long titles and companies truncate in rows but wrap in the inspector.
- Empty optional fields do not reserve blank metadata slots.
- Overflow menus remain within the viewport and do not become nested horizontal scrollers.
- Browser Back from the list itself follows normal browser history and is not intercepted.

## 14. Accessibility

- Row selection, external navigation, quick actions, and overflow are separate semantic controls.
- Selected rows expose `aria-current` or `aria-selected` through an appropriate list pattern.
- Icon-only actions have source- and action-specific accessible names.
- Visible focus uses a theme-aware ring at least 2px thick and is never clipped by overflow containers.
- Frequent controls use approximately 44px targets; no control relies on a small icon glyph as its hit area.
- Stage, state, blocker, overdue, sync, and selection communicate through text/icon/shape as well as color.
- The mobile sticky bar respects `env(safe-area-inset-bottom)` and does not cover history or form content.
- Light and dark themes target WCAG AA contrast for ordinary text and controls.
- Motion is limited to small layout/state transitions and respects `prefers-reduced-motion`.

## 15. Testing and acceptance

### 15.1 Pure tests

- action policy mappings for active, waiting, interview, offer, paused, lost, and blocked states;
- `Не приняла заявку`/connection blocker suppresses messaging as the recommended action;
- source-link precedence and invalid-URL handling;
- theme resolution and stored override;
- Djinni normalization, multilingual labels, URL-only fallback, confidence, and masked-value cleanup;
- vacancy role never derives from recruiter role.

### 15.2 Rendered scenarios

1. At `1440px`, the list and inspector render side by side without overlaying or shrinking operational rows.
2. Selecting a row updates the inspector and selected treatment without moving list scroll.
3. LinkedIn and Djinni open from a row in one action without selecting it.
4. Quick events update row and inspector immediately and continue background Sheet/Calendar sync.
5. Below `1100px`, selecting a process shows a full-width process screen rather than a drawer.
6. Browser and visible Back restore list state and scroll position.
7. A `390 × 844` viewport has no horizontal overflow; sticky actions remain reachable above the safe area.
8. Light/dark switching persists and avoids a visible flash on reload.
9. Keyboard focus order follows row details, source action, quick actions, and overflow.
10. Djinni text import opens a usable draft and clearly marks uncertain values.
11. Console contains no relevant warnings, invalid nested-control warnings, or runtime errors.

Rendered QA uses the cloud-deployed application because local product execution is outside the accepted workflow.

Required repository checks remain:

```text
npm run test
npm run lint
npm run build
```

## 16. Acceptance criteria

- LinkedIn or Djinni is reachable from any valid sourced process with one click/tap.
- The recommended quick event is executable from the list with one click/tap and no mandatory note.
- Desktop process details no longer use a modal or overlay drawer.
- Narrow process details use a stacked full-screen state with reliable Back and scroll restoration.
- The same policy drives actions in list, inspector, and mobile UI.
- No nested interactive controls are introduced.
- Light and dark themes cover every primary application surface and persist correctly.
- Djinni import requires no scraper and produces a reviewable draft from URL, copied text, or both.
- Existing optimistic persistence, sync error recovery, blockers, Calendar behavior, and event history continue to work.

## 17. Out of scope

- Authenticated LinkedIn or Djinni scraping.
- A new backend, database, router, state library, or design-system package.
- Drag-and-drop funnel management.
- Virtualization for very large lists.
- Multi-user roles, subscriptions, authentication, or v2 architecture.
- Replacing the existing process edit form.
- Redesigning statistics or backend diagnostics beyond theme compatibility.

These remain separate future increments so the daily process workflow can be improved and verified independently.
