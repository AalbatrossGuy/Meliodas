import { HiddenRecordIds } from "moz-src:///browser/components/meliodassync/HiddenRecordIds.sys.mjs";
import { SiteRules } from "moz-src:///browser/components/meliodassearch/SiteRules.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const CURSOR_NAME = "searchRules";
const RECORD_PREFIX = "search-rule:";
const ID_CONTEXT = "meliodas-search-rule-id-v1";

export const SearchRulesEngine = {
  name: "search rules",
  collections: [COLLECTION],

  async hasPending() {
    await SiteRules.init();
    return SiteRules.rules.some(({ unsynced }) => unsynced);
  },

  async sync(rootKey) {
    await SiteRules.init();
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const since = SyncSettings.cursor(CURSOR_NAME);
    if (since === 0) {
      SiteRules.markAllUnsynced();
    }
    const { records, cursor } = await collection.pull(since);
    SiteRules.applyRemote(
      records
        .filter(({ id }) => id.startsWith(RECORD_PREFIX))
        .map(({ fields }) => fields)
    );
    const outgoing = SiteRules.takeUnsynced();
    const ids = await HiddenRecordIds.create(rootKey, RECORD_PREFIX, ID_CONTEXT);
    await collection.push(
      await Promise.all(
        outgoing.map(async rule => ({
          id: await ids.idFor(rule.site),
          fields: SiteRules.toSync(rule),
        }))
      )
    );
    if (outgoing.length) {
      SiteRules.markSynced(outgoing);
    }
    SyncSettings.setCursor(CURSOR_NAME, cursor);
  },
};
