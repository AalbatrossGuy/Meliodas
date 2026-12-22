const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
});

const FILE_NAME = "meliodas-pages.sqlite";
const SCHEMA_VERSION = 1;
const MAX_RESULTS = 200;
const PAGE_ID = /^[0-9a-f-]{36}$/;
const PICTURE_NAME = /^(?:picture|view)-\d{1,3}$/;
const PICTURE_TYPE = "image/webp";

export const PAGES_CHANGED = "meliodas-pages:changed";
export const MATCH_START = "\u0002";
export const MATCH_END = "\u0003";

const SCHEMA = [
  `CREATE TABLE pages (
     id TEXT PRIMARY KEY,
     address TEXT NOT NULL,
     site TEXT NOT NULL,
     title TEXT NOT NULL,
     byline TEXT NOT NULL,
     article TEXT NOT NULL,
     body TEXT NOT NULL,
     picture_names TEXT NOT NULL,
     saved_at INTEGER NOT NULL,
     is_removed INTEGER NOT NULL DEFAULT 0,
     is_unsynced INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE TABLE page_addresses (
     address_key TEXT NOT NULL,
     page_id TEXT NOT NULL,
     PRIMARY KEY (address_key, page_id)
   )`,
  `CREATE TABLE pictures (
     page_id TEXT NOT NULL,
     name TEXT NOT NULL,
     bytes BLOB NOT NULL,
     PRIMARY KEY (page_id, name)
   )`,
  `CREATE VIRTUAL TABLE page_words USING fts5(
     page_id UNINDEXED, title, body,
     tokenize = 'unicode61 remove_diacritics 2'
   )`,
];

const SUMMARY_COLUMNS =
  "page.id, page.address, page.site, page.title, page.byline, page.saved_at";

function summaryOf(row) {
  const field = name => row.getResultByName(name);
  return {
    id: field("id"),
    address: field("address"),
    site: field("site"),
    title: field("title"),
    byline: field("byline"),
    savedAt: field("saved_at"),
  };
}

function pageOf(row) {
  const field = name => row.getResultByName(name);
  return {
    ...summaryOf(row),
    article: field("article"),
    body: field("body"),
    pictureNames: JSON.parse(field("picture_names")),
    isRemoved: Boolean(field("is_removed")),
  };
}

function searchExpression(text) {
  const words = text.normalize().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.map(word => `"${word}"*`).join(" ");
}

function isValidPage(page) {
  const texts = ["address", "site", "title", "byline", "article", "body"];
  return (
    texts.every(name => typeof page[name] === "string") &&
    /^https?:/.test(page.address) &&
    Number.isSafeInteger(page.savedAt) &&
    [page.pictureNames, page.addressKeys].every(Array.isArray) &&
    page.pictureNames.every(name => PICTURE_NAME.test(name)) &&
    page.addressKeys.every(key => typeof key === "string")
  );
}

export function isPictureName(name) {
  return typeof name === "string" && PICTURE_NAME.test(name);
}

