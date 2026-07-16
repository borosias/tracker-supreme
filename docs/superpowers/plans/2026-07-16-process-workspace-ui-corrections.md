# Process Workspace UI Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the production workspace clipping, typography, eye-straining light palette, dense-row regressions, and stale detail interactions without changing v1 backend behavior.

**Architecture:** Keep the existing master-detail components and semantic tokens. Add one pure layout helper for measurable viewport geometry, apply a measured CSS variable directly to the wide inspector, and repair component state without introducing dependencies or a new state layer.

**Tech Stack:** React 19, Vite, plain CSS, Node test runner, GitHub Pages.

## Global Constraints

- Do not modify `apps-script/Code.gs` or any backend/save/calendar contract.
- Do not run the app locally for visual QA; use the deployed GitHub Pages application.
- Preserve the `1100px` one-pane breakpoint, optimistic outbox, source actions, and safe-area mobile bar.
- Ordinary workspace text is at least `14px`; auxiliary metadata may be `12px`.
- Use the exact light-theme token values from `docs/superpowers/specs/2026-07-16-process-workspace-ui-corrections.md`.
- Selection accent and warning color must remain distinct.

---

### Task 1: Lock typography and palette with failing tests

**Files:**
- Modify: `src/visualSafety.test.js`
- Modify: `src/index.css`

**Interfaces:**
- Produces: `--font-ui` and the corrected semantic token values consumed by every existing component.

- [ ] Add a contrast helper in `visualSafety.test.js` that parses hex values and calculates WCAG contrast.
- [ ] Add failing assertions that the light theme uses the exact correction-spec tokens, `accent !== warning`, faint text/surface contrast is `>=4.5`, and strong-border/surface contrast is `>=3.0`.
- [ ] Add a failing assertion that `body` declares `font-family: var(--font-ui)`.
- [ ] Run `node --test src/visualSafety.test.js`; verify failure against the current white/black palette and missing body font.
- [ ] Add `--font-ui: 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif` to both theme roots, apply it to `body`, and replace the light tokens exactly as specified.
- [ ] Change dark `--color-accent` to the existing teal action/focus family while retaining orange only as warning.
- [ ] Rerun `node --test src/visualSafety.test.js`; expect pass.
- [ ] Commit `test + implementation` as `fix: calm workspace palette and typography foundation`.

### Task 2: Make the inspector own the available viewport

**Files:**
- Create: `src/processWorkspaceLayout.js`
- Create: `src/processWorkspaceLayout.test.js`
- Modify: `package.json`
- Modify: `src/processWorkspace.jsx`
- Modify: `src/processWorkspace.css`
- Modify: `src/visualSafety.test.js`

**Interfaces:**
- Produces: `getProcessDetailViewportMetrics(viewportTop, viewportHeight, gutter = 16)` returning `{ top, height }` with non-negative finite values.
- Consumes: `PROCESS_WORKSPACE_QUERY` from `src/processWorkspaceState.js`.

- [ ] Write pure failing tests for `getProcessDetailViewportMetrics`: `(283, 900) -> {top:283,height:617}`, sticky `(0,900) -> {top:16,height:884}`, and malformed/short viewport inputs never return a negative height.
- [ ] Add the test file to `npm run test` and run it to observe the missing-module failure.
- [ ] Implement the pure helper without DOM access.
- [ ] In `ProcessWorkspaceDetail`, add a ref and `useLayoutEffect` that schedules one `requestAnimationFrame` update on mount, resize, scroll, and font readiness. In wide mode it writes `--process-detail-viewport-height: ${height}px` directly to the aside; in narrow mode it removes the property. Cancel listeners and pending animation frames on cleanup.
- [ ] Add failing static assertions rejecting `100svh - 132px` and `100svh - 118px`, requiring `.process-detail__scroll` to contain `flex: 1 1 auto` and `min-height: 0`, and requiring the wide detail height custom property.
- [ ] Replace the wide grid with `minmax(0, 1fr) clamp(420px, 36vw, 640px)`, `gap: 1rem`, `align-items: start`, and inline padding. Use the measured height variable, `top: 1rem`, and no magic chrome subtraction.
- [ ] Keep narrow detail in document flow and ensure its bottom padding clears the fixed command bar.
- [ ] Hide `.process-detail__back` only at `>=1100px`.
- [ ] Run the focused layout and visual tests; expect pass.
- [ ] Commit as `fix: bind process inspector to viewport`.

