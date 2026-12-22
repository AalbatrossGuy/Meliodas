import { RecordBook } from "moz-src:///browser/components/meliodaseditor/RecordBook.sys.mjs";

const SNIPPET_ID = /^[0-9a-f-]{36}$/;

export const SNIPPETS_CHANGED = "meliodas-snippets:changed";

function isValidSnippet(snippet) {
  return (
    SNIPPET_ID.test(snippet.id) &&
    ["name", "language", "code"].every(
      field => typeof snippet[field] === "string"
    ) &&
    Array.isArray(snippet.tags) &&
    snippet.tags.every(tag => typeof tag === "string")
  );
}

const book = new RecordBook("meliodas-snippets.json", {
  keyOf: ({ id }) => id,
  isValid: isValidSnippet,
  onLoad: () => {},
  onChange: () => Services.obs.notifyObservers(null, SNIPPETS_CHANGED),
});

export const SnippetStore = {
  book,

  init() {
    return book.init();
  },

  search(text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return book
      .list()
      .filter(({ name, language, code, tags }) => {
        const searched = [name, language, code, ...tags].join(" ").toLowerCase();
        return words.every(word => searched.includes(word));
      })
      .sort((first, second) => first.name.localeCompare(second.name));
  },

  save({ id = "", name, language, code, tags }) {
    return book.put({
      id: id || Services.uuid.generateUUID().toString().slice(1, -1),
      name,
      language,
      code,
      tags,
    });
  },

  remove(id) {
    return book.remove(id, { id });
  },

  toSync({ id, name, language, code, tags, updatedAt, isRemoved }) {
    return isRemoved
      ? { id, updatedAt, deleted: true }
      : { id, name, language, code, tags, updatedAt };
  },
};
