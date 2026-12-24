import { PageCipher } from "moz-src:///browser/components/meliodaspages/PageCipher.sys.mjs";
import {
  insertPage,
  insertPicture,
  insertRemovedPage,
  PAGE_TABLES,
} from "moz-src:///browser/components/meliodaspages/PageRecords.sys.mjs";

const READABLE_TABLES = ["pages", "page_addresses", "pictures"];

function readablePage(row, addressKeys) {
  const field = name => row.getResultByName(name);
  return {
    id: field("id"),
    address: field("address"),
    site: field("site"),
    title: field("title"),
    byline: field("byline"),
    article: field("article"),
    body: field("body"),
    pictureNames: JSON.parse(field("picture_names")),
    savedAt: field("saved_at"),
    addressKeys,
  };
}

async function addressKeysOf(connection, id) {
  const rows = await connection.executeCached(
    "SELECT address_key FROM readable_page_addresses WHERE page_id = :id",
    { id }
  );
  return rows.map(row => row.getResultByName("address_key"));
}

async function convertPage(connection, id) {
  const [row] = await connection.executeCached(
    "SELECT * FROM readable_pages WHERE id = :id",
    { id }
  );
  const page = readablePage(row, await addressKeysOf(connection, id));
  if (row.getResultByName("is_removed")) {
    await insertRemovedPage(connection, page);
    return;
  }
  await insertPage(connection, page, Boolean(row.getResultByName("is_unsynced")));
}

async function convertPicture(connection, rowId) {
  const [row] = await connection.executeCached(
    "SELECT page_id, name, bytes FROM readable_pictures WHERE rowid = :row_id",
    { row_id: rowId }
  );
  await insertPicture(connection, row.getResultByName("page_id"), {
    name: row.getResultByName("name"),
    bytes: Uint8Array.from(row.getResultByName("bytes")),
  });
}

async function convertEach(connection, query, convert) {
  const rows = await connection.execute(query);
  for (const row of rows) {
    await convert(connection, row.getResultByIndex(0));
  }
}

export async function convertReadablePages(connection, schemaVersion) {
  await PageCipher.keys();
  await connection.executeTransaction(async () => {
    for (const table of READABLE_TABLES) {
      await connection.execute(
        `ALTER TABLE ${table} RENAME TO readable_${table}`
      );
    }
    for (const statement of PAGE_TABLES) {
      await connection.execute(statement);
    }
    await convertEach(connection, "SELECT id FROM readable_pages", convertPage);
    await convertEach(
      connection,
      "SELECT rowid FROM readable_pictures",
      convertPicture
    );
    for (const table of READABLE_TABLES) {
      await connection.execute(`DROP TABLE readable_${table}`);
    }
    await connection.execute("DROP TABLE page_words");
    await connection.setSchemaVersion(schemaVersion);
  });
  await connection.execute("VACUUM");
}
