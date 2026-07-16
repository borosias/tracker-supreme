# Djinni Paste-First Import Quality Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Djinni URL/text import reliably produce a reviewable process draft without adding scraping, while clearly identifying uncertain fields and preserving safe default-role behavior.

**Architecture:** A small frontend helper detects LinkedIn/Djinni URLs in either input without overriding explicit unknown-source choices. Apps Script normalizes copied text, extracts independent labelled fields in English/Ukrainian/Russian, assigns confidence, and returns field-level warnings. Import-only metadata stays in the React draft for review and is removed by the existing `cleanProcess` whitelist before persistence.

**Tech Stack:** React 19, Vite 8, Google Apps Script V8, Node test runner, existing Apps Script web endpoint.

## Global Constraints

- No Djinni scraper, authenticated request, browser extension, proxy, Apify actor, or new backend service.
- Apps Script parses only the URL and raw text supplied by the user.
- Preserve the exact original `sourceUrl` and `sourceRawText` in every draft, including fallbacks.
- Support English, Ukrainian, and Russian labels.
- Reject masked (`***** ***`), placeholder-only, punctuation-only, and unavailable values before assigning fields.
- Never derive the vacancy `role` from `recruiterTitle`.
- When vacancy role is missing or invalid, use exactly `Senior Frontend Developer`.
- URL-only import remains non-blocking and low-confidence.
- Existing LinkedIn import, diagnostics, optimistic save, and Apps Script contracts must continue to work.
- Implement the theme-foundation plan before final UI styling so warnings consume semantic tokens.
- Do not run a local product or scraper server. Rendered verification happens against the deployed cloud application.

---

## Task 1: Auto-detect source type from either import field

**Files:**

- Create: `src/sourceImport.js`
- Create: `src/sourceImport.test.js`
- Modify: `src/RecruitingPipelineTracker.jsx:432-445`
- Modify: `src/RecruitingPipelineTracker.jsx:1703-1765`
- Modify: `package.json:8-14`

- [ ] Write failing tests for recognized domains and non-destructive fallback:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImportSource, updateImportInput } from './sourceImport.js';

test('detects Djinni and LinkedIn URLs in either field', () => {
  assert.equal(detectImportSource('https://djinni.co/jobs/123-senior-frontend/'), 'djinni');
  assert.equal(detectImportSource('Message copied from https://www.linkedin.com/in/example'), 'linkedin');
});

test('unknown text does not override the current source selection', () => {
  assert.equal(detectImportSource('Senior Frontend Developer at Acme'), null);
  assert.equal(updateImportInput({ sourceType: 'djinni', url: '', rawText: '' }, 'rawText', 'plain text').sourceType, 'djinni');
});

test('updating either field switches to a recognized source', () => {
  const state = { sourceType: 'linkedin', url: '', rawText: '' };
  assert.equal(updateImportInput(state, 'url', 'https://djinni.co/jobs/123-role').sourceType, 'djinni');
});
```

- [ ] Run `node --test src/sourceImport.test.js`; expect failure because the module does not exist.

- [ ] Implement the exact public interface:

```js
export function detectImportSource(value) {
  const text = String(value || '').toLowerCase();
  if (/(?:^|\W)(?:www\.)?djinni\.co(?:\W|$)/.test(text)) return 'djinni';
  if (/(?:^|\W)(?:[a-z]{2,3}\.)?linkedin\.com(?:\W|$)/.test(text)) return 'linkedin';
  return null;
}

