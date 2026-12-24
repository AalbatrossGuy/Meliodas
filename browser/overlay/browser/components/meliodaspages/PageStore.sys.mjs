import { convertReadablePages } from "moz-src:///browser/components/meliodaspages/PageConversion.sys.mjs";
import { PageCipher } from "moz-src:///browser/components/meliodaspages/PageCipher.sys.mjs";
import {
  contentOf,
  insertPage,
  insertPicture,
  PAGE_TABLES,
  pictureOf,
  summaryOf,
} from "moz-src:///browser/components/meliodaspages/PageRecords.sys.mjs";
import {
  PageWords,
  searchExpression,
} from "moz-src:///browser/components/meliodaspages/PageWords.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
});

const FILE_NAME = "meliodas-pages.sqlite";
const ENCRYPTED_PREF = "meliodas.pages.encrypted";
const SYNC_CURSOR = "pages";
const READABLE_SCHEMA_VERSION = 1;
const SCHEMA_VERSION = 2;
const MAX_RESULTS = 200;
const WORDS_KEPT_MS = 30 * 1000;
const LOCKED_RETRY_MS = 10 * 60 * 1000;
const PAGE_ID = /^[0-9a-f-]{36}$/;
const PICTURE_NAME = /^(?:picture|view)-\d{1,3}$/;
const PICTURE_TYPE = "image/webp";

export const PAGES_CHANGED = "meliodas-pages:changed";

