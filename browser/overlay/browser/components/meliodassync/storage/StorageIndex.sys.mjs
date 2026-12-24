import { openSyncDatabase } from "moz-src:///browser/components/meliodassync/SyncDatabase.sys.mjs";

const FILE_NAME = "storage-index.sqlite";
const IDENTITY = "identity";
const TABLES = [
  `CREATE TABLE settings (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE files (
    folder TEXT NOT NULL,
    name TEXT NOT NULL,
    noted_at INTEGER NOT NULL,
    PRIMARY KEY (folder, name)
  ) WITHOUT ROWID`,
  `CREATE TABLE devices (
    device TEXT PRIMARY KEY,
    sequence INTEGER NOT NULL DEFAULT 0,
    tidied INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID`,
  `CREATE TABLE records (
    cursor INTEGER PRIMARY KEY AUTOINCREMENT,
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    payload TEXT NOT NULL,
    object TEXT NOT NULL,
    deleted INTEGER NOT NULL,
    version INTEGER NOT NULL,
    changed_at INTEGER NOT NULL,
    writer TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    is_own INTEGER NOT NULL,
    is_contested INTEGER NOT NULL,
    UNIQUE (collection, id)
  )`,
  "CREATE INDEX records_by_change ON records (collection, cursor)",
  "CREATE INDEX pending_records ON records (cursor) WHERE sequence = 0",
];
const RECORD_FIELDS = [
  "collection",
  "id",
  "payload",
  "object",
  "deleted",
  "version",
  "changed_at",
  "writer",
  "sequence",
  "is_own",
  "is_contested",
];
const RECORD_COLUMNS = RECORD_FIELDS.join(", ");
const PENDING = 0;

function asObjects(rows, names) {
  return rows.map(row =>
    Object.fromEntries(names.map(name => [name, row.getResultByName(name)]))
  );
}

