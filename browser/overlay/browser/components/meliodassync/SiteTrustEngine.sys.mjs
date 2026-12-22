import { HandoverGuard } from "moz-src:///browser/components/meliodashandover/HandoverGuard.sys.mjs";
import { HiddenRecordIds } from "moz-src:///browser/components/meliodassync/HiddenRecordIds.sys.mjs";
import { SiteTrust } from "moz-src:///browser/components/meliodashandover/SiteTrust.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const CURSOR_NAME = "siteTrust";
const RECORD_PREFIX = "site-trust:";
const ID_CONTEXT = "meliodas-site-trust-id-v1";

export const SiteTrustEngine = {
  name: "site trust",
  collections: [COLLECTION],

  async hasPending() {
    await SiteTrust.init();
    return SiteTrust.unsynced().length > 0;
  },

  async sync(rootKey) {
    await SiteTrust.init();
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const since = SyncSettings.cursor(CURSOR_NAME);
    if (since === 0) {
      SiteTrust.markAllUnsynced();
    }
    const { records, cursor } = await collection.pull(since);
    HandoverGuard.applyChoices(
      records
        .filter(({ id }) => id.startsWith(RECORD_PREFIX))
        .map(({ fields }) => fields)
    );
    const outgoing = SiteTrust.unsynced();
    const ids = await HiddenRecordIds.create(rootKey, RECORD_PREFIX, ID_CONTEXT);
    await collection.push(
      await Promise.all(
        outgoing.map(async record => ({
          id: await ids.idFor(record.site),
          fields: SiteTrust.toSync(record),
        }))
      )
    );
    if (outgoing.length) {
      SiteTrust.markSynced(outgoing);
    }
    SyncSettings.setCursor(CURSOR_NAME, cursor);
  },
};
