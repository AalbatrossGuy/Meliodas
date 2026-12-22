const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const MAX_SUGGESTIONS = 100;
const SIGN_IN_PATH =
  /\/(log|sign)[-_]?(in|on)\b|\/(my[-_]?)?account(s|\/|$)|\/oauth2?\/|\/auth\/|\/sso\b|\/dashboard\b/i;
const WEB_PROTOCOL = /^https?:$/;
const VISITED_QUERY = `
  SELECT url, last_visit_date
  FROM moz_places
  WHERE last_visit_date IS NOT NULL
    AND hidden = 0
  ORDER BY last_visit_date DESC
`;

export async function suggestedSites(knownSites) {
  const database = await lazy.PlacesUtils.promiseDBConnection();
  const known = new Set(knownSites);
  const suggestions = new Map();
  await database.executeCached(VISITED_QUERY, {}, (row, cancel) => {
    const url = URL.parse(row.getResultByName("url"));
    if (!WEB_PROTOCOL.test(url?.protocol) || !SIGN_IN_PATH.test(url.pathname)) {
      return;
    }
    const site = Services.eTLD.getSchemelessSite(url.URI);
    if (known.has(site) || suggestions.has(site)) {
      return;
    }
    suggestions.set(site, {
      site,
      lastVisit: row.getResultByName("last_visit_date") / 1000,
    });
    if (suggestions.size === MAX_SUGGESTIONS) {
      cancel();
    }
  });
  return [...suggestions.values()].map(({ site, lastVisit }) => ({
    site,
    lastVisit: Math.floor(lastVisit),
  }));
}
