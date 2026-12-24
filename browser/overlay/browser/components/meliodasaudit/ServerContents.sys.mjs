import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { SyncPlace } from "moz-src:///browser/components/meliodassync/SyncPlace.sys.mjs";

const COLLECTIONS = [
  "bookmarks",
  "history",
  "tabs",
  "prefs",
  "pages",
  "parked-tabs",
  "editor-drafts",
  "editor-library",
  "meta",
];

const PAGES_PER_REQUEST = 20;

async function sizeOf(collection) {
  const changes = await SyncClient.fetchChanges(collection, 0, {
    pageSize: collection === "pages" ? PAGES_PER_REQUEST : 0,
  });
  if (!changes) {
    return null;
  }
  const { records } = changes;
  const kept = records.filter(({ deleted }) => !deleted);
  return {
    collection,
    records: kept.length,
    removed: records.length - kept.length,
    bytes: records.reduce((total, { payload }) => total + payload.length, 0),
    example: records[0] ?? null,
  };
}

export async function serverContents() {
  if (!(await SyncPlace.isConnected())) {
    return null;
  }
  const [devices, collections] = await Promise.all([
    SyncClient.listDevices(),
    Promise.all(COLLECTIONS.map(sizeOf)),
  ]);
  return { devices, collections: collections.filter(Boolean) };
}
