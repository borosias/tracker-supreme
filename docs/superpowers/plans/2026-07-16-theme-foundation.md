# Theme Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a flash-free, persistent light/dark theme and replace hard-coded layout colors with semantic tokens without changing the product's current behavior.

**Architecture:** A small pure `theme.js` module resolves and persists the theme. `main.jsx` applies `data-theme` before React renders. CSS custom properties define the palette, while the existing tracker remains responsible for the header toggle and application state.

**Tech Stack:** React 19, Vite 8, vanilla CSS, Node test runner, Lucide React.

## Global Constraints

- Keep the current dark visual identity; light mode uses an off-white page, white surfaces, charcoal text, and restrained borders.
- Do not add a provider, state library, component library, or runtime dependency.
- The storage key is exactly `recruiting-pipeline-theme-v1`.
- A stored manual choice overrides `prefers-color-scheme`.
- Apply the theme before `createRoot(...)` to avoid a first-paint flash.
- Preserve semantic stage/state identities, but consume theme-aware variables for their foreground/background pairs.
- Preserve keyboard focus, WCAG AA contrast, reduced-motion behavior, and existing mobile safe-area rules.
- Do not run a local product server. Rendered verification happens against the deployed GitHub Pages application after deployment.

---

## Task 1: Add pure theme resolution and pre-render initialization

**Files:**

- Create: `src/theme.js`
- Create: `src/theme.test.js`
- Modify: `src/main.jsx:1-10`
- Modify: `package.json:8-14`

- [ ] Write failing tests in `src/theme.test.js` for all resolution rules:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  getNextTheme,
  initializeTheme,
  resolveTheme,
} from './theme.js';

test('stored theme overrides the system preference', () => {
  assert.equal(resolveTheme({ storedTheme: 'light', systemPrefersDark: true }), 'light');
  assert.equal(resolveTheme({ storedTheme: 'dark', systemPrefersDark: false }), 'dark');
});

test('first visit follows the system preference', () => {
  assert.equal(resolveTheme({ storedTheme: null, systemPrefersDark: true }), 'dark');
  assert.equal(resolveTheme({ storedTheme: null, systemPrefersDark: false }), 'light');
});

test('invalid storage values are ignored', () => {
  assert.equal(resolveTheme({ storedTheme: 'sepia', systemPrefersDark: false }), 'light');
});

test('initializeTheme applies the resolved theme without persisting system choice', () => {
  const attributes = new Map();
  const root = { setAttribute: (name, value) => attributes.set(name, value) };
  const storage = { getItem: (key) => key === THEME_STORAGE_KEY ? null : null };
  const theme = initializeTheme({ root, storage, matchMedia: () => ({ matches: true }) });
  assert.equal(theme, 'dark');
  assert.equal(attributes.get('data-theme'), 'dark');
});

test('applyTheme persists a manual choice and getNextTheme toggles it', () => {
  const writes = [];
  const root = { setAttribute() {} };
  const storage = { setItem: (key, value) => writes.push([key, value]) };
  applyTheme('light', { root, storage });
  assert.deepEqual(writes, [[THEME_STORAGE_KEY, 'light']]);
  assert.equal(getNextTheme('light'), 'dark');
  assert.equal(getNextTheme('dark'), 'light');
});
```

- [ ] Run `node --test src/theme.test.js` and confirm it fails because `src/theme.js` does not exist.

- [ ] Implement `src/theme.js` with injectable browser dependencies so it stays testable:

```js
export const THEME_STORAGE_KEY = 'recruiting-pipeline-theme-v1';
const VALID_THEMES = new Set(['light', 'dark']);

export function resolveTheme({ storedTheme, systemPrefersDark }) {
  if (VALID_THEMES.has(storedTheme)) return storedTheme;
  return systemPrefersDark ? 'dark' : 'light';
}

export function getNextTheme(theme) {
  return theme === 'dark' ? 'light' : 'dark';
}

export function setThemeAttribute(theme, root = document.documentElement) {
  const resolved = VALID_THEMES.has(theme) ? theme : 'dark';
  root.setAttribute('data-theme', resolved);
  return resolved;
}

