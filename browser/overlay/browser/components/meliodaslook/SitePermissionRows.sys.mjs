const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  SitePermissions: "resource:///modules/SitePermissions.sys.mjs",
});

const MAIN_ROWS = [
  { l10nId: "site-location", icon: "location", ids: ["geo"] },
  {
    l10nId: "site-notifications",
    icon: "notifications",
    ids: ["desktop-notification"],
  },
  { l10nId: "site-camera", icon: "camera", ids: ["camera", "microphone"] },
];
const MAIN_IDS = new Set(MAIN_ROWS.flatMap(row => row.ids));

function decidedIds(browser, ids) {
  const { ALLOW, BLOCK } = lazy.SitePermissions;
  return ids
    .map(id => ({
      id,
      state: lazy.SitePermissions.getForPrincipal(
        browser.contentPrincipal,
        id,
        browser
      ).state,
    }))
    .filter(({ state }) => state === ALLOW || state === BLOCK);
}

function stateName(decided) {
  if (!decided.length) {
    return "site-ask";
  }
  const isBlocked = decided.some(
    ({ state }) => state === lazy.SitePermissions.BLOCK
  );
  return isBlocked ? "site-blocked" : "site-allowed";
}

export function permissionRows(browser) {
  const main = MAIN_ROWS.map(row => ({
    ...row,
    decided: decidedIds(browser, row.ids),
  }));
  const extraIds = lazy.SitePermissions.getAllForBrowser(browser)
    .map(permission => permission.id)
    .filter(id => !MAIN_IDS.has(id));
  const extra = [...new Set(extraIds)].map(id => ({
    label: lazy.SitePermissions.getPermissionLabel(id),
    icon: "permission",
    ids: [id],
    decided: decidedIds(browser, [id]),
  }));
  return [...main, ...extra.filter(row => row.label && row.decided.length)].map(
    row => ({ ...row, state: stateName(row.decided) })
  );
}

export function forgetChoices(browser, decided) {
  for (const { id } of decided) {
    lazy.SitePermissions.removeFromPrincipal(
      browser.contentPrincipal,
      id,
      browser
    );
  }
}