export const PageStore = {
  opening: null,

  connection() {
    return (this.opening ??= this.open());
  },

  async open() {
    const connection = await lazy.Sqlite.openConnection({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
      extensions: ["fts5"],
    });
    lazy.AsyncShutdown.profileBeforeChange.addBlocker(
      "Saved pages: closing the database",
      () => connection.close()
    );
    if ((await connection.getSchemaVersion()) < SCHEMA_VERSION) {
      await connection.executeTransaction(async () => {
        for (const statement of SCHEMA) {
          await connection.execute(statement);
        }
        await connection.setSchemaVersion(SCHEMA_VERSION);
      });
    }
    return connection;
  },

  async write(work) {
    const connection = await this.connection();
    await connection.executeTransaction(() => work(connection));
    Services.obs.notifyObservers(null, PAGES_CHANGED);
  },

  async insertPage(connection, page, isUnsynced) {
    const { id, title, body } = page;
    await connection.executeCached(
      `INSERT INTO pages (id, address, site, title, byline, article, body,
                          picture_names, saved_at, is_unsynced)
       VALUES (:id, :address, :site, :title, :byline, :article, :body,
               :picture_names, :saved_at, :is_unsynced)`,
      {
        id,
        address: page.address,
        site: page.site,
        title,
        byline: page.byline,
        article: page.article,
        body,
        picture_names: JSON.stringify(page.pictureNames),
        saved_at: page.savedAt,
        is_unsynced: isUnsynced ? 1 : 0,
      }
    );
    await connection.executeCached(
      "INSERT INTO page_words (page_id, title, body) VALUES (:id, :title, :body)",
      { id, title: `${title} ${page.byline}`, body }
    );
    for (const key of page.addressKeys) {
      await connection.executeCached(
        `INSERT OR IGNORE INTO page_addresses (address_key, page_id)
         VALUES (:key, :id)`,
        { key, id }
      );
    }
  },

  async insertPicture(connection, id, { name, bytes }) {
    await connection.executeCached(
      `INSERT OR REPLACE INTO pictures (page_id, name, bytes)
       VALUES (:id, :name, :bytes)`,
      { id, name, bytes }
    );
  },

  async deleteContents(connection, id) {
    for (const statement of [
      "DELETE FROM page_words WHERE page_id = :id",
      "DELETE FROM page_addresses WHERE page_id = :id",
      "DELETE FROM pictures WHERE page_id = :id",
    ]) {
      await connection.executeCached(statement, { id });
    }
  },

  async add(page, pictures) {
    const id = Services.uuid.generateUUID().toString().slice(1, -1);
    const pictureNames = pictures.map(({ name }) => name);
    await this.write(async connection => {
      await this.insertPage(connection, { ...page, id, pictureNames }, true);
      for (const picture of pictures) {
        await this.insertPicture(connection, id, picture);
      }
    });
    return id;
  },

  async list(searchText = "") {
    const connection = await this.connection();
    const expression = searchExpression(searchText);
    if (!expression) {
      const rows = await connection.executeCached(
        `SELECT ${SUMMARY_COLUMNS}, substr(page.body, 1, 200) AS excerpt
         FROM pages AS page
         WHERE page.is_removed = 0
         ORDER BY page.saved_at DESC
         LIMIT :limit`,
        { limit: MAX_RESULTS }
      );
      return rows.map(row => ({
        ...summaryOf(row),
        excerpt: row.getResultByName("excerpt"),
      }));
    }
    const rows = await connection.executeCached(
      `SELECT ${SUMMARY_COLUMNS},
              snippet(page_words, 2, :match_start, :match_end, '…', 24) AS excerpt
       FROM page_words
       JOIN pages AS page ON page.id = page_words.page_id
       WHERE page_words MATCH :expression
       ORDER BY page_words.rank
       LIMIT :limit`,
      {
        expression,
        limit: MAX_RESULTS,
        match_start: MATCH_START,
        match_end: MATCH_END,
      }
    );
    return rows.map(row => ({
      ...summaryOf(row),
      excerpt: row.getResultByName("excerpt"),
    }));
  },

  async count() {
    const connection = await this.connection();
    const [row] = await connection.executeCached(
      "SELECT COUNT(*) AS total FROM pages WHERE is_removed = 0"
    );
    return row.getResultByName("total");
  },

  async get(id) {
    const connection = await this.connection();
    const [row] = await connection.executeCached(
      "SELECT * FROM pages WHERE id = :id",
      { id }
    );
    return row ? pageOf(row) : null;
  },

  async latestCopy(key) {
    const connection = await this.connection();
    const [row] = await connection.executeCached(
      `SELECT ${SUMMARY_COLUMNS}
       FROM page_addresses AS known
       JOIN pages AS page ON page.id = known.page_id
       WHERE known.address_key = :key
       ORDER BY page.saved_at DESC
       LIMIT 1`,
      { key }
    );
    return row ? summaryOf(row) : null;
  },

  async addressKeys(id) {
    const connection = await this.connection();
    const rows = await connection.executeCached(
      "SELECT address_key FROM page_addresses WHERE page_id = :id",
      { id }
    );
    return rows.map(row => row.getResultByName("address_key"));
  },

  async picture(id, name) {
    const connection = await this.connection();
    const [row] = await connection.executeCached(
      "SELECT bytes FROM pictures WHERE page_id = :id AND name = :name",
      { id, name }
    );
    return row ? Uint8Array.from(row.getResultByName("bytes")) : null;
  },

  async keepPicture(id, picture) {
    const connection = await this.connection();
    await this.insertPicture(connection, id, picture);
  },

  remove(id) {
    return this.write(async connection => {
      await this.deleteContents(connection, id);
      await connection.executeCached(
        `UPDATE pages
         SET is_removed = 1, is_unsynced = 1, title = '', byline = '',
             article = '', body = '', address = '', site = ''
         WHERE id = :id`,
        { id }
      );
    });
  },

  async removeSite(site) {
    const connection = await this.connection();
    const rows = await connection.executeCached(
      "SELECT id FROM pages WHERE site = :site AND is_removed = 0",
      { site }
    );
    for (const row of rows) {
      await this.remove(row.getResultByName("id"));
    }
  },

  async applyRemote(id, fields) {
    if (!PAGE_ID.test(id)) {
      return;
    }
    const current = await this.get(id);
    if (fields.deleted) {
      if (current) {
        await this.erase(id);
      }
      return;
    }
    if (!current && isValidPage(fields)) {
      await this.write(connection =>
        this.insertPage(connection, { ...fields, id }, false)
      );
    }
  },

  erase(id) {
    return this.write(async connection => {
      await this.deleteContents(connection, id);
      await connection.executeCached("DELETE FROM pages WHERE id = :id", { id });
    });
  },

  async markUnsyncedExcept(idsOnServer) {
    const connection = await this.connection();
    await connection.executeCached("UPDATE pages SET is_unsynced = 1");
    for (const id of idsOnServer) {
      await connection.executeCached(
        "UPDATE pages SET is_unsynced = 0 WHERE id = :id AND is_removed = 0",
        { id }
      );
    }
  },

  async unsynced() {
    const connection = await this.connection();
    const rows = await connection.executeCached(
      "SELECT id FROM pages WHERE is_unsynced = 1 ORDER BY saved_at"
    );
    return rows.map(row => row.getResultByName("id"));
  },

  async markSynced(id) {
    const connection = await this.connection();
    await connection.executeCached(
      "UPDATE pages SET is_unsynced = 0 WHERE id = :id",
      { id }
    );
  },

  pictureType: PICTURE_TYPE,
};
