import { PageCipher } from "moz-src:///browser/components/meliodaspages/PageCipher.sys.mjs";

const EXCERPT_LENGTH = 200;

export const PAGE_TABLES = [
  `CREATE TABLE pages (
     id TEXT PRIMARY KEY,
     sealed_summary BLOB,
     sealed_content BLOB,
     picture_names TEXT NOT NULL,
     saved_at INTEGER NOT NULL,
     is_removed INTEGER NOT NULL DEFAULT 0,
     is_unsynced INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE TABLE page_addresses (
     hidden_address TEXT NOT NULL,
     page_id TEXT NOT NULL,
     PRIMARY KEY (hidden_address, page_id)
   )`,
  `CREATE TABLE pictures (
     page_id TEXT NOT NULL,
     name TEXT NOT NULL,
     sealed_bytes BLOB NOT NULL,
     PRIMARY KEY (page_id, name)
   )`,
];

const summaryLabel = id => `${id}/summary`;
const contentLabel = id => `${id}/content`;
const pictureLabel = (id, name) => `${id}/picture/${name}`;

function bytesIn(row, name) {
  return Uint8Array.from(row.getResultByName(name));
}

async function insertRow(connection, values) {
  await connection.executeCached(
    `INSERT INTO pages (id, sealed_summary, sealed_content, picture_names,
                        saved_at, is_removed, is_unsynced)
     VALUES (:id, :sealed_summary, :sealed_content, :picture_names,
             :saved_at, :is_removed, :is_unsynced)`,
    values
  );
}

export async function insertPage(connection, page, isUnsynced) {
  const { id, address, site, title, byline, article, body } = page;
  const { addressKeys, pictureNames, savedAt } = page;
  const excerpt = body.slice(0, EXCERPT_LENGTH);
  const summary = { address, site, title, byline, excerpt };
  const content = { article, body, addressKeys };
  await insertRow(connection, {
    id,
    sealed_summary: await PageCipher.sealFields(summaryLabel(id), summary),
    sealed_content: await PageCipher.sealFields(contentLabel(id), content),
    picture_names: JSON.stringify(pictureNames),
    saved_at: savedAt,
    is_removed: 0,
    is_unsynced: isUnsynced ? 1 : 0,
  });
  for (const addressKey of addressKeys) {
    await connection.executeCached(
      `INSERT OR IGNORE INTO page_addresses (hidden_address, page_id)
       VALUES (:hidden_address, :id)`,
      { hidden_address: await PageCipher.hiddenAddress(addressKey), id }
    );
  }
}

export function insertRemovedPage(connection, { id, pictureNames, savedAt }) {
  return insertRow(connection, {
    id,
    sealed_summary: null,
    sealed_content: null,
    picture_names: JSON.stringify(pictureNames),
    saved_at: savedAt,
    is_removed: 1,
    is_unsynced: 1,
  });
}

export async function insertPicture(connection, id, { name, bytes }) {
  await connection.executeCached(
    `INSERT OR REPLACE INTO pictures (page_id, name, sealed_bytes)
     VALUES (:id, :name, :sealed_bytes)`,
    {
      id,
      name,
      sealed_bytes: await PageCipher.seal(pictureLabel(id, name), bytes),
    }
  );
}

export async function summaryOf(row) {
  const id = row.getResultByName("id");
  const summary = await PageCipher.openFields(
    summaryLabel(id),
    bytesIn(row, "sealed_summary")
  );
  return { id, savedAt: row.getResultByName("saved_at"), ...summary };
}

export function contentOf(row) {
  return PageCipher.openFields(
    contentLabel(row.getResultByName("id")),
    bytesIn(row, "sealed_content")
  );
}

export function pictureOf(row, id, name) {
  return PageCipher.open(pictureLabel(id, name), bytesIn(row, "sealed_bytes"));
}