export function initializeTheme({
  root = document.documentElement,
  storage = window.localStorage,
  matchMedia = window.matchMedia.bind(window),
} = {}) {
  let storedTheme = null;
  try {
    storedTheme = storage.getItem(THEME_STORAGE_KEY);
  } catch {
    storedTheme = null;
  }
  const theme = resolveTheme({
    storedTheme,
    systemPrefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
  });
  return setThemeAttribute(theme, root);
}

export function applyTheme(theme, {
  root = document.documentElement,
  storage = window.localStorage,
} = {}) {
  const resolved = setThemeAttribute(theme, root);
  try {
    storage.setItem(THEME_STORAGE_KEY, resolved);
  } catch {
    // The UI still changes when storage is unavailable.
  }
  return resolved;
}
```

- [ ] In `src/main.jsx`, import `initializeTheme` and call it after CSS imports but before `createRoot(...)`:

```jsx
import { initializeTheme } from './theme.js';

initializeTheme();

createRoot(document.getElementById('root')).render(/* existing tree */);
```

- [ ] Add `src/theme.test.js` to the explicit `npm run test` file list in `package.json`.

- [ ] Run `node --test src/theme.test.js` and `npm run test`; expect all tests to pass.

- [ ] Commit:

```text
git add src/theme.js src/theme.test.js src/main.jsx package.json
git commit -m "feat: initialize persistent color theme"
```

## Task 2: Define the semantic theme token contract

**Files:**

- Modify: `src/index.css:1-170`
- Modify: `src/tracker.css:1-900`
- Modify: `src/visualSafety.test.js`

- [ ] Add a failing static test in `src/visualSafety.test.js` that requires both theme palettes and the full core token contract:

```js
test('light and dark themes expose the shared semantic token contract', () => {
  const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');
  for (const selector of [':root', ':root[data-theme="dark"]', ':root[data-theme="light"]']) {
    assert.match(css, new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  for (const token of [
    '--color-page', '--color-surface', '--color-surface-muted', '--color-surface-selected',
    '--color-text', '--color-text-secondary', '--color-text-muted', '--color-border',
    '--color-border-strong', '--color-focus', '--color-accent', '--color-link',
    '--color-success', '--color-warning', '--color-danger', '--color-input-bg',
  ]) {
    assert.match(css, new RegExp(`${token}\\s*:`), token);
  }
});
```

- [ ] Run `node --test src/visualSafety.test.js`; expect the new assertion to fail.

- [ ] Define these exact base palettes at the top of `src/index.css`:

```css
:root,
:root[data-theme="dark"] {
  color-scheme: dark;
  --color-page: #15181e;
  --color-surface: #1e222b;
  --color-surface-elevated: #242a34;
  --color-surface-muted: #1a1e26;
  --color-surface-deep: #101319;
  --color-surface-selected: #28313d;
  --color-text: #edeef0;
  --color-text-secondary: #aab0bc;
  --color-text-muted: #8b92a0;
  --color-text-faint: #666d7a;
  --color-text-inverted: #16191f;
  --color-border-subtle: #232833;
  --color-border: #2b303b;
  --color-border-strong: #3d424d;
  --color-focus: #67c4cf;
  --color-accent: #e8a33d;
  --color-link: #67c4cf;
  --color-success: #78c69a;
  --color-warning: #e8a33d;
  --color-danger: #d77a6c;
  --color-offer: #78c69a;
  --color-input-bg: #171b22;
  --color-button-bg: #edeef0;
  --color-button-text: #16191f;
  --color-overlay: rgb(7 9 12 / 72%);
  --shadow-elevated: 0 18px 50px rgb(0 0 0 / 32%);
}

:root[data-theme="light"] {
  color-scheme: light;
  --color-page: #f6f7f9;
  --color-surface: #ffffff;
  --color-surface-elevated: #ffffff;
  --color-surface-muted: #f0f2f5;
  --color-surface-deep: #e9edf2;
  --color-surface-selected: #e8f2f4;
  --color-text: #171a20;
  --color-text-secondary: #3f4754;
  --color-text-muted: #667080;
  --color-text-faint: #7d8694;
  --color-text-inverted: #ffffff;
  --color-border-subtle: #e7eaf0;
  --color-border: #d8dde5;
  --color-border-strong: #b8c0cc;
  --color-focus: #176b75;
  --color-accent: #a85d00;
  --color-link: #176b75;
  --color-success: #2f754d;
  --color-warning: #9a5900;
  --color-danger: #a13f32;
  --color-offer: #2f754d;
  --color-input-bg: #ffffff;
  --color-button-bg: #171a20;
  --color-button-text: #ffffff;
  --color-overlay: rgb(25 29 36 / 28%);
  --shadow-elevated: 0 18px 45px rgb(31 38 49 / 16%);
}
```

- [ ] Change the global `html`, `body`, buttons, links, selection, and focus rules to consume tokens. The minimum focus rule is:

```css
:where(button, a, input, select, textarea, summary):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}
```

- [ ] Replace layout-neutral literals in `src/tracker.css` using this mapping:

| Current literal | Token |
| --- | --- |
| `#15181E` / `#15181e` | `var(--color-page)` |
| `#1E222B` / `#1e222b` | `var(--color-surface)` |
| `#101319` / `#101319` | `var(--color-surface-deep)` |
| `#EDEEF0` / `#edeef0` | `var(--color-text)` |
| `#AAB0BC` / `#aab0bc` | `var(--color-text-secondary)` |
| `#8B92A0` / `#8b92a0` | `var(--color-text-muted)` |
| `#666D7A` / `#666d7a` | `var(--color-text-faint)` |
| `#2B303B` / `#2b303b` | `var(--color-border)` |
| `#3D424D` / `#3d424d` | `var(--color-border-strong)` |
| `#E8A33D` / `#e8a33d` | `var(--color-warning)` |
| `#C56B5D` / `#c56b5d` | `var(--color-danger)` |

- [ ] Keep alpha fills theme-aware by using `color-mix`, for example:

```css
.sync-badge[data-status="failed"] {
  color: var(--color-danger);
  border-color: var(--color-danger);
  background: color-mix(in srgb, var(--color-danger) 10%, transparent);
}
```

- [ ] Run `node --test src/visualSafety.test.js`; expect it to pass.

- [ ] Commit:

```text
git add src/index.css src/tracker.css src/visualSafety.test.js
git commit -m "feat: define semantic theme tokens"
```

## Task 3: Wire the header toggle and migrate shared JSX styles

**Files:**

- Modify: `src/RecruitingPipelineTracker.jsx:1-80`
- Modify: `src/RecruitingPipelineTracker.jsx:905-1015`
- Modify: `src/RecruitingPipelineTracker.jsx:2010-2190`
- Modify: `src/RecruitingPipelineTracker.jsx:2932-2960`
- Modify: `src/tracker.css`
- Modify: `src/visualSafety.test.js`

- [ ] Add failing static assertions for the toggle and for removal of hard-coded shell colors:

```js
test('tracker exposes an accessible persistent theme toggle', () => {
  const source = readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');
  assert.match(source, /aria-label=.*(светл|т[её]мн)/iu);
  assert.match(source, /applyTheme\(/);
  assert.doesNotMatch(source, /function Shell[\s\S]{0,500}background:\s*['"]#15181E['"]/i);
});
```

- [ ] Run `node --test src/visualSafety.test.js`; expect failure.

- [ ] Import `Moon`, `Sun`, `applyTheme`, `getNextTheme`, and read the already-applied root theme once during tracker initialization:

```jsx
const [theme, setTheme] = useState(
  () => document.documentElement.getAttribute('data-theme') || 'dark',
);

const toggleTheme = () => {
  setTheme((current) => applyTheme(getNextTheme(current)));
};
```

- [ ] Extend `Header` to accept `theme` and `onToggleTheme`, and add this control near reload/settings:

```jsx
<button
  type="button"
  className="icon-button header-theme-toggle"
  onClick={onToggleTheme}
  aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
  title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
>
  {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
</button>
```

- [ ] Pass `theme` and `toggleTheme` from the tracker to `Header`. Do not duplicate theme state in `Header`.

- [ ] Replace `Shell`, `Header`, `Nav`, `ProcessRow`, `BlockerRow`, `ProcessCard`, `SyncBadge`, `ProcessIdentity`, `StatePill`, `inputStyle`, and `secondaryButtonStyle` neutral inline literals with CSS classes or `var(--token)` values. Inline layout dimensions may remain; inline hex/rgb colors may not.

- [ ] Give status components data attributes instead of constructing theme-specific alpha colors in JSX:

```jsx
<span className="sync-badge" data-status={failed ? 'failed' : 'pending'}>
  {/* existing icon and label */}
</span>
```

- [ ] Run `node --test src/visualSafety.test.js`, `npm run lint`, and `npm run build`; expect all to pass.

- [ ] Commit:

```text
git add src/RecruitingPipelineTracker.jsx src/tracker.css src/visualSafety.test.js
git commit -m "feat: add application theme toggle"
```

## Task 4: Complete the color migration across all primary surfaces

**Files:**

- Modify: `src/RecruitingPipelineTracker.jsx`
- Modify: `src/tracker.css`
- Modify: `src/index.css`
- Modify: `src/visualSafety.test.js`

- [ ] Add a static regression test that rejects raw neutral palette values in JSX while allowing stage configuration to retain semantic identity values:

```js
test('layout components do not hard-code the legacy neutral palette', () => {
  const source = readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');
  const componentSource = source.slice(source.indexOf('function Shell'));
  assert.doesNotMatch(
    componentSource,
    /#(?:15181e|1e222b|101319|edeef0|aab0bc|8b92a0|666d7a|2b303b|3d424d)\b/i,
  );
});
```

- [ ] Run `node --test src/visualSafety.test.js`; expect failure and use the reported literals as the migration checklist.

- [ ] Migrate every primary surface: Today, funnel columns, statistics, import, diagnostics, process form, toasts, overflow/popover surfaces, blocker/pause/lost forms, empty/error/loading states, and mobile navigation.

- [ ] Use semantic aliases rather than weakening the test. The expected component contract is:

```css
.surface { background: var(--color-surface); border-color: var(--color-border); }
.surface-muted { background: var(--color-surface-muted); }
.text-secondary { color: var(--color-text-secondary); }
.text-muted { color: var(--color-text-muted); }
.danger-text { color: var(--color-danger); }
.warning-text { color: var(--color-warning); }
.external-link { color: var(--color-link); }
```

- [ ] Verify there is no horizontal overflow introduced at existing mobile breakpoints by retaining current `min-width: 0`, wrapping, and safe-area rules.

- [ ] Run `rg -n "#(15181e|1e222b|101319|edeef0|aab0bc|8b92a0|666d7a|2b303b|3d424d)" src/RecruitingPipelineTracker.jsx -i`; expect no matches below the configuration/constants section.

- [ ] Run `npm run test`, `npm run lint`, and `npm run build`; expect all to pass.

- [ ] Commit:

```text
git add src/RecruitingPipelineTracker.jsx src/index.css src/tracker.css src/visualSafety.test.js
git commit -m "refactor: theme all tracker surfaces"
```

## Task 5: Verify theme behavior after cloud deployment

**Files:**

- Modify only if verification finds a defect: `src/theme.js`, `src/index.css`, `src/tracker.css`, `src/RecruitingPipelineTracker.jsx`

- [ ] Run the complete repository checks:

```text
npm run test
npm run lint
npm run build
```

Expected: all commands exit with code `0`; Vite emits `dist/` without errors.

- [ ] Deploy through the existing GitHub Pages workflow and verify the cloud application at these viewport/theme combinations:

| Viewport | Theme | Checks |
| --- | --- | --- |
| `1440 × 900` | dark | current identity preserved, no unreadable surfaces |
| `1440 × 900` | light | every primary surface themed, no dark orphan panels |
| `390 × 844` | both | no horizontal overflow; header toggle reachable |

- [ ] Reload after selecting light, then dark; confirm the saved theme applies before React content appears.

- [ ] Clear `recruiting-pipeline-theme-v1`; confirm the next load follows the browser/OS preference without writing a manual choice.

- [ ] Keyboard through the header and form controls; confirm a visible 2px focus ring in both themes.

- [ ] Check browser console; expect no runtime, hydration, or accessibility warnings introduced by the theme change.

- [ ] If verification required fixes, add a focused regression test, rerun all three repository commands, and commit:

```text
git add src/theme.js src/theme.test.js src/index.css src/tracker.css src/RecruitingPipelineTracker.jsx src/visualSafety.test.js
git commit -m "fix: polish theme behavior after cloud QA"
```
