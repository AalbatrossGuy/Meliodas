import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  DeferredTask: "resource://gre/modules/DeferredTask.sys.mjs",
});

const KEEP_PREF = "meliodas.forms.keepDrafts";
const RESTART_PREF = "meliodas.forms.keepForRestart";
const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_MS = 7 * DAY_MS;
const SENT_LIFETIME_MS = DAY_MS;
const MOST_DRAFTS = 200;
const WRITE_DELAY_MS = 1000;
const file = new EncryptedFile("meliodas-drafts.json");

function isKept() {
  return Services.prefs.getBoolPref(KEEP_PREF, false);
}

function isKeptForRestart() {
  return Services.prefs.getBoolPref(RESTART_PREF, false);
}

function isUnsent({ savedAt, expiresAt }) {
  return expiresAt === savedAt + LIFETIME_MS;
}

export function draftKey({ origin, originSuffix, path, field }) {
  const { tag, name, id, position } = field;
  return JSON.stringify([origin, originSuffix, path, tag, name, id, position]);
}

export const DraftStore = {
  drafts: new Map(),
  loading: null,
  writeTask: null,
  writing: Promise.resolve(),
  isRestarting: false,
  hasReturned: false,

  load() {
    this.loading ??= this.readFile().catch(console.error);
    return this.loading;
  },

  get isBackFromRestart() {
    return this.hasReturned || (isKeptForRestart() && !this.isRestarting);
  },

  async readFile() {
    if (!isKept() && !isKeptForRestart()) {
      await file.remove();
      return;
    }
    const { drafts = "[]" } = await file.read();
    const stored = new Map(
      JSON.parse(drafts).map(draft => [draftKey(draft), draft])
    );
    this.drafts = new Map([...stored, ...this.drafts]);
    if (isKeptForRestart()) {
      this.hasReturned = true;
      await this.forgetRestart();
    }
  },

  async keepForRestart() {
    await this.load();
    this.isRestarting = true;
    Services.prefs.setBoolPref(RESTART_PREF, true);
    await this.write();
  },

  async forgetRestart() {
    this.isRestarting = false;
    Services.prefs.clearUserPref(RESTART_PREF);
    await this.write();
  },

  peek(key) {
    const draft = this.drafts.get(key);
    return draft && draft.expiresAt > Date.now() ? draft : null;
  },

  async get(key) {
    await this.load();
    return this.peek(key);
  },

  async set(place, text) {
    await this.load();
    const key = draftKey(place);
    const savedAt = Date.now();
    this.drafts.delete(key);
    this.drafts.set(key, {
      ...place,
      text,
      savedAt,
      expiresAt: savedAt + LIFETIME_MS,
    });
    while (this.drafts.size > MOST_DRAFTS) {
      this.drafts.delete(this.drafts.keys().next().value);
    }
    this.writeSoon();
  },

  async markSent(key) {
    await this.load();
    const draft = this.drafts.get(key);
    if (!draft) {
      return;
    }
    draft.expiresAt = Math.min(draft.expiresAt, Date.now() + SENT_LIFETIME_MS);
    this.writeSoon();
  },

  async remove(key) {
    await this.load();
    if (this.drafts.delete(key)) {
      await this.write();
    }
  },

  async removeWhere(isMatch) {
    await this.load();
    for (const [key, draft] of this.drafts) {
      if (isMatch(draft)) {
        this.drafts.delete(key);
      }
    }
    await this.write();
  },

  clear() {
    this.drafts = new Map();
    this.loading = Promise.resolve();
    return this.write();
  },

  async persistenceChanged() {
    if (isKept()) {
      await this.load();
    }
    await this.write();
  },

  writeSoon() {
    if (!isKept()) {
      return;
    }
    if (!this.writeTask) {
      this.writeTask = new lazy.DeferredTask(
        () => this.write(),
        WRITE_DELAY_MS
      );
      IOUtils.profileBeforeChange.addBlocker("Meliodas typed drafts", () =>
        this.writeTask.finalize()
      );
    }
    this.writeTask.arm();
  },

  write() {
    this.writing = this.writing.then(() => this.writeFile()).catch(console.error);
    return this.writing;
  },

  writeFile() {
    const isLasting = isKept();
    const live = [...this.drafts.values()].filter(
      draft => draft.expiresAt > Date.now() && (isLasting || isUnsent(draft))
    );
    if (!(isLasting || isKeptForRestart()) || !live.length) {
      return file.remove();
    }
    return file.write({ drafts: JSON.stringify(live) });
  },
};
