import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
});

const FOLDER_NAME = "meliodas-editor";
const DRAFT_SUFFIX = ".draft";
const SESSION_FILE = "session.sealed";
const DRAFT_ID = /^[0-9a-f-]{36}$/;
const VECTOR_LENGTH = 12;
const KEY_LENGTH = 32;
const CLOSED_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const EMPTY_SESSION = {
  openIds: [],
  activeId: "",
  folders: [],
  onlineProjects: [],
};

const keyFile = new EncryptedFile("meliodas-editor-key.json");

async function loadKey() {
  let { key } = await keyFile.read();
  if (!key) {
    key = crypto.getRandomValues(new Uint8Array(KEY_LENGTH)).toBase64();
    await keyFile.write({ key });
  }
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.fromBase64(key),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"]
  );
}

export const DraftStore = {
  loadingKey: null,
  writes: new Map(),
  isBlocking: false,

  get folder() {
    return PathUtils.join(PathUtils.profileDir, FOLDER_NAME);
  },

  key() {
    return (this.loadingKey ??= loadKey());
  },

  algorithm(name, iv) {
    return {
      name: "AES-GCM",
      iv,
      additionalData: new TextEncoder().encode(name),
    };
  },

  async seal(name, contents) {
    const iv = crypto.getRandomValues(new Uint8Array(VECTOR_LENGTH));
    const sealed = await crypto.subtle.encrypt(
      this.algorithm(name, iv),
      await this.key(),
      new TextEncoder().encode(JSON.stringify(contents))
    );
    const bytes = new Uint8Array(VECTOR_LENGTH + sealed.byteLength);
    bytes.set(iv);
    bytes.set(new Uint8Array(sealed), VECTOR_LENGTH);
    return bytes;
  },

  async open(name) {
    const bytes = await IOUtils.read(PathUtils.join(this.folder, name));
    const opened = await crypto.subtle.decrypt(
      this.algorithm(name, bytes.slice(0, VECTOR_LENGTH)),
      await this.key(),
      bytes.slice(VECTOR_LENGTH)
    );
    return JSON.parse(new TextDecoder().decode(opened));
  },

  inOrder(name, work) {
    const previous = this.writes.get(name) ?? Promise.resolve();
    const current = previous.catch(() => null).then(work);
    this.writes.set(name, current);
    const forget = () => {
      if (this.writes.get(name) === current) {
        this.writes.delete(name);
      }
    };
    current.then(forget, forget);
    this.finishBeforeQuit();
    return current;
  },

  finishBeforeQuit() {
    if (this.isBlocking) {
      return;
    }
    this.isBlocking = true;
    lazy.AsyncShutdown.profileBeforeChange.addBlocker(
      "Meliodas Editor: saving drafts",
      () => Promise.allSettled([...this.writes.values()])
    );
  },

  write(name, contents) {
    return this.inOrder(name, async () => {
      await IOUtils.makeDirectory(this.folder);
      const path = PathUtils.join(this.folder, name);
      await IOUtils.write(path, await this.seal(name, contents), {
        tmpPath: `${path}.tmp`,
      });
    });
  },

  saveDraft(draft) {
    return this.write(draft.id + DRAFT_SUFFIX, draft);
  },

  removeDraft(id) {
    const name = id + DRAFT_SUFFIX;
    return this.inOrder(name, () =>
      IOUtils.remove(PathUtils.join(this.folder, name), { ignoreAbsent: true })
    );
  },

  saveSession(session) {
    return this.write(SESSION_FILE, session);
  },

  async loadSyncState(name) {
    const exists = await IOUtils.exists(PathUtils.join(this.folder, name));
    return exists ? this.open(name) : {};
  },

  async loadSession() {
    const exists = await IOUtils.exists(
      PathUtils.join(this.folder, SESSION_FILE)
    );
    return exists
      ? { ...EMPTY_SESSION, ...(await this.open(SESSION_FILE)) }
      : { ...EMPTY_SESSION };
  },

  async draftIds() {
    if (!(await IOUtils.exists(this.folder))) {
      return [];
    }
    return (await IOUtils.getChildren(this.folder))
      .map(path => PathUtils.filename(path))
      .filter(name => name.endsWith(DRAFT_SUFFIX))
      .map(name => name.slice(0, -DRAFT_SUFFIX.length))
      .filter(id => DRAFT_ID.test(id));
  },

  async openDraft(id, maxBytes) {
    const name = id + DRAFT_SUFFIX;
    const { size } = await IOUtils.stat(PathUtils.join(this.folder, name));
    return size > maxBytes ? null : this.open(name);
  },

  async loadDrafts({ maxBytes = Infinity } = {}) {
    const ids = await this.draftIds();
    const results = await Promise.allSettled(
      ids.map(id => this.openDraft(id, maxBytes))
    );
    const drafts = results.map(({ value }) => value).filter(Boolean);
    const readIds = new Set(drafts.map(({ id }) => id));
    const oldest = Date.now() - CLOSED_LIFETIME_MS;
    const isExpired = ({ closedAt }) => closedAt && closedAt < oldest;
    for (const { id } of drafts.filter(isExpired)) {
      await this.removeDraft(id);
    }
    return {
      drafts: drafts.filter(draft => !isExpired(draft)),
      unreadable: results.filter(({ status }) => status === "rejected").length,
      skippedIds: ids.filter(id => !readIds.has(id)),
    };
  },
};

export const ForgetfulStore = {
  saveDraft: async () => {},
  removeDraft: async () => {},
  saveSession: async () => {},
  loadSession: async () => ({ ...EMPTY_SESSION }),
  loadDrafts: async () => ({ drafts: [], unreadable: 0, skippedIds: [] }),
};
