const SOURCE_URL_PATTERN = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:djinni\.co|linkedin\.com)(?=[/:?#\s]|$)[^\s<>"']*/gi;

const isDomain = (hostname, domain) => hostname === domain || hostname.endsWith(`.${domain}`);

export function detectImportSource(value) {
  const text = String(value || '');
  const candidates = text.match(SOURCE_URL_PATTERN) || [];
  for (const candidate of candidates) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
      const hostname = parsed.hostname.toLowerCase();
      if (isDomain(hostname, 'djinni.co')) return 'djinni';
      if (isDomain(hostname, 'linkedin.com')) return 'linkedin';
    } catch {
      // Ignore malformed URL-like text and preserve the user's current source choice.
    }
  }
  return null;
}

export function updateImportInput(state, key, value) {
  const next = {...state, [key]: value};
  const detected = detectImportSource(`${next.url || ''}\n${next.rawText || ''}`);
  return detected ? {...next, sourceType: detected} : next;
}
