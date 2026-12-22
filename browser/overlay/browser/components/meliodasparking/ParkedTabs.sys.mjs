import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const parkedFile = new EncryptedFile("meliodas-parked-tabs.json");
const PARKED_ID = /^[0-9a-f-]{36}$/;
const WEB_ADDRESS = /^https?:\/\//;
const TEXT_FIELDS = ["address", "site", "title", "note", "deviceId", "deviceName"];
const DATE_FIELDS = ["parkedAt", "remindAt", "signInExpiresAt"];

export const PARKED_TABS_CHANGED = "meliodas-parked-tabs:changed";

function isValidTab(tab) {
  return (
    tab !== null &&
    typeof tab === "object" &&
    PARKED_ID.test(tab.id) &&
    TEXT_FIELDS.every(name => typeof tab[name] === "string") &&
    DATE_FIELDS.every(
      name => Number.isSafeInteger(tab[name]) && tab[name] >= 0
    ) &&
    WEB_ADDRESS.test(tab.address)
  );
}

export const ParkedTabs = {
  tabs: new Map(),
  loading: null,
  pendingWrite: Promise.resolve(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const { tabs = "[]" } = await parkedFile.read();
    for (const tab of JSON.parse(tabs)) {
      this.tabs.set(tab.id, tab);
    }
  },

  save() {
    const write = () =>
      parkedFile.write({ tabs: JSON.stringify([...this.tabs.values()]) });
    this.pendingWrite = this.pendingWrite.then(write, write);
    Services.obs.notifyObservers(null, PARKED_TABS_CHANGED);
    return this.pendingWrite;
  },

  list(searchText = "") {
    const words = searchText.toLowerCase().split(/\s+/).filter(Boolean);
    return [...this.tabs.values()]
      .filter(({ isRemoved }) => !isRemoved)
      .filter(({ title, address, note }) => {
        const text = `${title} ${address} ${note}`.toLowerCase();
        return words.every(word => text.includes(word));
      })
      .sort((first, second) => second.parkedAt - first.parkedAt);
  },

  get(id) {
    const tab = this.tabs.get(id);
    return tab?.isRemoved ? null : (tab ?? null);
  },

  add(tab) {
    this.tabs.set(tab.id, tab);
    return this.save();
  },

  change(id, changes) {
    const tab = this.get(id);
    if (!tab) {
      return this.pendingWrite;
    }
    this.tabs.set(id, { ...tab, ...changes, isUnsynced: true });
    return this.save();
  },

  remove(id) {
    if (!this.tabs.has(id)) {
      return this.pendingWrite;
    }
    this.tabs.set(id, { id, isRemoved: true, isUnsynced: true });
    return this.save();
  },

  async removeSite(site) {
    await this.init();
    for (const tab of this.list().filter(parked => parked.site === site)) {
      await this.remove(tab.id);
    }
  },

  unsynced() {
    return [...this.tabs.values()].filter(({ isUnsynced }) => isUnsynced);
  },

  markSynced(sent) {
    for (const tab of sent) {
      if (tab.isRemoved) {
        this.tabs.delete(tab.id);
      } else if (this.tabs.get(tab.id) === tab) {
        this.tabs.set(tab.id, { ...tab, isUnsynced: false });
      }
    }
    return this.save();
  },

  applyRemote(records, { isComplete }) {
    if (isComplete) {
      const idsOnServer = new Set(records.map(({ id }) => id));
      for (const id of this.tabs.keys()) {
        if (!idsOnServer.has(id)) {
          this.tabs.delete(id);
        }
      }
    }
    for (const { id, fields } of records) {
      if (fields.deleted) {
        this.tabs.delete(id);
      } else if (isValidTab({ ...fields, id }) && !this.tabs.get(id)?.isUnsynced) {
        this.tabs.set(id, { ...this.toSync(fields), id });
      }
    }
    return this.save();
  },

  toSync(tab) {
    const names = [...TEXT_FIELDS, ...DATE_FIELDS, "containerName"];
    return Object.fromEntries(names.map(name => [name, tab[name] ?? ""]));
  },
};
