const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  Accounts: "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs",
  PageStore: "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs",
  ParkedTabs:
    "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  TabsEngine: "moz-src:///browser/components/meliodassync/TabsEngine.sys.mjs",
});

const BOOKMARK_COUNT = `
  SELECT count(*)
  FROM moz_bookmarks AS bookmark
  JOIN moz_bookmarks AS folder ON folder.id = bookmark.parent
  WHERE bookmark.type = :bookmarkType
    AND folder.parent <> (
      SELECT id FROM moz_bookmarks WHERE guid = :tagsGuid
    )`;
const HISTORY_COUNT = `
  SELECT count(*) FROM moz_places WHERE visit_count > 0 AND hidden = 0`;

async function countRows(query, values = {}) {
  const connection = await lazy.PlacesUtils.promiseDBConnection();
  const [row] = await connection.executeCached(query, values);
  return row.getResultByIndex(0);
}

const COUNTERS = {
  bookmarks: () =>
    countRows(BOOKMARK_COUNT, {
      bookmarkType: lazy.PlacesUtils.bookmarks.TYPE_BOOKMARK,
      tagsGuid: lazy.PlacesUtils.bookmarks.tagsGuid,
    }),
  history: () => countRows(HISTORY_COUNT),
  tabs: () => lazy.TabsEngine.localCount,
  pages: () => lazy.PageStore.count(),
  parking: () => lazy.ParkedTabs.list().length,
  accounts: async () => {
    await lazy.Accounts.init();
    return lazy.Accounts.list().length;
  },
};

export async function countOf(kind) {
  try {
    return (await COUNTERS[kind]?.()) ?? null;
  } catch {
    return null;
  }
}
