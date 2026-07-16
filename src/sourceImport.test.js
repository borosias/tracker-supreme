import test from 'node:test';
import assert from 'node:assert/strict';
import {detectImportSource, updateImportInput} from './sourceImport.js';

test('detects Djinni and LinkedIn URLs in either field', () => {
  assert.equal(detectImportSource('https://djinni.co/jobs/123-senior-frontend/'), 'djinni');
  assert.equal(detectImportSource('Message copied from https://www.linkedin.com/in/example'), 'linkedin');
});

test('unknown text does not override the current source selection', () => {
  assert.equal(detectImportSource('Senior Frontend Developer at Acme'), null);
  assert.equal(
    updateImportInput({sourceType: 'djinni', url: '', rawText: ''}, 'rawText', 'plain text').sourceType,
    'djinni',
  );
});

test('updating either field switches to a recognized source', () => {
  const state = {sourceType: 'linkedin', url: '', rawText: ''};
  assert.equal(updateImportInput(state, 'url', 'https://djinni.co/jobs/123-role').sourceType, 'djinni');
});

test('lookalike domains are not detected as trusted recruiting sources', () => {
  assert.equal(detectImportSource('https://djinni.co.example.com/jobs/123'), null);
  assert.equal(detectImportSource('https://linkedin.com.attacker.test/in/example'), null);
});
