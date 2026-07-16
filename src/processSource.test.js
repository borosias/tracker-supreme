import test from 'node:test';
import assert from 'node:assert/strict';
import {getProcessSourceAction} from './processSource.js';

test('LinkedIn prefers the recruiter profile URL', () => {
  assert.deepEqual(getProcessSourceAction({
    sourceType: 'linkedin',
    recruiterLinkedinUrl: 'https://www.linkedin.com/in/recruiter',
    sourceUrl: 'https://www.linkedin.com/jobs/view/123',
  }), {
    kind: 'linkedin',
    url: 'https://www.linkedin.com/in/recruiter',
    label: 'Открыть LinkedIn',
  });
});

test('LinkedIn falls back to a LinkedIn source URL only', () => {
  assert.deepEqual(getProcessSourceAction({
    sourceType: 'linkedin',
    sourceUrl: 'https://www.linkedin.com/in/fallback',
  }), {
    kind: 'linkedin',
    url: 'https://www.linkedin.com/in/fallback',
    label: 'Открыть LinkedIn',
  });
  assert.equal(getProcessSourceAction({
    sourceType: 'linkedin',
    sourceUrl: 'https://example.com/not-linkedin',
  }), null);
});

test('Djinni uses a valid djinni.co source URL', () => {
  assert.deepEqual(getProcessSourceAction({
    sourceType: 'djinni',
    sourceUrl: 'https://djinni.co/jobs/123-role/',
  }), {
    kind: 'djinni',
    url: 'https://djinni.co/jobs/123-role/',
    label: 'Открыть Djinni',
  });
});

test('other sources accept http or https and reject unsafe protocols', () => {
  assert.equal(getProcessSourceAction({sourceType: 'other', sourceUrl: 'javascript:alert(1)'}), null);
  assert.equal(getProcessSourceAction({sourceType: 'other', sourceUrl: 'notaurl'}), null);
  assert.equal(getProcessSourceAction({sourceType: 'other', sourceUrl: 'https://example.com/job'}).kind, 'other');
});

test('known source domains cannot be spoofed by a hostname suffix', () => {
  assert.equal(getProcessSourceAction({
    sourceType: 'linkedin',
    sourceUrl: 'https://linkedin.com.attacker.example/in/user',
  }), null);
  assert.equal(getProcessSourceAction({
    sourceType: 'djinni',
    sourceUrl: 'https://djinni.co.attacker.example/jobs/1',
  }), null);
});
