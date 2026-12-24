import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";
import {
  isRemoteChosen,
  settledTime,
} from "moz-src:///browser/components/meliodassync/RecordOrder.sys.mjs";

const trustFile = new EncryptedFile("meliodas-site-trust.json");
const SITE = /^[a-z0-9._-]{1,253}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHOICES = ["paused", "trusted"];

export const SITE_TRUST_CHANGED = "meliodas-site-trust:changed";

function isDate(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isValidRecord(record) {
  return (
    record !== null && typeof record === "object" && SITE.test(record.site)
  );
}

function isValidChoice(choice) {
  return (
    isValidRecord(choice) &&
    CHOICES.includes(choice.choice) &&
    isDate(choice.registeredAt) &&
    isDate(choice.chosenAt)
  );
}

export const SiteTrust = {
  records: new Map(),
  loading: null,
  isReady: false,
  pendingWrite: Promise.resolve(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const { sites = "[]" } = await trustFile.read();
    for (const record of JSON.parse(sites).filter(isValidRecord)) {
      this.records.set(record.site, record);
    }
    this.isReady = true;
  },

  save() {
    const write = () =>
      trustFile.write({ sites: JSON.stringify([...this.records.values()]) });
    this.pendingWrite = this.pendingWrite.then(write, write);
    this.pendingWrite.catch(console.error);
    Services.obs.notifyObservers(null, SITE_TRUST_CHANGED);
  },

  get(site) {
    return this.records.get(site) ?? { site };
  },

  update(site, changes) {
    this.records.set(site, { ...this.get(site), ...changes });
    this.save();
  },

  remove(site) {
    if (this.records.delete(site)) {
      this.save();
    }
  },

  paused() {
    return [...this.records.values()].filter(({ isPaused }) => isPaused);
  },

  choose(site, choice) {
    this.update(site, { choice, chosenAt: Date.now(), isUnsynced: true });
  },

  newerChoices(incoming) {
    return incoming
      .filter(({ fields }) => isValidChoice(fields))
      .filter(record => this.isNewer(record))
      .map(({ fields }) => ({
        ...fields,
        chosenAt: settledTime(fields.chosenAt),
      }));
  },

  isNewer(record) {
    const { site, registeredAt, chosenAt } = record.fields;
    const known = this.get(site);
    const isForEarlierOwner =
      registeredAt + DAY_MS < (known.registeredAt ?? 0);
    const isChosen =
      !known.choice ||
      isRemoteChosen(record, {
        isEdited: known.isUnsynced,
        localTime: known.chosenAt,
        remoteTime: settledTime(chosenAt),
      });
    return isChosen && !isForEarlierOwner;
  },

  acceptChoice({ site, choice, registeredAt, chosenAt }) {
    this.update(site, { choice, registeredAt, chosenAt, isUnsynced: false });
  },

  markAllUnsynced() {
    for (const record of this.records.values()) {
      record.isUnsynced = Boolean(record.choice);
    }
  },

  unsynced() {
    return [...this.records.values()].filter(({ isUnsynced }) => isUnsynced);
  },

  markSynced(sent) {
    for (const record of sent) {
      record.isUnsynced = false;
    }
    this.save();
  },

  toSync({ site, choice, registeredAt = 0, chosenAt }) {
    return { site, choice, registeredAt, chosenAt };
  },
};
