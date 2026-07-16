export const THEME_STORAGE_KEY = 'recruiting-pipeline-theme-v1';

const VALID_THEMES = new Set(['light', 'dark']);

export function resolveTheme({storedTheme, systemPrefersDark}) {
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
  const storedTheme = (() => {
    try {
      return storage.getItem(THEME_STORAGE_KEY);
    } catch {
      return null;
    }
  })();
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
    // Theme switching still works when browser storage is unavailable.
  }
  return resolved;
}
