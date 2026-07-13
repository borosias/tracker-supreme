# Funnel Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing funnel operationally filtered, predictable on hover/focus, and responsive with 50–100 processes without changing the Apps Script API.

**Architecture:** Add a pure `funnelModel` module that classifies, indexes, sorts, and pages processes. Keep rendering in the existing tracker component, but consume the precomputed stage index, unmount closed previews, and add explicit group controls plus incremental list rendering.

**Tech Stack:** React 19, Vite 8, plain CSS, Node test runner.

## Global Constraints

- Keep Google Apps Script and Google Sheets unchanged in this increment.
- Add no runtime dependencies.
- Preserve the optimistic-save protocol and existing process schema.
- Use test-first changes for every new pure function and bug fix.
- Keep desktop, keyboard, coarse-pointer, reduced-motion, and 390 x 844 layouts functional.

---

### Task 1: Pure funnel model

**Files:**
- Create: `src/funnelModel.js`
- Create: `src/funnelModel.test.js`
- Modify: `package.json`

**Interfaces:**
- Produces: `FUNNEL_GROUPS`, `FUNNEL_PAGE_SIZE`, `getFunnelGroup(process)`, `buildFunnelStageIndex(processes, stageOrder)`, `getNextVisibleCount(current, total, pageSize)`.
- Consumes: plain process objects using `hiringStage`, `workState`, blocker and date fields.

- [ ] **Step 1: Write failing classification and exclusivity tests**

Cover working, blocked, paused, closed, unknown states, and terminal states that still contain stale blocker data.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test src/funnelModel.test.js`
Expected: FAIL because `src/funnelModel.js` does not exist.

- [ ] **Step 3: Implement group definitions and `getFunnelGroup`**

Use explicit `Set` membership. Paused and terminal states win over stale blocker data; only active work states may be grouped as blocked.

- [ ] **Step 4: Add failing stage-index, ordering, count, and pagination tests**

Assert one-pass output shape:

```js
{
  totals: { working: 0, blocked: 0, paused: 0, closed: 0 },
  stages: {
    application: {
      all: [],
      working: [],
      blocked: [],
      paused: [],
      closed: [],
      counts: { working: 0, blocked: 0, paused: 0, closed: 0 },
    },
  },
}
```

Verify action-required/date ordering, blocker review ordering, recent-first paused/closed ordering, unknown-stage exclusion, and 20-item page increments.

- [ ] **Step 5: Implement indexing, sorting, and paging helpers**

Normalize comparable ISO dates without mutating process objects. Sort each stage/group once after indexing.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run: `node --test src/funnelModel.test.js`
Expected: all funnel-model tests pass.

- [ ] **Step 7: Add the new test file to `npm test`**

Append `src/funnelModel.test.js` to the explicit Node test command in `package.json`.

### Task 2: Preserve backend `updatedAt`

**Files:**
- Modify: `src/processDefaults.js`
- Modify: `src/processDefaults.test.js`
- Modify: `src/RecruitingPipelineTracker.jsx`

**Interfaces:**
- Produces: `resolveUpdatedAt(value, fallback)` returning the backend value when present and the supplied fallback otherwise.
- Consumes: raw `updatedAt` strings during `cleanProcess` normalization.

- [ ] **Step 1: Write a failing timestamp-preservation test**

```js
assert.equal(resolveUpdatedAt('2026-01-02T03:04:05.000Z', 'fallback'), '2026-01-02T03:04:05.000Z');
assert.equal(resolveUpdatedAt('', 'fallback'), 'fallback');
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test src/processDefaults.test.js`
Expected: FAIL because `resolveUpdatedAt` is not exported.

- [ ] **Step 3: Implement and connect the helper**

Replace the unconditional timestamp assignment in `cleanProcess` with:

```js
updatedAt: resolveUpdatedAt(process.updatedAt, new Date().toISOString()),
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --test src/processDefaults.test.js`
Expected: all process-default tests pass.

### Task 3: Operational funnel UI and incremental rendering

**Files:**
- Modify: `src/RecruitingPipelineTracker.jsx:1376-1569`
- Modify: `src/tracker.css:747-930`
- Modify: `src/visualSafety.test.js`

**Interfaces:**
- Consumes: `FUNNEL_GROUPS`, `FUNNEL_PAGE_SIZE`, `buildFunnelStageIndex`, and `getNextVisibleCount` from `funnelModel.js`.
- Produces: group toolbar, pre-indexed stage folders, 20-item expanded pages, and concise stage metadata.

- [ ] **Step 1: Add failing visual-safety assertions**

Assert that source contains funnel group controls, explicit page size usage, preview guarded by `!isOpen`, and header-scoped hover handlers; assert CSS contains toolbar styles and no `backdrop-filter` in `.stage-folder-expanded`.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test src/visualSafety.test.js`
Expected: FAIL because the new UI contracts are absent.

- [ ] **Step 3: Precompute stage data and render group controls**

Memoize `buildFunnelStageIndex(processes, HIRING_STAGE_ORDER)`, default to `working`, clear open/pinned state on group changes, and render buttons with `aria-pressed` plus totals.

- [ ] **Step 4: Implement controlled hover and focus**

Use refs for a 150 ms open timer and 200 ms close timer. Attach open activation only to `.stage-folder-head`; use the section only to cancel/schedule close while crossing into the overlay. Keep coarse pointers click-only and clear timers on unmount.

- [ ] **Step 5: Implement paged expansion without duplicate preview**

Unmount `.stage-folder-preview` when open, render `filteredItems.slice(0, visibleLimit)`, and add `Показать ещё` using `getNextVisibleCount`. Reset the limit when group/filter/open state changes.

- [ ] **Step 6: Add operational and responsive CSS**

Style the group toolbar, selected controls, count metadata, and show-more control. Remove expensive blur and keep 44 px targets on narrow screens.

- [ ] **Step 7: Run focused and full automated checks**

Run:

```text
node --test src/funnelModel.test.js src/processDefaults.test.js src/visualSafety.test.js
npm test
npm run lint
npm run build
```

Expected: all commands exit 0 with no warnings from project code.

### Task 4: Rendered browser verification

**Files:**
- No committed files; screenshots go to `/private/tmp/tracker-supreme-funnel-qa/`.

**Interfaces:**
- Consumes: locally running Vite app.
- Produces: desktop/mobile screenshot evidence and interaction checks.

- [ ] **Step 1: Start the exact local target**

Run: `npm run dev -- --host 127.0.0.1`
Target: `http://127.0.0.1:5173/tracker-supreme/`.

- [ ] **Step 2: Verify desktop identity and health**

Check URL/title, meaningful DOM, no framework overlay, and no relevant console warnings/errors.

- [ ] **Step 3: Exercise the funnel interactions**

Use local fixtures to verify group switching, header expansion, card non-activation, no duplicate preview cards, and `Показать ещё` behavior for 50+ items.

- [ ] **Step 4: Verify 390 x 844 layout**

Confirm no horizontal overflow, clipped group controls, or inaccessible show-more action.

- [ ] **Step 5: Run final verification and inspect Git diff**

Run `npm test`, `npm run lint`, `npm run build`, `git diff --check`, and `git status --short`. Review every changed file against the design spec.
