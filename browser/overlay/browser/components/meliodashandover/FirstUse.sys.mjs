import {
  grantedPermissions,
  sitesWithGrantedPermissions,
} from "moz-src:///browser/components/meliodashandover/TrustPause.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Accounts: "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const AFTER_LAST_CHARACTER = "\uffff";
const PERMISSIONS_TOPIC = "perm-changed";

let permissionSites = null;
let isWatchingPermissions = false;

function sitesTrustedByPermission() {
  if (!isWatchingPermissions) {
    isWatchingPermissions = true;
    Services.obs.addObserver(() => {
      permissionSites = null;
    }, PERMISSIONS_TOPIC);
  }
  permissionSites ??= sitesWithGrantedPermissions();
  return permissionSites;
}
const FIRST_VISIT_QUERY = `
  SELECT MIN(visit.visit_date) AS first_visit
  FROM moz_places AS place
  JOIN moz_historyvisits AS visit ON visit.place_id = place.id
  WHERE place.rev_host >= :site_start
    AND place.rev_host < :site_end
`;

function accountsOn(site) {
  return lazy.Accounts.list().filter(account => account.site === site);
}

async function firstVisit(site) {
  const database = await lazy.PlacesUtils.promiseDBConnection();
  const reversed = `${[...site].reverse().join("")}.`;
  const [row] = await database.executeCached(FIRST_VISIT_QUERY, {
    site_start: reversed,
    site_end: reversed + AFTER_LAST_CHARACTER,
  });
  return (row.getResultByName("first_visit") ?? 0) / 1000;
}

export function isTrustedSite(site) {
  return accountsOn(site).length > 0 || sitesTrustedByPermission().has(site);
}

export async function firstUseOf(site) {
  const dates = [
    ...accountsOn(site).map(({ firstSignIn }) => firstSignIn),
    ...grantedPermissions(site).map(({ modificationTime }) => modificationTime),
    await firstVisit(site),
  ].filter(date => date > 0);
  return dates.length ? Math.min(...dates) : 0;
}
