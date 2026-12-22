import { SiteExceptions } from "moz-src:///browser/components/meliodasfixer/SiteExceptions.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const CURSOR_NAME = "siteFixes";
const RECORD_PREFIX = "site-fix:";

function outgoingRecord({ id, unsynced: _unsynced, ...fields }) {
  return { id: RECORD_PREFIX + id, fields };
}

export const SiteFixesEngine = {
  name: "site fixes",
  collections: [COLLECTION],

  async hasPending() {
    await SiteExceptions.init();
    return SiteExceptions.unsynced().length > 0;
  },

  async sync(rootKey) {
    await SiteExceptions.init();
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const since = SyncSettings.cursor(CURSOR_NAME);
    if (since === 0) {
      SiteExceptions.markAllUnsynced();
    }
    const { records, cursor } = await collection.pull(since);
    const remote = records
      .filter(({ id }) => id.startsWith(RECORD_PREFIX))
      .map(({ id, fields }) => ({
        ...fields,
        id: id.slice(RECORD_PREFIX.length),
      }));
    await SiteExceptions.applyRemote(remote);
    const outgoing = SiteExceptions.unsynced();
    await collection.push(outgoing.map(outgoingRecord));
    SiteExceptions.markSynced(outgoing);
    SyncSettings.setCursor(CURSOR_NAME, cursor);
  },
};