### Task 3: Restore readable dense workspace content

**Files:**
- Modify: `src/processWorkspace.jsx`
- Modify: `src/processWorkspace.css`
- Modify: `src/visualSafety.test.js`

**Interfaces:**
- Keeps all existing component props and process action callbacks.

- [ ] Add failing static assertions for `14px` ordinary workspace text, the visible selected label, distinct blocker layout, adaptive facts, and absence of duplicate inspector Edit buttons.
- [ ] Apply `--font-ui` to actions, body copy, facts, blocker copy, and event descriptions; keep mono only for dates and compact metadata. Raise ordinary/action text to `0.875rem` with readable line height and auxiliary labels to at least `0.75rem`.
- [ ] Render a visible `Открыт` marker when a row is selected; preserve `aria-current`.
- [ ] Preserve the warning left rail on selected blocked rows while the selected border/marker uses action accent.
- [ ] At `>=1300px`, place `.process-list-item__open` and `.process-list-item__tools` in one row; keep medium/narrow stacking.
- [ ] Make blocker reason, note, and review date a grid with separate block lines and at least `0.25rem` gap.
- [ ] Make facts auto-fit with a minimum useful cell width; span an odd last item across the row; render Salary when present.
- [ ] Remove the duplicate labelled Edit utility button and keep the header Edit control plus Calendar action.
- [ ] Limit overflow popovers to `min(22rem, calc(100vw - 1.5rem))`, add vertical overflow, and close the owning `<details>` before invoking an action.
- [ ] Run `npm run test`, `npm run lint`, and `npm run build`.
- [ ] Commit as `fix: restore readable dense process workspace`.

### Task 4: Remove stale detail interaction state

**Files:**
- Modify: `src/RecruitingPipelineTracker.jsx`
- Modify: `src/processWorkspace.jsx`
- Modify: `src/processWorkspaceState.js`
- Modify: `src/processWorkspaceState.test.js`
- Modify: `src/visualSafety.test.js`

**Interfaces:**
- Replace the string-only selected action request with `{ actionId, requestId }` or an equivalent monotonically changing request contract.

- [ ] Add a failing pure test showing two requests for the same action receive distinct request IDs, or extract the minimal pure request helper needed to make that deterministic.
- [ ] Keep `ProcessWorkspaceDetail` keyed only by process ID. Synchronize `activeAction` from `actionRequestId` so Cancel followed by the same row action reopens the form without remounting history.
- [ ] Add one top-level `changeView(nextView)` handler that clears selection and action request before setting the view. On narrow tracker-owned history, replace the current same-URL entry instead of leaving hidden stale detail history.
- [ ] Pass `changeView` to `Nav` and use it for the settings notice and diagnostic-to-import navigation.
- [ ] Add static assertions that Nav does not receive raw `setView` and that detail is not keyed by action ID.
- [ ] Run the focused state/visual tests, then the complete test/lint/build suite.
- [ ] Commit as `fix: reset process detail across repeated actions and tabs`.

### Task 5: Review, merge, deploy, and cloud QA

**Files:**
- Modify only when QA identifies a reproducible defect; first add a focused failing regression test.

- [ ] Request a whole-branch code review against `master` and resolve every Critical/Important finding.
- [ ] Run fresh `npm run test`, `npm run lint`, `npm run build`, and `git diff --check`.
- [ ] Push `codex/ui-workspace-polish`, create a PR to `master`, and merge it to trigger the existing GitHub Pages workflow.
- [ ] Wait for the deployment and verify the cloud flow at `1440x900`, `1886x1017`, `1024x768`, and `390x844` in light and dark themes.
- [ ] Record computed detail geometry, font sizes/families, horizontal overflow, console warnings/errors, and interaction proof for open/back, same-action reopen, and top-level navigation.
- [ ] If QA is clean, finalize the browser tabs and report the merged PR and production evidence.
