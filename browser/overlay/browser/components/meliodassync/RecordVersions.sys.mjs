import {
  openSyncDatabase,
  syncFilePath,
} from "moz-src:///browser/components/meliodassync/SyncDatabase.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const FILE_NAME = "record-versions.sqlite";
const KEPT_SETTING = "versionsKept";
const SCHEMA = `CREATE TABLE record_versions (
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  is_deleted INTEGER NOT NULL,
  PRIMARY KEY (collection, record_id)
) WITHOUT ROWID`;

export const RecordVersions = {
  opening: null,
  outdatedIds: new Map(),

  connection() {
    return (this.opening ??= openSyncDatabase(FILE_NAME, [SCHEMA]).catch(error => {
      this.opening = null;
      throw error;
    }));
  },

  async areKept() {
    return (
      SyncSettings.storedJson(KEPT_SETTING, false) &&
      (await IOUtils.exists(syncFilePath(FILE_NAME)))
    );
  },

  async startOver() {
    await this.clear();
    SyncSettings.storeJson(KEPT_SETTING, true);
  },

  async known(collection, recordIds) {
    const connection = await this.connection();
    const rows = await connection.executeCached(
      `SELECT record_id, version
       FROM record_versions
       WHERE collection = :collection
         AND record_id IN (SELECT value FROM json_each(:record_ids))`,
      { collection, record_ids: JSON.stringify(recordIds) }
    );
    return new Map(
      rows.map(row => [
        row.getResultByName("record_id"),
        row.getResultByName("version"),
      ])
    );
  },

  async note(collection, records) {
    if (!records.length) {
      return;
    }
    const connection = await this.connection();
    await connection.executeCached(
      `INSERT INTO record_versions (collection, record_id, version, is_deleted)
       SELECT :collection,
              json_extract(noted.value, '$.id'),
              json_extract(noted.value, '$.version'),
              json_extract(noted.value, '$.isDeleted')
       FROM json_each(:records) AS noted
       WHERE TRUE
       ON CONFLICT (collection, record_id) DO UPDATE
       SET version = excluded.version, is_deleted = excluded.is_deleted
       WHERE excluded.version >= record_versions.version`,
      { collection, records: JSON.stringify(records) }
    );
    const outdated = this.outdatedIds.get(collection);
    records.forEach(({ id }) => outdated?.delete(id));
  },

  noteOutdated(collection, recordIds) {
    const outdated = this.outdatedIds.get(collection) ?? new Set();
    recordIds.forEach(id => outdated.add(id));
    this.outdatedIds.set(collection, outdated);
  },

  outdatedCount() {
    return [...this.outdatedIds.values()].reduce(
      (total, ids) => total + ids.size,
      0
    );
  },

  async liveIds(collection) {
    const connection = await this.connection();
    const rows = await connection.executeCached(
      `SELECT record_id
       FROM record_versions
       WHERE collection = :collection AND is_deleted = 0`,
      { collection }
    );
    return rows.map(row => row.getResultByName("record_id"));
  },

  async clear() {
    this.outdatedIds.clear();
    const connection = await this.connection();
    await connection.execute("DELETE FROM record_versions");
  },
};
