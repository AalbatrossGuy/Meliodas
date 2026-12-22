import { DraftSync } from "moz-src:///browser/components/meliodaseditor/DraftSync.sys.mjs";
import { MeliodasEditor } from "moz-src:///browser/components/meliodaseditor/MeliodasEditor.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "editor-drafts";
const CURSOR_NAME = "editorDrafts";
const STARTED_NAME = "editorDraftsStarted";
const PULL_PAGE_SIZE = 20;
const TOO_LARGE = 422;

async function sendDraft(collection, drafts, change) {
  try {
    await collection.push([change]);
  } catch (error) {
    if (error.status !== TOO_LARGE) {
      throw error;
    }
    drafts.refused(change);
    return;
  }
  drafts.sent(change);
}

export const EditorDraftsEngine = {
  name: "editor drafts",
  collections: [COLLECTION],

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const since = SyncSettings.cursor(CURSOR_NAME);
    const changes = await collection.pull(since, { pageSize: PULL_PAGE_SIZE });
    if (!changes) {
      return;
    }
    const drafts = await DraftSync.start(MeliodasEditor.workspace, {
      isFirstTime: !SyncSettings.storedJson(STARTED_NAME, false),
    });
    for (const { id, fields } of changes.records) {
      await drafts.receive(id, fields);
    }
    await drafts.saveStates();
    SyncSettings.storeJson(STARTED_NAME, true);
    SyncSettings.setCursor(CURSOR_NAME, changes.cursor);
    for (const change of await drafts.outgoing()) {
      await sendDraft(collection, drafts, change);
      await drafts.saveStates();
    }
  },
};