function filePath() {
  return PathUtils.join(PathUtils.profileDir, FILE_NAME);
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

async function readableSummaries(rows) {
  const summaries = await Promise.all(
    rows.map(row =>
      summaryOf(row).catch(error => {
        console.error("A saved page could not be opened", error);
        return null;
      })
    )
  );
  return summaries.filter(Boolean);
}

async function createTables(connection) {
  await connection.executeTransaction(async () => {
    for (const statement of PAGE_TABLES) {
      await connection.execute(statement);
    }
    await connection.setSchemaVersion(SCHEMA_VERSION);
  });
}

async function openDatabase() {
  const connection = await lazy.Sqlite.openConnection({
    path: filePath(),
    extensions: ["fts5"],
  });
  try {
    const version = await connection.getSchemaVersion();
    if (version === READABLE_SCHEMA_VERSION) {
      await convertReadablePages(connection, SCHEMA_VERSION);
    } else if (version < SCHEMA_VERSION) {
      await createTables(connection);
    }
    await PageWords.prepare(connection);
  } catch (error) {
    await connection.close();
    throw error;
  }
  lazy.AsyncShutdown.profileBeforeChange.addBlocker(
    "Saved pages: closing the database",
    () => connection.close()
  );
  Services.prefs.setBoolPref(ENCRYPTED_PREF, true);
  return connection;
}

export function isPictureName(name) {
  return typeof name === "string" && PICTURE_NAME.test(name);
}

export const PageStore = {
  opening: null,
  wordsTimer: null,

  connection() {
    return (this.opening ??= openDatabase().catch(error => {
      this.opening = null;
      throw error;
    }));
  },

  async unlocked() {
    const connection = await this.connection();
    await PageCipher.keys(() => this.forgetUnreadable(connection));
    return connection;
  },

  async forgetUnreadable(connection) {
    await connection.executeTransaction(async () => {
      await connection.execute("DELETE FROM pages WHERE is_removed = 0");
      await connection.execute("DELETE FROM page_addresses");
      await connection.execute("DELETE FROM pictures");
    });
    SyncSettings.setCursor(SYNC_CURSOR, 0);
  },

  async encryptEarlierPages() {
    const isDone = Services.prefs.getBoolPref(ENCRYPTED_PREF, false);
    if (isDone || !(await IOUtils.exists(filePath()))) {
      return;
    }
    if (PageCipher.isLocked()) {
      lazy.setTimeout(
        () => this.encryptEarlierPages().catch(console.error),
        LOCKED_RETRY_MS
      );
      return;
    }
    await this.connection();
  },

  async write(work) {
    const connection = await this.connection();
    await connection.executeTransaction(() => work(connection));
    Services.obs.notifyObservers(null, PAGES_CHANGED);
  },

  async insert(page, pictures, isUnsynced) {
    await this.unlocked();
    await this.write(async connection => {
      await insertPage(connection, page, isUnsynced);
      await PageWords.add(connection, page);
      for (const picture of pictures) {
        await insertPicture(connection, page.id, picture);
      }
    });
  },

  async deleteContents(connection, id) {
    await PageWords.remove(connection, id);
    for (const statement of [
      "DELETE FROM page_addresses WHERE page_id = :id",
      "DELETE FROM pictures WHERE page_id = :id",
    ]) {
      await connection.executeCached(statement, { id });
    }
  },

  async add(page, pictures) {
    const id = Services.uuid.generateUUID().toString().slice(1, -1);
    const pictureNames = pictures.map(({ name }) => name);
    await this.insert({ ...page, id, pictureNames }, pictures, true);
    return id;
  },

  async list(searchText = "") {
    const connection = await this.unlocked();
    const expression = searchExpression(searchText);
    if (expression) {
      return this.search(connection, expression);
    }
    const rows = await connection.executeCached(
      `SELECT id, sealed_summary, saved_at
       FROM pages
       WHERE is_removed = 0
       ORDER BY saved_at DESC
       LIMIT :limit`,
      { limit: MAX_RESULTS }
    );
    return readableSummaries(rows);
  },

  async search(connection, expression) {
    lazy.clearTimeout(this.wordsTimer);
    const rows = await connection.executeTransaction(async () => {
      if (!PageWords.isBuilt) {
        await this.buildWords(connection);
      }
      return PageWords.find(connection, expression, MAX_RESULTS);
    });
    const excerpts = new Map(
      rows.map(row => [
        row.getResultByName("id"),
        row.getResultByName("excerpt"),
      ])
    );
    const summaries = await readableSummaries(rows);
    return summaries.map(summary => ({
      ...summary,
      excerpt: excerpts.get(summary.id),
    }));
  },

  async buildWords(connection) {
    await PageWords.create(connection);
    const ids = await connection.executeCached(
      "SELECT id FROM pages WHERE is_removed = 0"
    );
    for (const row of ids) {
      const page = await this.get(row.getResultByName("id")).catch(() => null);
      if (page) {
        await PageWords.insert(connection, page);
      }
    }
    PageWords.isBuilt = true;
  },

  releaseWords() {
    lazy.clearTimeout(this.wordsTimer);
    this.wordsTimer = lazy.setTimeout(
      () => this.dropWords().catch(console.error),
      WORDS_KEPT_MS
    );
  },

  async dropWords() {
    const connection = await this.connection();
    await connection.executeTransaction(() => PageWords.drop(connection));
  },

  async count() {
    const connection = await this.connection();
    const [row] = await connection.executeCached(
      "SELECT COUNT(*) AS total FROM pages WHERE is_removed = 0"
    );
    return row.getResultByName("total");
  },

  async get(id) {
    const connection = await this.unlocked();
    const [row] = await connection.executeCached(
      "SELECT * FROM pages WHERE id = :id",
      { id }
    );
    if (!row) {
      return null;
    }
    const pictureNames = JSON.parse(row.getResultByName("picture_names"));
    if (row.getResultByName("is_removed")) {
      return { id, pictureNames, isRemoved: true };
    }
    const [summary, content] = await Promise.all([
      summaryOf(row),
      contentOf(row),
    ]);
    return { ...summary, ...content, pictureNames, isRemoved: false };
  },

  async has(id) {
    const connection = await this.connection();
    const rows = await connection.executeCached(
      "SELECT id FROM pages WHERE id = :id",
      { id }
    );
    return rows.length > 0;
  },

  async latestCopy(addressKey) {
    if (PageCipher.isLocked()) {
      return null;
    }
    const connection = await this.unlocked();
    const rows = await connection.executeCached(
      `SELECT page.id, page.sealed_summary, page.saved_at
       FROM page_addresses AS known
       JOIN pages AS page ON page.id = known.page_id
       WHERE known.hidden_address = :hidden_address
       ORDER BY page.saved_at DESC
       LIMIT 1`,
      { hidden_address: await PageCipher.hiddenAddress(addressKey) }
    );
    const [copy] = await readableSummaries(rows);
    return copy ?? null;
  },

  async picture(id, name) {
    const connection = await this.unlocked();
    const [row] = await connection.executeCached(
      "SELECT sealed_bytes FROM pictures WHERE page_id = :id AND name = :name",
      { id, name }
    );
    return row ? pictureOf(row, id, name) : null;
  },

  async keepPicture(id, picture) {
    await insertPicture(await this.unlocked(), id, picture);
  },

  remove(id) {
    return this.write(async connection => {
      await this.deleteContents(connection, id);
      await connection.executeCached(
        `UPDATE pages
         SET is_removed = 1, is_unsynced = 1,
             sealed_summary = NULL, sealed_content = NULL
         WHERE id = :id`,
        { id }
      );
    });
  },

  async removeSite(site) {
    const connection = await this.unlocked();
    const rows = await connection.executeCached(
      "SELECT id, sealed_summary, saved_at FROM pages WHERE is_removed = 0"
    );
    for (const page of await readableSummaries(rows)) {
      if (page.site === site) {
        await this.remove(page.id);
      }
    }
  },

  async applyRemote(id, fields) {
    if (!PAGE_ID.test(id)) {
      return;
    }
    const isKnown = await this.has(id);
    if (fields.deleted) {
      if (isKnown) {
        await this.erase(id);
      }
      return;
    }
    if (!isKnown && isValidPage(fields)) {
      await this.insert({ ...fields, id }, [], false);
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
