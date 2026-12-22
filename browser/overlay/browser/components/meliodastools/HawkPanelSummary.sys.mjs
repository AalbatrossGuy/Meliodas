const WEB_PAGE_URL = /^(https?|file):/;

export function isSupportedPage(popup) {
  return WEB_PAGE_URL.test(popup.rawURL ?? "") && Boolean(popup.pageHostname);
}

export function summarizeDomains(hostnameDict = {}) {
  const blockedByDomain = new Map();
  for (const [hostname, { domain, counts }] of Object.entries(hostnameDict)) {
    if (hostname === "*" || !domain) {
      continue;
    }
    const previous = blockedByDomain.get(domain) ?? 0;
    blockedByDomain.set(domain, previous + counts.blocked.any);
  }
  const domains = [...blockedByDomain]
    .map(([name, blocked]) => ({ name, blocked }))
    .sort((a, b) => b.blocked - a.blocked || a.name.localeCompare(b.name));
  return {
    domains,
    total: domains.length,
    blockedCount: domains.filter(domain => domain.blocked).length,
  };
}
