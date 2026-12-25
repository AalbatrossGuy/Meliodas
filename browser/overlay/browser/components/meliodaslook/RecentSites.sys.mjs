const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
});

const MOST_PAGES_READ = 80;
const RECENT_PAGES = `
  SELECT url, title, last_visit_date
  FROM moz_places
  WHERE hidden = 0
    AND last_visit_date NOT NULL
    AND (url_hash BETWEEN hash('http', 'prefix_lo') AND hash('http', 'prefix_hi')
      OR url_hash BETWEEN hash('https', 'prefix_lo') AND hash('https', 'prefix_hi'))
  ORDER BY last_visit_date DESC
  LIMIT :most`;

const plainHost = url => URL.parse(url)?.hostname.replace(/^www\./, "");

async function searchHost() {
  const engine = await lazy.SearchService.getDefault();
  return engine?.searchUrlDomain.replace(/^www\./, "") ?? "";
}

const withoutAnchor = url => url?.split("#")[0];

export async function recentSites(count, currentPage) {
  if (!Services.prefs.getBoolPref("browser.urlbar.suggest.history", true)) {
    return [];
  }
  const database = await lazy.PlacesUtils.promiseDBConnection();
  const rows = await database.executeCached(RECENT_PAGES, {
    most: MOST_PAGES_READ,
  });
  const seenHosts = new Set([await searchHost()]);
  const sites = [];
  for (const row of rows) {
    const url = row.getResultByName("url");
    const host = plainHost(url);
    const isCurrentPage = withoutAnchor(url) === withoutAnchor(currentPage);
    if (!isCurrentPage && !seenHosts.has(host)) {
      seenHosts.add(host);
      sites.push({
        type: "history",
        url,
        title: row.getResultByName("title") || host,
        favicon: `page-icon:${url}`,
        lastVisitDate: row.getResultByName("last_visit_date"),
      });
    }
  }
  return sites.slice(0, count);
}