export function updateImportInput(state, key, value) {
  const next = { ...state, [key]: value };
  const detected = detectImportSource(`${next.url || ''}\n${next.rawText || ''}`);
  return detected ? { ...next, sourceType: detected } : next;
}
```

- [ ] In `ImportView`, replace the generic setter for URL/raw text with `updateImportInput(current, key, value)`. Keep the segmented source selector as an explicit manual override.

- [ ] Update the helper copy to say: `Для Djinni достаточно URL, но вставленный текст вакансии или переписки даст более точные поля. Страница не скрапится.`

- [ ] Add `src/sourceImport.test.js` to the explicit `npm run test` list.

- [ ] Run the focused test and full suite; expect all to pass.

- [ ] Commit:

```text
git add src/sourceImport.js src/sourceImport.test.js src/RecruitingPipelineTracker.jsx package.json
git commit -m "feat: detect recruiting import sources"
```

## Task 2: Add generic imported-text cleanup and Djinni normalization

**Files:**

- Modify: `apps-script/Code.gs:1230-1315`
- Modify: `apps-script/Code.test.cjs:400-450`

- [ ] Add failing Apps Script tests for cleanup and boilerplate removal:

```js
test('cleans masked and placeholder imported values', () => {
  const { cleanImportedText_ } = loadAppsScript();
  assert.equal(cleanImportedText_('***** *** ********'), '');
  assert.equal(cleanImportedText_('N/A'), '');
  assert.equal(cleanImportedText_('---'), '');
  assert.equal(cleanImportedText_('Senior Frontend Developer'), 'Senior Frontend Developer');
  assert.equal(cleanImportedText_('$5000–6000'), '$5000–6000');
});

test('normalizes Djinni text and removes common platform boilerplate', () => {
  const { normalizeDjinniLines_ } = loadAppsScript();
  const lines = Array.from(normalizeDjinniLines_(`
    Apply
    Published 2 days ago

    Senior Frontend Developer
    Company: Acme Labs
    125 views
  `));
  assert.deepEqual(lines, ['Senior Frontend Developer', 'Company: Acme Labs']);
});
```

- [ ] Run `node --test apps-script/Code.test.cjs`; expect failure because the helpers do not exist.

- [ ] Introduce `cleanImportedText_` and make `cleanLinkedinText_` delegate to it:

```js
function cleanImportedText_(value) {
  const text = textValue_(value).trim().replace(/\s+/g, ' ');
  const normalized = text.toLowerCase();
  const compact = normalized.replace(/\s+/g, '');
  if (!text || /^\*+$/.test(compact)) return '';
  if (/^(?:n\/a|n\.a\.|not available|unavailable|null|undefined|unknown|неизвестно|невідомо|-+)$/i.test(normalized)) return '';
  if (!/[0-9a-zа-яёіїєґ]/i.test(text)) return '';
  return text;
}

