function safeHttpUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

function isDomain(url, domain) {
  return url.hostname === domain || url.hostname.endsWith(`.${domain}`);
}

export function getProcessSourceAction(process) {
  const type = String(process?.sourceType || '').toLowerCase();
  if (type === 'linkedin') {
    const profile = safeHttpUrl(process?.recruiterLinkedinUrl);
    if (profile && isDomain(profile, 'linkedin.com')) {
      return {kind: 'linkedin', url: profile.href, label: 'Открыть LinkedIn'};
    }
    const source = safeHttpUrl(process?.sourceUrl);
    return source && isDomain(source, 'linkedin.com')
      ? {kind: 'linkedin', url: source.href, label: 'Открыть LinkedIn'}
      : null;
  }
  if (type === 'djinni') {
    const source = safeHttpUrl(process?.sourceUrl);
    return source && isDomain(source, 'djinni.co')
      ? {kind: 'djinni', url: source.href, label: 'Открыть Djinni'}
      : null;
  }
  const source = safeHttpUrl(process?.sourceUrl);
  return source ? {kind: 'other', url: source.href, label: 'Открыть источник'} : null;
}
