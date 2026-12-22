import { Accounts } from "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs";
import { HiddenRecordIds } from "moz-src:///browser/components/meliodassync/HiddenRecordIds.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const CURSOR_NAME = "accounts";
const RECORD_PREFIX = "account:";
const ID_CONTEXT = "meliodas-account-id-v1";

export const AccountsEngine = {
  name: "accounts",
  collections: [COLLECTION],

  async hasPending() {
    await Accounts.init();
    return [...Accounts.records.values()].some(({ unsynced }) => unsynced);
  },

  async sync(rootKey) {
    await Accounts.init();
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const since = SyncSettings.cursor(CURSOR_NAME);
    if (since === 0) {
      Accounts.markAllUnsynced();
    }
    const { records, cursor } = await collection.pull(since);
    await Accounts.applyRemote(
      records
        .filter(({ id }) => id.startsWith(RECORD_PREFIX))
        .map(({ fields }) => fields)
    );
    const outgoing = Accounts.takeUnsynced();
    const ids = await HiddenRecordIds.create(rootKey, RECORD_PREFIX, ID_CONTEXT);
    await collection.push(
      await Promise.all(
        outgoing.map(async record => ({
          id: await ids.idFor(record.site, record.accountName.toLowerCase()),
          fields: Accounts.toSync(record),
        }))
      )
    );
    if (outgoing.length) {
      await Accounts.markSynced(outgoing);
    }
    SyncSettings.setCursor(CURSOR_NAME, cursor);
  },
};