export const StorageIndex = {
  opening: null,

  connection() {
    return (this.opening ??= openSyncDatabase(FILE_NAME, TABLES).catch(
      error => {
        this.opening = null;
        throw error;
      }
    ));
  },

  async query(statement, values, names) {
    const connection = await this.connection();
    return asObjects(await connection.executeCached(statement, values), names);
  },

  async execute(statement, values) {
    const connection = await this.connection();
    await connection.executeCached(statement, values);
  },

  async together(action) {
    const connection = await this.connection();
    return connection.executeTransaction(action);
  },

  async setting(name) {
    const [found] = await this.query(
      "SELECT value FROM settings WHERE name = :name",
      { name },
      ["value"]
    );
    return found?.value ?? "";
  },

  setSetting(name, value) {
    return this.execute(
      `INSERT INTO settings (name, value) VALUES (:name, :value)
       ON CONFLICT (name) DO UPDATE SET value = excluded.value`,
      { name, value: String(value) }
    );
  },

  async identity(storeId) {
    const known = await this.setting(IDENTITY);
    if (known.startsWith(`${storeId}.`)) {
      return known;
    }
    await this.clear();
    const identity = `${storeId}.${crypto.randomUUID()}`;
    await this.setSetting(IDENTITY, identity);
    return identity;
  },

  async clear() {
    await this.together(async () => {
      for (const table of ["settings", "files", "devices", "records"]) {
        const connection = await this.connection();
        await connection.execute(`DELETE FROM ${table}`);
      }
    });
  },

  async fileNames(folder) {
    const found = await this.query(
      "SELECT name FROM files WHERE folder = :folder",
      { folder },
      ["name"]
    );
    return new Set(found.map(({ name }) => name));
  },

  noteFiles(folder, names) {
    return this.execute(
      `INSERT OR IGNORE INTO files (name, folder, noted_at)
       SELECT value, :folder, :noted_at FROM json_each(:names)`,
      { folder, noted_at: Date.now(), names: JSON.stringify(names) }
    );
  },

  forgetFiles(folder, names) {
    return this.execute(
      `DELETE FROM files
       WHERE folder = :folder
         AND name IN (SELECT value FROM json_each(:names))`,
      { folder, names: JSON.stringify(names) }
    );
  },

  async sequences() {
    const found = await this.query(
      "SELECT device, sequence, tidied FROM devices",
      {},
      ["device", "sequence", "tidied"]
    );
    return {
      read: Object.fromEntries(found.map(row => [row.device, row.sequence])),
      tidied: Object.fromEntries(found.map(row => [row.device, row.tidied])),
    };
  },

  noteSequences(column, sequences) {
    const known = column === "tidied" ? "tidied" : "sequence";
    return this.execute(
      `INSERT INTO devices (device, ${known})
       SELECT key, value FROM json_each(:sequences) WHERE TRUE
       ON CONFLICT (device) DO UPDATE
       SET ${known} = MAX(${known}, excluded.${known})`,
      { sequences: JSON.stringify(sequences) }
    );
  },

  async records(collection, ids) {
    const found = await this.query(
      `SELECT cursor, ${RECORD_COLUMNS} FROM records
       WHERE collection = :collection
         AND id IN (SELECT value FROM json_each(:ids))`,
      { collection, ids: JSON.stringify(ids) },
      ["cursor", ...RECORD_FIELDS]
    );
    return new Map(found.map(record => [record.id, record]));
  },

  keep(records) {
    const values = RECORD_FIELDS.map(
      name => `json_extract(kept.value, '$.${name}')`
    );
    return this.execute(
      `INSERT OR REPLACE INTO records (${RECORD_COLUMNS})
       SELECT ${values.join(", ")} FROM json_each(:records) AS kept`,
      { records: JSON.stringify(records) }
    );
  },

  changes(collection, since, { excludeOwn = false } = {}) {
    return this.query(
      `SELECT cursor, ${RECORD_COLUMNS} FROM records
       WHERE collection = :collection
         AND cursor > :since
         AND (NOT :exclude_own OR NOT is_own)
       ORDER BY cursor`,
      { collection, since, exclude_own: excludeOwn },
      ["cursor", ...RECORD_FIELDS]
    );
  },

  async newestCursor(collection) {
    const [found] = await this.query(
      "SELECT MAX(cursor) AS newest FROM records WHERE collection = :collection",
      { collection },
      ["newest"]
    );
    return found.newest ?? 0;
  },

  async lastCursor() {
    const [found] = await this.query(
      "SELECT COALESCE(MAX(seq), 0) AS last FROM sqlite_sequence",
      {},
      ["last"]
    );
    return found.last;
  },

  pending() {
    return this.query(
      `SELECT cursor, ${RECORD_COLUMNS} FROM records
       WHERE sequence = ${PENDING} ORDER BY cursor`,
      {},
      ["cursor", ...RECORD_FIELDS]
    );
  },

  markWritten(cursors, sequence) {
    return this.execute(
      `UPDATE records SET sequence = :sequence
       WHERE cursor IN (SELECT value FROM json_each(:cursors))`,
      { sequence, cursors: JSON.stringify(cursors) }
    );
  },

  written(after, limit) {
    return this.query(
      `SELECT cursor, ${RECORD_COLUMNS} FROM records
       WHERE cursor > :after AND sequence > ${PENDING}
       ORDER BY cursor LIMIT :limit`,
      { after, limit },
      ["cursor", ...RECORD_FIELDS]
    );
  },

  async unusedObjects(owner, notedBefore) {
    const found = await this.query(
      `SELECT name FROM files
       WHERE folder = 'obj'
         AND noted_at < :noted_before
         AND name LIKE :owner || '.%'
         AND name NOT IN (SELECT object FROM records)`,
      { owner, noted_before: notedBefore },
      ["name"]
    );
    return found.map(({ name }) => name);
  },
};
