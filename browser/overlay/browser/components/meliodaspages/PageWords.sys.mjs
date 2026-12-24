export const MATCH_START = "\u0002";
export const MATCH_END = "\u0003";

const PREPARATION = [
  "PRAGMA temp_store = MEMORY",
  "ATTACH DATABASE ':memory:' AS words",
  "PRAGMA words.auto_vacuum = FULL",
];

export function searchExpression(text) {
  const words = text.normalize().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.map(word => `"${word}"*`).join(" ");
}

export const PageWords = {
  isBuilt: false,

  async prepare(connection) {
    for (const statement of PREPARATION) {
      await connection.execute(statement);
    }
  },

  async create(connection) {
    await connection.execute(
      `CREATE VIRTUAL TABLE words.page_words USING fts5(
         page_id UNINDEXED, title, body,
         tokenize = 'unicode61 remove_diacritics 2'
       )`
    );
  },

  insert(connection, { id, title, byline, body }) {
    return connection.executeCached(
      `INSERT INTO words.page_words (page_id, title, body)
       VALUES (:id, :title, :body)`,
      { id, title: `${title} ${byline}`, body }
    );
  },

  async add(connection, page) {
    if (this.isBuilt) {
      await this.insert(connection, page);
    }
  },

  async remove(connection, id) {
    if (this.isBuilt) {
      await connection.executeCached(
        "DELETE FROM words.page_words WHERE page_id = :id",
        { id }
      );
    }
  },

  find(connection, expression, limit) {
    return connection.executeCached(
      `SELECT page.id, page.sealed_summary, page.saved_at,
              snippet(page_words, 2, :match_start, :match_end, '…', 24)
                AS excerpt
       FROM words.page_words
       JOIN pages AS page ON page.id = page_words.page_id
       WHERE page_words MATCH :expression
       ORDER BY page_words.rank
       LIMIT :limit`,
      {
        expression,
        limit,
        match_start: MATCH_START,
        match_end: MATCH_END,
      }
    );
  },

  async drop(connection) {
    if (this.isBuilt) {
      await connection.execute("DROP TABLE words.page_words");
      this.isBuilt = false;
    }
  },
};