function cleanLinkedinText_(value) {
  return cleanImportedText_(value);
}
```

- [ ] Implement `isDjinniBoilerplateLine_` and `normalizeDjinniLines_`. Ignore exact or patterned navigation/action lines for Apply/Откликнуться/Відгукнутися, Published/Опубликовано/Опубліковано, views/просмотров/переглядів, login/navigation, share/save, and standalone work-format markers (`remote`, `office`, `hybrid`, `удалённо`, `віддалено`) only when they are not labelled location values.

- [ ] Normalization removes carriage returns, trims whitespace, collapses repeated blank lines, cleans values, removes duplicate adjacent lines, and returns a new array without mutating input.

- [ ] Do not remove arbitrary prose containing words such as `remote` or `apply`; boilerplate matching is anchored to known short lines.

- [ ] Run `node --test apps-script/Code.test.cjs`; expect all tests to pass.

- [ ] Commit:

```text
git add apps-script/Code.gs apps-script/Code.test.cjs
git commit -m "refactor: normalize imported recruiting text"
```

## Task 3: Parse independent multilingual Djinni fields

**Files:**

- Modify: `apps-script/Code.gs:1254-1350`
- Modify: `apps-script/Code.test.cjs`

- [ ] Add one table-driven parser test with English, Ukrainian, and Russian fixtures:

```js
test('parses multilingual labelled Djinni vacancy fields independently', () => {
  const { parseDjinniSource_ } = loadAppsScript();
  const fixtures = [
    {
      text: `Vacancy: Senior Frontend Developer
Company: Acme Labs
Recruiter: Anna Smith
Recruiter role: Talent Partner
Location: Remote, EU
Salary: $5000–6000`,
      expected: { title: 'Senior Frontend Developer', companyName: 'Acme Labs', recruiterName: 'Anna Smith', recruiterTitle: 'Talent Partner', location: 'Remote, EU', salary: '$5000–6000' },
    },
    {
      text: `Вакансія: Senior Frontend Developer
Компанія: Acme Labs
Рекрутер: Анна
Посада рекрутера: Talent Partner
Локація: Віддалено, Європа
Зарплата: 5000–6000 USD`,
      expected: { title: 'Senior Frontend Developer', companyName: 'Acme Labs', recruiterName: 'Анна', recruiterTitle: 'Talent Partner', location: 'Віддалено, Європа', salary: '5000–6000 USD' },
    },
    {
      text: `Вакансия: Senior Frontend Developer
Компания: Acme Labs
Рекрутер: Анна
Должность рекрутера: Talent Partner
Локация: Удалённо, Европа
Зарплата: 5000–6000 USD`,
      expected: { title: 'Senior Frontend Developer', companyName: 'Acme Labs', recruiterName: 'Анна', recruiterTitle: 'Talent Partner', location: 'Удалённо, Европа', salary: '5000–6000 USD' },
    },
  ];
  fixtures.forEach(({ text, expected }) => {
    const result = parseDjinniSource_('https://djinni.co/jobs/123-role/', text);
    Object.entries(expected).forEach(([key, value]) => assert.equal(result.processDraft[key], value));
    assert.equal(result.processDraft.role, 'Senior Frontend Developer');
  });
});
```

- [ ] Add explicit regression tests:

```js
test('never promotes recruiter role to vacancy role', () => {
  const { parseDjinniSource_ } = loadAppsScript();
  const result = parseDjinniSource_('', 'Recruiter: Anna\nRecruiter role: Talent Partner');
  assert.equal(result.processDraft.recruiterTitle, 'Talent Partner');
  assert.equal(result.processDraft.role, 'Senior Frontend Developer');
});

test('masked vacancy role falls back to the target role', () => {
  const { parseDjinniSource_ } = loadAppsScript();
  const result = parseDjinniSource_('', 'Vacancy: ***** *** ********\nCompany: Acme');
  assert.equal(result.processDraft.role, 'Senior Frontend Developer');
  assert.notEqual(result.processDraft.title, '***** *** ********');
});

