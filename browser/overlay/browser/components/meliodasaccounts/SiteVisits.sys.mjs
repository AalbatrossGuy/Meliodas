const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const DAY_MS = 24 * 60 * 60 * 1000;
const AFTER_LAST_CHARACTER = "\uffff";
const LAST_VISIT_QUERY = `
  SELECT MAX(last_visit_date) AS last_visit
  FROM moz_places
  WHERE rev_host >= :site_start
    AND rev_host < :site_end
`;

function dayOf(microseconds) {
  const milliseconds = microseconds / 1000;
  return milliseconds - (milliseconds % DAY_MS);
}

export async function lastVisitsOf(sites) {
  const database = await lazy.PlacesUtils.promiseDBConnection();
  const lastVisits = new Map();
  for (const site of new Set(sites)) {
    const reversed = `${[...site].reverse().join("")}.`;
    const [row] = await database.executeCached(LAST_VISIT_QUERY, {
      site_start: reversed,
      site_end: reversed + AFTER_LAST_CHARACTER,
    });
    const lastVisit = row.getResultByName("last_visit");
    if (lastVisit) {
      lastVisits.set(site, dayOf(lastVisit));
    }
  }
  return lastVisits;
}
