import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('./tracker.css', import.meta.url), 'utf8');
const indexCss = fs.readFileSync(new URL('./index.css', import.meta.url), 'utf8');
const trackerSource = fs.readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');
const workspaceCss = fs.readFileSync(new URL('./processWorkspace.css', import.meta.url), 'utf8');
const workspaceSource = fs.readFileSync(new URL('./processWorkspace.jsx', import.meta.url), 'utf8');

function parseHex(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `${hex} should be a six-digit hex color`);
  return hex.slice(1).match(/.{2}/g).map((channel) => Number.parseInt(channel, 16) / 255);
}

function relativeLuminance(hex) {
  const [red, green, blue] = parseHex(hex).map((channel) => (
    channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  ));
  return (0.2126 * red) + (0.7152 * green) + (0.0722 * blue);
}

function contrastRatio(first, second) {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

function themeTokens(selector) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const declarations = indexCss.match(new RegExp(`${escapedSelector}\\s*\\{([\\s\\S]*?)\\}`))?.[1];
  assert.ok(declarations, `${selector} declarations should exist`);
  return Object.fromEntries(
    [...declarations.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)]
      .map(([, token, value]) => [token, value.trim()]),
  );
}

test('light and dark themes expose the shared semantic token contract', () => {
  for (const selector of [':root', ':root[data-theme="dark"]', ':root[data-theme="light"]']) {
    assert.ok(indexCss.includes(selector), `${selector} should be defined`);
  }
  for (const token of [
    '--color-page', '--color-surface', '--color-surface-muted', '--color-surface-selected',
    '--color-text', '--color-text-secondary', '--color-text-muted', '--color-border',
    '--color-border-strong', '--color-focus', '--color-accent', '--color-link',
    '--color-success', '--color-warning', '--color-danger', '--color-input-bg',
  ]) {
    assert.match(indexCss, new RegExp(`${token}\\s*:`), token);
  }
  assert.match(indexCss, /body\s*\{[\s\S]*background:\s*var\(--color-page\)/);
});

test('light theme uses the calm correction palette with accessible boundaries', () => {
  const light = themeTokens(':root[data-theme="light"]');
  const expected = {
    '--color-page': '#eef0f2',
    '--color-surface': '#f7f8fa',
    '--color-surface-elevated': '#fbfcfd',
    '--color-surface-muted': '#e9edf0',
    '--color-surface-deep': '#e1e6ea',
    '--color-surface-selected': '#e2ecee',
    '--color-text': '#26303a',
    '--color-text-secondary': '#495462',
    '--color-text-muted': '#5f6b78',
    '--color-text-faint': '#66717f',
    '--color-border': '#cbd2d9',
    '--color-border-strong': '#84909e',
    '--color-focus': '#236f77',
    '--color-accent': '#236f77',
    '--color-warning': '#8a5a13',
    '--color-button-bg': '#2f3944',
  };

  for (const [token, value] of Object.entries(expected)) {
    assert.equal(light[token], value, `${token} should match the correction spec`);
  }

  assert.notEqual(light['--color-accent'], light['--color-warning']);
  assert.ok(
    contrastRatio(light['--color-text-faint'], light['--color-surface']) >= 4.5,
    'faint text should meet 4.5:1 against the main surface',
  );
  assert.ok(
    contrastRatio(light['--color-border-strong'], light['--color-surface']) >= 3,
    'strong borders should meet 3:1 against the main surface',
  );
});

test('dark theme keeps selection accent distinct from warning', () => {
  const dark = themeTokens(':root[data-theme="dark"]');
  assert.notEqual(dark['--color-accent'], dark['--color-warning']);
  assert.equal(dark['--color-accent'], dark['--color-focus']);
});

test('body uses the shared UI font stack', () => {
  assert.match(indexCss, /body\s*\{[\s\S]*?font-family:\s*var\(--font-ui\)\s*;/);
});

test('tracker exposes an accessible persistent theme toggle', () => {
  assert.match(trackerSource, /aria-label=\{theme === 'dark' \? 'Включить светлую тему' : 'Включить тёмную тему'\}/);
  assert.match(trackerSource, /applyTheme\(/);
  const componentSource = trackerSource.slice(trackerSource.indexOf('function Shell'));
  assert.doesNotMatch(
    componentSource,
    /#(?:15181e|1e222b|101319|edeef0|aab0bc|8b92a0|666d7a|2b303b|3d424d)\b/i,
  );
});

test('mobile app navigation wraps instead of clipping off-screen tabs', () => {
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*\.app-tabs\s*\{[\s\S]*flex-wrap:\s*wrap/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*\.app-tabs\s*\{[\s\S]*overflow-x:\s*visible/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*\.app-tabs\s*>\s*button\s*\{[\s\S]*flex:\s*1\s+1\s+calc\(50%\s*-\s*0\.25rem\)/);
});

test('funnel rendering keeps operational groups and expansion bounded', () => {
  assert.match(trackerSource, /className="funnel-group-toolbar"/);
  assert.match(trackerSource, /FUNNEL_PAGE_SIZE/);
  assert.match(trackerSource, /!isOpen\s*&&\s*\(/);
  assert.match(trackerSource, /visibleExpandedItems\.map/);
  assert.match(trackerSource, /className="stage-folder-head"[\s\S]*onMouseEnter=/);
  assert.match(trackerSource, /stageVisibleLimits/);
  assert.doesNotMatch(trackerSource, /key=\{`\$\{stageKey\}:[^`]*isOpen/);
  assert.match(trackerSource, /const closeOpenStage[\s\S]*clearHoverTimers\(\)/);
});

test('expanded funnel overlay avoids expensive backdrop filtering', () => {
  const expandedRule = css.match(/\.stage-folder-expanded\s*\{([\s\S]*?)\}/)?.[1] || '';
  assert.ok(expandedRule, 'stage-folder-expanded rule should exist');
  assert.doesNotMatch(expandedRule, /backdrop-filter/);
  assert.match(css, /\.funnel-group-toolbar\s*\{/);
  assert.match(css, /\.stage-folder-show-more\s*\{/);
});

test('process rows keep navigation, source, and quick actions as sibling controls', () => {
  assert.match(workspaceSource, /className="process-list-item__open"/);
  assert.match(workspaceSource, /className="process-list-item__source"/);
  assert.match(workspaceSource, /className="process-action-rail"/);
  assert.match(workspaceSource, /target="_blank"/);
  assert.match(workspaceSource, /rel="noreferrer"/);
  assert.doesNotMatch(workspaceSource, /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*<a\b/);
  assert.doesNotMatch(workspaceSource, /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<button\b/);
});

test('adaptive process workspace replaces the overlay drawer', () => {
  assert.doesNotMatch(trackerSource, /function ProcessDrawer/);
  assert.doesNotMatch(trackerSource, /drawer-backdrop/);
  assert.match(trackerSource, /className="process-workspace"/);
  assert.match(workspaceCss, /@media\s*\(min-width:\s*1100px\)/);
  assert.match(workspaceCss, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+clamp\(420px,\s*36vw,\s*640px\)/);
});

test('process inspector owns the available viewport without fixed chrome subtraction', () => {
  assert.doesNotMatch(workspaceCss, /100svh\s*-\s*(?:132px|118px)/);

  const detailScrollRule = workspaceCss.match(/\.process-detail__scroll\s*\{([\s\S]*?)\}/)?.[1] || '';
  assert.match(detailScrollRule, /flex:\s*1\s+1\s+auto/);
  assert.match(detailScrollRule, /min-height:\s*0/);

  const wideWorkspaceRule = workspaceCss.match(
    /@media\s*\(min-width:\s*1100px\)[\s\S]*?\.process-workspace\s*\{([\s\S]*?)\}/,
  )?.[1] || '';
  assert.match(wideWorkspaceRule, /align-items:\s*start/);
  assert.match(wideWorkspaceRule, /gap:\s*1rem/);
  assert.match(wideWorkspaceRule, /padding-inline:\s*1rem/);

  const wideDetailRule = workspaceCss.match(
    /@media\s*\(min-width:\s*1100px\)[\s\S]*?\.process-detail\s*\{([\s\S]*?)\}/,
  )?.[1] || '';
  assert.match(wideDetailRule, /height:\s*var\(--process-detail-viewport-height\)/);
  assert.match(wideDetailRule, /position:\s*sticky/);
  assert.match(wideDetailRule, /top:\s*1rem/);

  assert.match(
    workspaceCss,
    /@media\s*\(min-width:\s*1100px\)[\s\S]*?\.process-detail__back\s*\{[\s\S]*?display:\s*none/,
  );
  assert.match(workspaceSource, /PROCESS_WORKSPACE_QUERY/);
  assert.match(workspaceSource, /--process-detail-viewport-height/);
});

test('process inspector measurement follows viewport lifecycle and cleans up', () => {
  assert.match(workspaceSource, /useLayoutEffect/);
  assert.match(workspaceSource, /useRef/);
  assert.match(workspaceSource, /import\s*\{PROCESS_WORKSPACE_QUERY\}\s*from\s*'\.\/processWorkspaceState\.js'/);
  assert.match(workspaceSource, /requestAnimationFrame/);
  assert.match(workspaceSource, /addEventListener\('resize'/);
  assert.match(workspaceSource, /addEventListener\('scroll'/);
  assert.match(workspaceSource, /document\.fonts/);
  assert.match(workspaceSource, /removeEventListener\('resize'/);
  assert.match(workspaceSource, /removeEventListener\('scroll'/);
  assert.match(workspaceSource, /cancelAnimationFrame/);
  assert.match(workspaceSource, /removeProperty\('--process-detail-viewport-height'\)/);
});

test('wide process inspector header keeps title and edit action in visible columns', () => {
  const wideHeaderRule = workspaceCss.match(
    /@media\s*\(min-width:\s*1100px\)[\s\S]*?\.process-detail__header\s*\{([\s\S]*?)\}/,
  )?.[1] || '';

  assert.match(wideHeaderRule, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
});

test('mobile process detail has safe touch targets and a safe-area action bar', () => {
  assert.match(workspaceCss, /min-height:\s*44px/);
  assert.match(workspaceCss, /env\(safe-area-inset-bottom\)/);
  assert.match(workspaceSource, /className="process-detail__mobile-actions"/);
  assert.match(workspaceSource, /aria-label="Назад к списку процессов"/);
});

test('imported drafts expose non-persistent field warnings for review', () => {
  assert.match(trackerSource, /importMeta:\s*\{/);
  assert.match(trackerSource, /field-warning/);
  assert.match(trackerSource, /draft\.importMeta\?\.fieldWarnings/);
  assert.match(trackerSource, /className="import-confidence"/);
});