test('URL-only Djinni import removes numeric job id from the slug title', () => {
  const { parseDjinniSource_ } = loadAppsScript();
  const result = parseDjinniSource_('https://djinni.co/jobs/123456-senior-frontend-developer/', '');
  assert.equal(result.processDraft.title, 'Senior Frontend Developer');
  assert.equal(result.confidence, 'low');
});
```

- [ ] Run `node --test apps-script/Code.test.cjs`; expect failure.

- [ ] Replace `parseDjinni_` with `parseDjinniSource_(url, rawText)`. Keep a temporary compatibility wrapper only if another call site still needs it:

```js
function parseDjinni_(url, rawText) {
  return parseDjinniSource_(url, rawText).processDraft;
}
```

- [ ] Define labelled extraction groups exactly:

| Field | Labels |
| --- | --- |
| vacancy title | `Vacancy`, `Position`, `Job`, `Вакансия`, `Позиция`, `Вакансія`, `Посада` |
| company | `Company`, `Client`, `Компания`, `Клиент`, `Компанія`, `Клієнт` |
| recruiter name | `Recruiter`, `HR`, `Рекрутер` |
| recruiter title | `Recruiter role`, `Recruiter title`, `Должность рекрутера`, `Роль рекрутера`, `Посада рекрутера`, `Позиція рекрутера` |
| location | `Location`, `Work location`, `Локация`, `Местоположение`, `Локація`, `Місце роботи` |
| salary | `Salary`, `Compensation`, `Зарплата`, `Компенсация`, `Зарплатня`, `Винагорода` |

- [ ] Do not treat bare `Role` as a vacancy label because copied recruiter messages commonly use it ambiguously.

- [ ] Use `extractDjinniLabeledValue_(lines, labels)` to return both value and consumed line index. Unlabelled title selection ignores consumed labels and boilerplate, then accepts the first useful line between 5 and 140 characters. Do not infer company or recruiter from arbitrary prose.

- [ ] Implement `titleFromDjinniUrl_` by decoding the final path segment, removing a leading numeric job ID plus separators, replacing hyphens/underscores with spaces, cleaning the value, and title-casing only ASCII words without changing Cyrillic casing.

- [ ] Salary fallback scans unconsumed lines for `$`, `€`, `USD`, `EUR`, `грн`, `UAH`, or a numeric range followed by a currency. Location has no unlabelled fallback to avoid false positives.

- [ ] Return this exact shape:

```js
{
  processDraft: {
    title,
    companyName,
    role: cleanImportedText_(vacancyTitle) || DEFAULT_TARGET_ROLE,
    recruiterName,
    recruiterTitle,
    sourceType: 'djinni',
    sourceUrl: url || '',
    sourceRawText: rawText || '',
    hiringStage: 'application',
    workState: 'action_required',
    salary,
    location,
    nextActionType: 'follow_up',
    nextActionNote: 'Проверить импорт Djinni и написать или ответить',
  },
  confidence,
  warnings,
  fieldWarnings,
  extractedFields: { title: Boolean(vacancyTitle), companyName: Boolean(companyName), recruiterName: Boolean(recruiterName), recruiterTitle: Boolean(recruiterTitle), salary: Boolean(salary), location: Boolean(location), context: Boolean(context) },
}
```

- [ ] `context` is the first useful unconsumed prose line after the title. It remains reviewable through preserved `sourceRawText`; do not add a new Sheet column in this increment.

- [ ] Run Apps Script tests and commit:

```text
git add apps-script/Code.gs apps-script/Code.test.cjs
git commit -m "feat: parse multilingual Djinni imports"
```

## Task 4: Compute confidence and field-level warnings deterministically

**Files:**

- Modify: `apps-script/Code.gs`
- Modify: `apps-script/Code.test.cjs`

- [ ] Write failing tests for all confidence levels:

```js
test('assigns deterministic Djinni confidence and field warnings', () => {
  const { parseDjinniSource_ } = loadAppsScript();
  const high = parseDjinniSource_('', 'Vacancy: Senior Frontend Developer\nCompany: Acme\nRecruiter: Anna');
  const medium = parseDjinniSource_('', 'Vacancy: Senior Frontend Developer\nCompany: Acme');
  const low = parseDjinniSource_('https://djinni.co/jobs/123-senior-frontend-developer/', '');

  assert.equal(high.confidence, 'high');
  assert.equal(medium.confidence, 'medium');
  assert.equal(low.confidence, 'low');
  assert.equal(low.fieldWarnings.companyName, 'Компания не определена — проверь поле вручную.');
  assert.equal(low.fieldWarnings.recruiterName, 'Рекрутер не определён — это нормально для URL-only импорта.');
});
```

- [ ] Implement the confidence rule exactly:

1. `high`: a labelled or useful-line vacancy title plus at least two reliable non-title fields among company, recruiter, salary, and location.
2. `medium`: a labelled or useful-line vacancy title plus one reliable non-title field.
3. `low`: URL-slug title, generic fallback, or title without another reliable field.

- [ ] URL slug never raises confidence above `low`. A masked/invalid labelled value does not count as reliable.

- [ ] Return `warnings` as an array of readable summary strings for backward-compatible ImportView rendering, and `fieldWarnings` as a keyed object using only `title`, `companyName`, `role`, `recruiterName`, `recruiterTitle`, `salary`, and `location`.

- [ ] Always add a `role` warning when `DEFAULT_TARGET_ROLE` was used: `Позиция не определена; подставлен рабочий дефолт Senior Frontend Developer.`

- [ ] Run `node --test apps-script/Code.test.cjs`; expect all tests to pass.

- [ ] Commit:

```text
git add apps-script/Code.gs apps-script/Code.test.cjs
git commit -m "feat: report Djinni import confidence"
```

## Task 5: Integrate the richer parser with `importSource_` diagnostics

**Files:**

- Modify: `apps-script/Code.gs:513-620`
- Modify: `apps-script/Code.test.cjs`

- [ ] Add an integration test using the existing `loadAppsScript` pattern and diagnostic persistence stub:

```js
test('Djinni import returns parser confidence, field warnings, and preserved source', () => {
  const api = loadAppsScript({
    Utilities: { getUuid: () => 'uuid' },
    console: { log() {}, warn() {}, error() {} },
  });
  api.persistDiagnostic_ = () => null;
  const rawText = 'Vacancy: Senior Frontend Developer\nCompany: Acme';
  const result = api.importSource_({
    sourceType: 'djinni',
    url: 'https://djinni.co/jobs/123-role/',
    rawText,
  });

  assert.equal(result.ok, true);
  assert.equal(result.confidence, 'medium');
  assert.equal(result.processDraft.sourceRawText, rawText);
  assert.equal(result.fieldWarnings.recruiterName.length > 0, true);
  assert.equal(result.diagnosticSummary.reasonCode, 'SUCCESS_DJINNI');
  assert.equal(result.diagnosticSummary.trace.at(-2).details.fields.companyName, true);
});
```

- [ ] Update only the Djinni branch in `importSource_`:

```js
const result = parseDjinniSource_(url, rawText);
processDraft = result.processDraft;
confidence = result.confidence;
warnings.push.apply(warnings, result.warnings);
fieldWarnings = result.fieldWarnings;
provider = 'parser';
reasonCode = 'SUCCESS_DJINNI';
message = 'Djinni обработан paste-first парсером';
addDiagnosticStage_(diagnostic, 'parse_source', 'success', reasonCode, message, Date.now() - parseStartedAt, {
  hasRawText: Boolean(rawText),
  confidence: confidence,
  fields: result.extractedFields,
});
```

- [ ] Initialize `fieldWarnings = {}` before source branching and add `fieldWarnings` to the response. Do not include raw text in diagnostics because the existing sanitizer intentionally excludes it.

- [ ] Preserve final normalization already applied by `importSource_`: IDs, source fields, stage, work state, next action, and created time.

- [ ] Run Apps Script tests, then `npm run test`; expect all tests to pass.

- [ ] Commit:

```text
git add apps-script/Code.gs apps-script/Code.test.cjs
git commit -m "feat: expose Djinni import diagnostics"
```

## Task 6: Show import confidence and warnings beside editable fields

**Files:**

- Modify: `src/RecruitingPipelineTracker.jsx:650-690`
- Modify: `src/RecruitingPipelineTracker.jsx:1703-1780`
- Modify: `src/RecruitingPipelineTracker.jsx:2602-2850`
- Modify: `src/tracker.css`
- Modify: `src/visualSafety.test.js`

- [ ] Add a static test requiring import metadata and per-field warning markup:

```js
test('imported drafts expose non-persistent field warnings for review', () => {
  const source = readFileSync(new URL('./RecruitingPipelineTracker.jsx', import.meta.url), 'utf8');
  assert.match(source, /importMeta:\s*\{/);
  assert.match(source, /field-warning/);
  assert.match(source, /draft\.importMeta\?\.fieldWarnings/);
});
```

- [ ] Run `node --test src/visualSafety.test.js`; expect failure.

- [ ] When import succeeds, keep review-only metadata on the draft:

```jsx
setDraft({
  ...processDraft,
  pendingEvent: data.eventDraft || null,
  importMeta: {
    confidence: data.confidence || 'low',
    fieldWarnings: data.fieldWarnings || {},
  },
});
```

- [ ] Confirm `cleanProcess` remains a whitelist and therefore excludes `pendingEvent` and `importMeta` from Sheet persistence. Add a comment at the `setDraft` call, not to the data-cleaning function.

- [ ] Extend `Field` to accept `warning` and render it after the input with `role="status"`:

```jsx
function Field({ label, warning, children }) {
  return (
    <label className="mt-3 block">
      <span className="field-label font-mono text-xs">{label}</span>
      <div className="mt-1">{children}</div>
      {warning && <span className="field-warning mt-1 block font-mono text-xs" role="status">{warning}</span>}
    </label>
  );
}
```

- [ ] Pass warnings to title, company, role, recruiter name/title, location, and salary fields using `draft.importMeta?.fieldWarnings?.fieldName`.

- [ ] At the top of `ProcessForm`, show one compact confidence banner only for imported drafts:

```jsx
{draft.importMeta && (
  <div className="import-confidence" data-confidence={draft.importMeta.confidence}>
    Точность импорта: {CONFIDENCE_LABELS[draft.importMeta.confidence] || 'низкая'}. Проверь отмеченные поля.
  </div>
)}
```

- [ ] In `ImportView`, keep summary warnings but de-emphasize them when a draft was created; the form is the authoritative review surface.

- [ ] Style `.field-warning` and `.import-confidence` with semantic warning/text/surface tokens. Do not rely on color alone; include the warning text and icon/label.

- [ ] Run `npm run test`, `npm run lint`, and `npm run build`; expect all to pass.

- [ ] Commit:

```text
git add src/RecruitingPipelineTracker.jsx src/tracker.css src/visualSafety.test.js
git commit -m "feat: review uncertain Djinni import fields"
```

## Task 7: Verify paste-first Djinni import on the cloud deployment

**Files:**

- Modify only if verification finds a defect: Djinni parser/import UI files and focused tests.

- [ ] Run the complete repository checks:

```text
npm run test
npm run lint
npm run build
```

Expected: all commands exit with code `0`.

- [ ] Deploy Apps Script as a new web-app version before deploying the frontend, because the frontend safely tolerates a missing `fieldWarnings` field but the new response cannot be tested against the old script.

- [ ] Deploy frontend through the existing GitHub Pages workflow.

- [ ] Verify these cloud scenarios:

1. Paste a Djinni URL into the URL field while LinkedIn is selected; source switches to Djinni.
2. Paste copied text containing a Djinni link into the text field; source switches to Djinni.
3. Change source manually to Other and enter plain text; the manual choice remains.
4. URL only creates a low-confidence draft, strips the numeric slug ID, preserves URL, and warns about missing company/recruiter.
5. English, Ukrainian, and Russian labelled fixtures populate title, company, recruiter, recruiter title, salary, and location.
6. Boilerplate before the vacancy title does not become the process title.
7. `***** *** ********` in vacancy or recruiter fields never reaches the draft; missing role is `Senior Frontend Developer`.
8. Recruiter title never appears in the vacancy-role field.
9. The original copied text remains editable in `sourceRawText`.
10. Saving the reviewed draft does not persist `importMeta` or warning objects to Sheets.
11. LinkedIn import behavior and diagnostics remain unchanged.

- [ ] Inspect the Apps Script diagnostic JSON for the test import. It must contain `parse_source`, confidence, and boolean extracted-field flags, but no raw copied text.

- [ ] Check the cloud browser console and Apps Script executions; expect no runtime errors.

- [ ] If QA requires a fix, first add a focused regression test, then rerun all commands and commit:

```text
git add apps-script/Code.gs apps-script/Code.test.cjs src/sourceImport.js src/sourceImport.test.js src/RecruitingPipelineTracker.jsx src/tracker.css src/visualSafety.test.js
git commit -m "fix: polish Djinni import after cloud QA"
```
