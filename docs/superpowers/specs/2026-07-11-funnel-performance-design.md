# Funnel Performance and Operational Views Design

**Status:** approved direction, pending written-spec review
**Date:** 2026-07-11

## 1. Goal

Improve responsiveness and day-to-day usefulness of the existing recruiting funnel without replacing React, Apps Script, Google Sheets, or the current visual language.

This increment is intentionally frontend-only. It fixes the confirmed funnel rendering and interaction problems while leaving the Apps Script API contract unchanged for a later independent optimization pass.

## 2. Constraints

- Keep Google Apps Script and Google Sheets as the backend.
- Keep GitHub Pages as the frontend deployment target.
- Preserve the existing hiring-stage model and process history.
- Do not introduce a state-management library, virtualization dependency, or design-system rewrite.
- Preserve the optimistic-save flow and current Apps Script request payloads.
- Support mouse, keyboard, coarse pointers, and reduced-motion preferences.

## 3. Selected approach

Keep the existing stage-folder funnel, but make it operationally filtered and incrementally rendered.

Alternatives considered:

1. Replace the funnel with a virtualized kanban board. This handles very large lists but changes the interaction model and adds unnecessary complexity.
2. Move every stage into a separate route or drawer. This lowers DOM size but discards the useful all-stage overview.
3. Retain stage folders with operational filters and paged expansion. This is the selected approach because it solves the 50–100 item overflow while remaining a targeted refactor.

## 4. Process grouping

The funnel exposes four view modes:

- `working`: `active`, `waiting`, `action_required`, and `offer_received` processes without an active blocker;
- `blocked`: processes in an active work state with a non-empty `blockerReason`;
- `paused`: processes with `workState = paused`;
- `closed`: `lost`, `offer_accepted`, and `offer_declined` processes.

`working` is the default. A process belongs to exactly one funnel group. Blocked processes remain attached to their hiring stage and do not mutate state merely because the view changes.

The global funnel toolbar displays each group label and count. Stage headers display the count for the selected group plus concise secondary totals for blockers and closed processes when non-zero.

## 5. Ordering and previews

Each stage is indexed once per `processes` update rather than filtered independently during every stage render.

Ordering inside groups:

- `working`: `action_required` first, then ascending next-action date;
- `blocked`: overdue/nearest review date first, then blocked timestamp;
- `paused`: most recently updated first;
- `closed`: most recently updated first.

Collapsed folders render at most three preview cards from the selected group. Paused or closed items therefore cannot displace actionable work in the default view.

Empty stages remain visible to preserve the complete hiring funnel, but use a compact empty row.

## 6. Expanded folders and scaling

Opening a non-empty stage renders at most 20 cards. A `Показать ещё` control increases the visible count by 20 until all filtered items are visible.

Changing the global group, changing a stage filter, or closing the folder resets its visible limit to 20.

The collapsed preview is unmounted while a folder is open. This prevents duplicate card trees, eliminates the current visual overlap, and avoids focusable controls inside an `aria-hidden` subtree.

No virtualization library is added. Incremental rendering is sufficient for the current 50–100 item problem and preserves simple DOM semantics.

## 7. Hover, focus, and pointer behavior

- Hover activation is attached only to the stage header, never to the whole folder or its process cards.
- Desktop hover opens after a 150 ms dwell and closes after a 200 ms grace period.
- Clicking a stage header pins/unpins the folder.
- Keyboard focus on the stage header opens the folder; focus on a process card does not implicitly change folder state.
- Coarse pointers use click-only expansion.
- Timers are cleared on unmount and when the active view changes.
- Existing `prefers-reduced-motion` behavior remains, and the expensive backdrop blur is removed because the overlay background is already effectively opaque.

## 8. Correctness fix

Process normalization preserves backend timestamps:

```js
updatedAt: process.updatedAt || new Date().toISOString()
```

This prevents every API reload from making old processes appear recently updated and restores reliable stale-process statistics.

## 9. Component and module boundaries

Create `src/funnelModel.js` for pure, tested funnel behavior:

- group definitions and labels;
- `getFunnelGroup(process)`;
- `buildFunnelStageIndex(processes, stageOrder)`;
- group-specific ordering;
- stage/group counts;
- page-size helpers.

`RecruitingPipelineTracker.jsx` remains the rendering owner in this increment. It consumes the pure model, owns selected group/open-folder state, and renders the existing `ProcessCard` component.

`tracker.css` owns the toolbar, stage metadata, explicit hover affordance, removal of the overlapping preview, and responsive layout.

This boundary adds testability without attempting to split the entire 2,800-line component in the same change.

## 10. Error and edge-case behavior

- Unknown work states fall back to `closed`, preventing them from polluting the default operational view.
- Invalid or missing dates sort after valid dates.
- A blocker on a terminal or paused process does not move it into `blocked`; its explicit process state wins.
- When the selected group has no processes, the funnel shows a group-specific empty message while retaining the group controls.
- A stage filter that becomes invalid after data refresh resets to `all`.

## 11. Accessibility

- Group controls expose `aria-pressed` and visible counts.
- Stage headers retain `aria-expanded`.
- The open list has a labelled region tied to its stage heading.
- No focusable element exists inside a hidden preview.
- `Показать ещё` announces the remaining count in its accessible name.
- All new controls retain at least a 44 px target on narrow screens.

## 12. Testing and acceptance

Pure unit tests cover:

- exclusive process grouping;
- blockers separated from ordinary work;
- closed and paused processes excluded from the default preview;
- ordering for all four groups;
- per-stage counts;
- incremental 20-item paging;
- preservation of server `updatedAt`.

Rendered validation covers:

1. desktop funnel loads with `working` selected;
2. changing to blockers/paused/closed updates counts and cards;
3. hovering a process card does not open a folder;
4. hovering/focusing the stage header opens it;
5. clicking pins the folder;
6. open folders do not render duplicate preview cards;
7. a 50+ item fixture initially renders 20 expanded cards and can reveal the next page;
8. 390 x 844 layout has no horizontal overflow or clipped controls;
9. console contains no relevant warnings or errors.

Required repository checks:

```text
npm test
npm run lint
npm run build
```

## 13. Out of scope

- Changing `listProcesses` or adding lazy detail endpoints.
- Apps Script batch writes, caching, or locking.
- Replacing the current optimistic outbox.
- Full component-tree decomposition.
- Security-model changes.
- A new visual identity or kanban redesign.

Those items remain valid follow-up work but are kept out of this increment so UI behavior can be verified independently.
