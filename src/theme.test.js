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
  assert.equal(resolveTheme({storedTheme: 'light', systemPrefersDark: true}), 'light');
  assert.equal(resolveTheme({storedTheme: 'dark', systemPrefersDark: false}), 'dark');
});

test('first visit follows the system preference', () => {
  assert.equal(resolveTheme({storedTheme: null, systemPrefersDark: true}), 'dark');
  assert.equal(resolveTheme({storedTheme: null, systemPrefersDark: false}), 'light');
});

test('invalid storage values are ignored', () => {
  assert.equal(resolveTheme({storedTheme: 'sepia', systemPrefersDark: false}), 'light');
});

test('initializeTheme applies the resolved theme without persisting the system choice', () => {
  const attributes = new Map();
  const root = {setAttribute: (name, value) => attributes.set(name, value)};
  const storage = {getItem: (key) => key === THEME_STORAGE_KEY ? null : null};
  const theme = initializeTheme({root, storage, matchMedia: () => ({matches: true})});

  assert.equal(theme, 'dark');
  assert.equal(attributes.get('data-theme'), 'dark');
});

test('applyTheme persists a manual choice and getNextTheme toggles it', () => {
  const writes = [];
  const root = {setAttribute() {}};
  const storage = {setItem: (key, value) => writes.push([key, value])};

  applyTheme('light', {root, storage});

  assert.deepEqual(writes, [[THEME_STORAGE_KEY, 'light']]);
  assert.equal(getNextTheme('light'), 'dark');
  assert.equal(getNextTheme('dark'), 'light');
});

test('theme initialization tolerates unavailable browser storage', () => {
  const attributes = new Map();
  const root = {setAttribute: (name, value) => attributes.set(name, value)};
  const storage = {getItem: () => { throw new Error('blocked'); }};

  assert.equal(initializeTheme({root, storage, matchMedia: () => ({matches: false})}), 'light');
  assert.equal(attributes.get('data-theme'), 'light');
});
