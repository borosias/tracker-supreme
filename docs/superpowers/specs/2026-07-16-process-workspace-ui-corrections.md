# Process Workspace UI Corrections

**Status:** approved from production QA feedback
**Date:** 2026-07-16
**Supersedes:** conflicting layout details in `2026-07-15-process-workspace-quick-actions-design.md`

## Goal

Bring the implemented concept 1 + 3 workspace back to the approved intent: a calm dense operational list with a persistent, readable inspector that stays inside the viewport. The correction is intentionally limited to the current v1 React UI and does not change Apps Script, Google Sheets, Calendar, optimistic save, process states, or event semantics.

## Evidence

The production deployment and the supplied `1886x1017` screenshot confirm these defects:

- the inspector starts below the application chrome but uses a magic `100svh - 132px` height, placing its bottom below the viewport;
- `.process-detail__scroll` has overflow but is not the flexible scroll owner;
- ordinary UI copy is rendered at roughly `10.6-12.2px`, mostly in IBM Plex Mono, and unstyled content can fall back to browser serif;
- the light theme combines almost-white page and pure-white cards with near-black controls and competing orange/cyan accents;
- blocker title and review date can run together;
- wide rows remain two-storey cards instead of the selected dense-list direction;
- selected and blocked treatments compete for the same warning color;
- repeated action requests and top-level navigation can leave stale detail state.

## Corrected layout contract

### Wide workspace (`>=1100px`)

- Use `grid-template-columns: minmax(0, 1fr) clamp(420px, 36vw, 640px)`.
- The high-level `60-64% / 36-40%` intent takes precedence over the old hard `480px` cap, which is impossible to satisfy on ultrawide screens.
- Add a `16px` gutter and inline workspace padding; the inspector must not resemble a viewport-edge drawer.
- The inspector uses a measured CSS custom property for the available viewport height. No fixed subtraction such as `132px` or `118px` is allowed.
- The inspector header remains sticky; `.process-detail__scroll` is `flex: 1 1 auto`, `min-height: 0`, and owns vertical overflow.
- The inspector bottom must remain inside the viewport at `1440x900` and `1886x1017`.
- The mobile Back control is hidden in wide mode.

### Narrow workspace (`<1100px`)

- Keep the approved one-pane stacked view.
- Do not give the detail screen a magic fixed height. It may use document flow while the fixed mobile command bar remains visible and safe-area padded.
- At `1024x768` and `390x844`, the page must have no horizontal overflow and the final detail content must remain reachable above the command bar.

### Dense rows

- At wide desktop widths, the row identity and tools share one grid row; medium/narrow widths may stack them.
- Ordinary rows target `72-88px`; blocker rows may be taller when the blocker label wraps.
- Source, recommended, supporting, and overflow remain sibling controls.
- Selection has a visible text/shape marker in addition to `aria-current` and color.
- Warning color belongs to blocker semantics; selection uses the action accent.

## Typography contract

- Add `--font-ui` and apply it to `body` so no browser-serif text can leak into the product.
- Space Grotesk remains the display/title face.
- The UI/system sans stack is used for buttons, ordinary copy, facts, blocker copy, and event descriptions.
- IBM Plex Mono is reserved for dates, compact metadata, counters, diagnostics, and machine-like values.
- Ordinary/action text is at least `14px` with `1.4-1.5` line height.
- Short auxiliary metadata may be `12px`, but meaningful faint text must still meet `4.5:1` contrast.

## Calm theme contract

The dark identity remains recognizable. Light mode moves to tinted neutral surfaces and a charcoal primary control instead of a white/black extreme.

Exact light tokens for this pass:

| Token | Value |
| --- | --- |
| page | `#eef0f2` |
| surface | `#f7f8fa` |
| elevated | `#fbfcfd` |
| muted | `#e9edf0` |
| deep | `#e1e6ea` |
| selected | `#e2ecee` |
| text | `#26303a` |
| secondary | `#495462` |
| muted text | `#5f6b78` |
| faint text | `#66717f` |
| border | `#cbd2d9` |
| strong border | `#84909e` |
| accent/focus | `#236f77` |
| warning | `#8a5a13` |
| primary control | `#2f3944` |

`--color-accent` must be distinct from `--color-warning` in both themes. Normal/faint meaningful text must meet at least `4.5:1` against the main surface; strong interactive boundaries must meet `3:1` where they are the only boundary cue.

## Detail content corrections

- Blocker reason, note, and review date render on separate lines with at least `4px` gap.
- Fact cells use an adaptive grid; narrow inspectors do not leave an orphan half-width cell.
- Salary is shown when present.
- Edit has one visible entry point in the inspector; Calendar remains separate.
- Overflow menus close after an action and stay inside the viewport.

## Interaction corrections

- Opening the same non-immediate action after Cancel must reopen its form every time.
- Changing a top-level tab closes the selected process, clears the pending action request, and shows the requested view instead of changing hidden content behind a narrow detail screen.
- Changing action requests must not remount the entire inspector or collapse its history state.

## Acceptance checks

1. Production geometry at `1440x900` and `1886x1017`: inspector bottom is inside the viewport and long history scrolls inside `.process-detail__scroll`.
2. Production geometry at `1024x768` and `390x844`: one pane, no horizontal overflow, fixed commands do not cover the last reachable content.
3. Computed ordinary text is `>=14px`; no inspected workspace element inherits Times New Roman/serif.
4. Light tokens meet the documented contrast floors and selected/blocker accents are distinct.
5. Blocker title/date do not concatenate at `380-640px` inspector widths or at `200%` zoom.
6. Wide rows are compact and selected state remains visible without relying on color alone.
7. Action form can be opened, cancelled, and reopened with the same action.
8. Switching to Statistics, Import, or API while detail is open always exposes that view.
9. `npm run test`, `npm run lint`, and `npm run build` pass.

