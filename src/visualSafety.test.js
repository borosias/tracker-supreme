import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('./tracker.css', import.meta.url), 'utf8');
const trackerSource = fs.readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');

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
