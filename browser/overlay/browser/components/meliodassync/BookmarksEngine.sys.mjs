import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesBackups: "resource://gre/modules/PlacesBackups.sys.mjs",
  PlacesSyncUtils: "resource://gre/modules/PlacesSyncUtils.sys.mjs",
  SyncedBookmarksMirror: "resource://gre/modules/SyncedBookmarksMirror.sys.mjs",
});

const COLLECTION = "bookmarks";
const SKIPPED_RECORD_IDS = new Set(["pinned", "places", "readinglist"]);
const SKIPPED_PARENT_IDS = new Set(["pinned", "readinglist"]);

function mirrorPath() {
  return PathUtils.join(PathUtils.profileDir, "meliodas-sync", "bookmarks.sqlite");
}

async function openMirror() {
  await IOUtils.makeDirectory(PathUtils.parent(mirrorPath()), {
    createAncestors: true,
  });
  return lazy.SyncedBookmarksMirror.open({
    path: mirrorPath(),
    recordStepTelemetry() {},
    recordValidationTelemetry() {},
  });
}

function isSyncable(cleartext) {
  return (
    !SKIPPED_RECORD_IDS.has(cleartext.id) &&
    !SKIPPED_PARENT_IDS.has(cleartext.parentid)
  );
}

function mirrorRecord(cleartext, modifiedSeconds) {
  return {
    ...cleartext,
    modified: modifiedSeconds,
    cleartext,
    cleartextToString: () => JSON.stringify(cleartext),
  };
}

async function currentSyncId(meta) {
  const { records } = await meta.pull(0);
  if (meta.isUnreadable(COLLECTION)) {
    throw new Error("the bookmarks on the server cannot be read with this key");
  }
  const remote = records.find(record => record.id === COLLECTION);
  if (remote) {
    await lazy.PlacesSyncUtils.bookmarks.ensureCurrentSyncId(remote.fields.syncId);
    return remote.fields.syncId;
  }
  const syncId = await lazy.PlacesSyncUtils.bookmarks.resetSyncId();
  await meta.push([{ id: COLLECTION, fields: { syncId } }]);
  SyncSettings.setCursor(COLLECTION, 0);
  return syncId;
}

async function applyIncoming(mirror, collection) {
  const { records, cursor } = await collection.pull(
    SyncSettings.cursor(COLLECTION),
    { excludeOwn: true }
  );
  const incoming = records
    .map(({ fields }) => {
      const { uploadedAt, ...cleartext } = fields;
      return mirrorRecord(cleartext, uploadedAt);
    })
    .filter(record => isSyncable(record.cleartext));
  await mirror.store(incoming);
  return cursor;
}

async function uploadOutgoing(mirror, collection, nowSeconds) {
  const changes = await mirror.apply({ remoteTimeSeconds: nowSeconds });
  const outgoing = Object.entries(changes).filter(([, change]) =>
    isSyncable(change.cleartext)
  );
  await collection.push(
    outgoing.map(([id, change]) => ({
      id,
      fields: { ...change.cleartext, uploadedAt: nowSeconds },
    }))
  );
  for (const [, change] of outgoing) {
    change.synced = true;
  }
  await mirror.store(
    outgoing.map(([, change]) => mirrorRecord(change.cleartext, nowSeconds)),
    { needsMerge: false }
  );
  await lazy.PlacesSyncUtils.bookmarks.pushChanges(changes);
}

export const BookmarksEngine = {
  name: COLLECTION,
  collections: [COLLECTION, "meta"],

  hasPending() {
    return lazy.PlacesSyncUtils.bookmarks.havePendingChanges();
  },

  async forget() {
    for (const ending of ["", "-wal", "-shm"]) {
      await IOUtils.remove(mirrorPath() + ending, { ignoreAbsent: true });
    }
  },

  async sync(rootKey) {
    const meta = await SyncedCollection.open(rootKey, "meta");
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    if (SyncSettings.cursor(COLLECTION) === 0) {
      await lazy.PlacesBackups.create(null, true);
    }
    const syncId = await currentSyncId(meta);
    const mirror = await openMirror();
    try {
      await mirror.ensureCurrentSyncId(syncId);
      const cursor = await applyIncoming(mirror, collection);
      const nowSeconds = Date.now() / 1000;
      await uploadOutgoing(mirror, collection, nowSeconds);
      await mirror.setCollectionLastModified(nowSeconds);
      SyncSettings.setCursor(COLLECTION, cursor);
    } finally {
      await mirror.finalize();
    }
  },
};
