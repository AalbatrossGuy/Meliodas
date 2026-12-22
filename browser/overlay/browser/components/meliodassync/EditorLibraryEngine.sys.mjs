import { HiddenRecordIds } from "moz-src:///browser/components/meliodassync/HiddenRecordIds.sys.mjs";
import { SiteCode } from "moz-src:///browser/components/meliodaseditor/SiteCode.sys.mjs";
import { SnippetStore } from "moz-src:///browser/components/meliodaseditor/SnippetStore.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "editor-library";
const CURSOR_NAME = "editorLibrary";
const ID_CONTEXT = "meliodas-editor-library-id-v1";
const TOO_LARGE = 422;

const SHELVES = [
  {
    prefix: "snippet:",
    store: SnippetStore,
    identity: ({ id }) => [id],
    merge: snippet => snippet,
  },
  {
    prefix: "site-code:",
    store: SiteCode,
    identity: ({ site, language }) => [site, language],
    merge: (record, known) => SiteCode.received(record, known),
  },
];

async function push(collection, rootKey, { prefix, store, identity }) {
  const ids = await HiddenRecordIds.create(rootKey, prefix, ID_CONTEXT);
  let refused = 0;
  for (const record of store.book.unsynced()) {
    const id = await ids.idFor(...identity(record));
    try {
      await collection.push([{ id, fields: store.toSync(record) }]);
      await store.book.markSynced([record]);
    } catch (error) {
      if (error.status !== TOO_LARGE) {
        throw error;
      }
      refused += 1;
    }
  }
  return refused;
}

export const EditorLibraryEngine = {
  name: "editor library",
  collections: [COLLECTION],

  async hasPending() {
    for (const { store } of SHELVES) {
      await store.init();
      if (store.book.unsynced().length) {
        return true;
      }
    }
    return false;
  },

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const since = SyncSettings.cursor(CURSOR_NAME);
    const changes = await collection.pull(since);
    if (!changes) {
      return;
    }
    let refused = 0;
    for (const shelf of SHELVES) {
      const { prefix, store, merge } = shelf;
      await store.init();
      if (since === 0) {
        store.book.markAllUnsynced();
      }
      const incoming = changes.records
        .filter(({ id }) => id.startsWith(prefix))
        .map(({ fields }) => fields);
      if (incoming.length) {
        await store.book.applyRemote(incoming, merge);
      }
      refused += await push(collection, rootKey, shelf);
    }
    SyncSettings.setCursor(CURSOR_NAME, changes.cursor);
    if (refused) {
      throw new Error(`${refused} snippets or site codes are too large to sync`);
    }
  },
};
