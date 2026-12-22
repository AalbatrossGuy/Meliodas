import { dayName } from "moz-src:///browser/components/meliodassearch/SearchCounts.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const LEARNED_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_READ_MS = 500;
const QUICK_EXIT_MS = 10 * 1000;
const STAY_MS = 30 * 1000;
const CLOCK_SLACK_MS = 2000;
const VISITS_QUERY = `
  WITH RECURSIVE landing(search_visit, clicked_at, visit_id, place_id, hops) AS (
    SELECT search_visit.id, result.visit_date, result.id, result.place_id, 0
    FROM moz_places AS search_page
    JOIN moz_historyvisits AS search_visit
      ON search_visit.place_id = search_page.id
    JOIN moz_historyvisits AS result
      ON result.from_visit = search_visit.id
    WHERE search_page.rev_host = :search_rev_host
      AND result.visit_date > :oldest_visit
    UNION ALL
    SELECT landing.search_visit, landing.clicked_at, next_visit.id,
           next_visit.place_id, landing.hops + 1
    FROM landing
    JOIN moz_historyvisits AS next_visit
      ON next_visit.from_visit = landing.visit_id
    WHERE next_visit.visit_type IN (:permanent_redirect, :temporary_redirect)
      AND landing.hops < 5
  )
  SELECT landing.search_visit, landing.clicked_at, landing.hops, page.url,
         reading.updated_at AS left_at, reading.total_view_time AS read_for
  FROM landing
  JOIN moz_places AS page
    ON page.id = landing.place_id
  LEFT JOIN moz_places_metadata AS reading
    ON reading.id = (
      SELECT earliest.id
      FROM moz_places_metadata AS earliest
      WHERE earliest.place_id = landing.place_id
        AND earliest.created_at >= landing.clicked_at / 1000 - :clock_slack
      ORDER BY earliest.created_at
      LIMIT 1
    )
  WHERE page.rev_host <> :search_rev_host
  ORDER BY landing.search_visit, landing.clicked_at, landing.hops
`;

function toVisit(row) {
  const field = name => row.getResultByName(name);
  return {
    search: field("search_visit"),
    clickedAt: field("clicked_at") / 1000,
    url: field("url"),
    leftAt: field("left_at"),
    readFor: field("read_for"),
  };
}

function landedVisits(visits) {
  const byClick = new Map();
  for (const visit of visits) {
    byClick.set(`${visit.search} ${visit.clickedAt}`, visit);
  }
  return [...byClick.values()];
}

function kindOf(visit, sameSearch) {
  const { leftAt, readFor } = visit;
  if (readFor === null || readFor < MIN_READ_MS) {
    return null;
  }
  const laterClicks = sameSearch
    .map(({ clickedAt }) => clickedAt)
    .filter(
      clickedAt =>
        clickedAt > visit.clickedAt && clickedAt > leftAt - CLOCK_SLACK_MS
    );
  if (readFor < QUICK_EXIT_MS) {
    return laterClicks.length ? "exit" : null;
  }
  const mayIncludeSearchPage = laterClicks.some(
    clickedAt => clickedAt < leftAt + CLOCK_SLACK_MS
  );
  return readFor >= STAY_MS && !mayIncludeSearchPage ? "stay" : null;
}

export async function visitSignals(searchHost) {
  const { TRANSITIONS } = lazy.PlacesUtils.history;
  const database = await lazy.PlacesUtils.promiseDBConnection();
  const rows = await database.executeCached(VISITS_QUERY, {
    search_rev_host: `${[...searchHost].reverse().join("")}.`,
    oldest_visit: (Date.now() - LEARNED_DAYS * DAY_MS) * 1000,
    permanent_redirect: TRANSITIONS.REDIRECT_PERMANENT,
    temporary_redirect: TRANSITIONS.REDIRECT_TEMPORARY,
    clock_slack: CLOCK_SLACK_MS,
  });
  const visits = landedVisits(rows.map(toVisit));
  const bySearch = Map.groupBy(visits, ({ search }) => search);
  return visits
    .map(visit => ({
      site: Services.eTLD.getSchemelessSite(Services.io.newURI(visit.url)),
      day: dayName(visit.clickedAt),
      kind: kindOf(visit, bySearch.get(visit.search)),
      count: 1,
    }))
    .filter(({ kind }) => kind);
}
