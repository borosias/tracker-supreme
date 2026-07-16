import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('./tracker.css', import.meta.url), 'utf8');
const indexCss = fs.readFileSync(new URL('./index.css', import.meta.url), 'utf8');
const trackerSource = fs.readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');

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
