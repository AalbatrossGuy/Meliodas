import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";
import { settledTime } from "moz-src:///browser/components/meliodassync/RecordOrder.sys.mjs";

const accountsFile = new EncryptedFile("meliodas-accounts.json");
const METHODS = ["password", "code", "provider", "passkey", "unknown"];
const SITE = /^[a-z0-9._-]{1,253}$/;
const MAX_NAME_LENGTH = 320;
const TIME_FIELDS = [
  "firstSignIn",
  "lastSignIn",
  "lastVisit",
  "addedAt",
  "deletedAt",
];

export const ACCOUNTS_CHANGED = "meliodas-accounts:changed";

function keyOf({ site, accountName }) {
  return `${site}\n${accountName.toLowerCase()}`;
}

function isDate(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isValidRecord(record) {
  return (
    record !== null &&
    typeof record === "object" &&
    SITE.test(record.site) &&
    typeof record.accountName === "string" &&
    record.accountName.length <= MAX_NAME_LENGTH &&
    (isDate(record.deletedAt) ||
      (METHODS.includes(record.method) &&
        typeof record.provider === "string" &&
        [record.firstSignIn, record.lastSignIn, record.lastVisit].every(isDate)))
  );
}

function cleanRecord(record) {
  const { site, accountName, deletedAt } = record;
  if (deletedAt) {
    return { site, accountName, deletedAt };
  }
  const { method, provider, firstSignIn, lastSignIn, lastVisit, addedAt } =
    record;
  return {
    site,
    accountName,
    method,
    provider,
    firstSignIn,
    lastSignIn,
    lastVisit,
    addedAt: isDate(addedAt) ? addedAt : 0,
  };
}

function withSettledTimes(record) {
  const times = TIME_FIELDS.filter(name => record[name]).map(name => [
    name,
    settledTime(record[name]),
  ]);
  return { ...record, ...Object.fromEntries(times) };
}

function earliest(first, second) {
  return Math.min(first || second, second || first);
}

function merged(current, incoming) {
  if (incoming.deletedAt || current.deletedAt) {
    const [removal, other] = incoming.deletedAt
      ? [incoming, current]
      : [current, incoming];
    const usedAt =
      other.deletedAt ?? Math.max(other.addedAt ?? 0, other.lastSignIn);
    return usedAt > removal.deletedAt ? other : removal;
  }
  const latest =
    incoming.lastSignIn > current.lastSignIn ? incoming : current;
  return {
    ...latest,
    firstSignIn: earliest(current.firstSignIn, incoming.firstSignIn),
    lastVisit: Math.max(current.lastVisit, incoming.lastVisit),
  };
}

function isSameRecord(first, second) {
  return (
    JSON.stringify(cleanRecord(first)) === JSON.stringify(cleanRecord(second))
  );
}

export const Accounts = {
  records: new Map(),
  loading: null,
  pendingWrite: Promise.resolve(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const { accounts = "[]" } = await accountsFile.read();
    for (const record of JSON.parse(accounts).filter(isValidRecord)) {
      this.records.set(keyOf(record), record);
    }
  },

  save() {
    const write = () =>
      accountsFile.write({ accounts: JSON.stringify([...this.records.values()]) });
    this.pendingWrite = this.pendingWrite.then(write, write);
    Services.obs.notifyObservers(null, ACCOUNTS_CHANGED);
    return this.pendingWrite;
  },

  list() {
    return [...this.records.values()].filter(({ deletedAt }) => !deletedAt);
  },

  put(record) {
    this.records.set(keyOf(record), { ...record, unsynced: true });
  },

  markRemoved(account) {
    const { site, accountName, isOnServer } = account;
    if (isOnServer) {
      this.put({ site, accountName, isOnServer, deletedAt: Date.now() });
    } else {
      this.records.delete(keyOf(account));
    }
  },

  mergeIn(incoming) {
    const current = this.records.get(keyOf(incoming));
    this.put(
      current
        ? { ...merged(current, incoming), isOnServer: current.isOnServer }
        : incoming
    );
  },

  nameFor(site, accountName) {
    const known = this.list().filter(account => account.site === site);
    const nameless = known.find(account => !account.accountName);
    if (accountName && nameless) {
      this.markRemoved(nameless);
      this.mergeIn({ ...nameless, accountName, isOnServer: false });
    }
    return accountName || (known.length === 1 ? known[0].accountName : "");
  },

  async recordSignIn({ site, accountName = "", method, provider = "" }) {
    await this.init();
    const now = Date.now();
    const name = this.nameFor(site, accountName);
    const incoming = {
      site,
      accountName: name,
      method,
      provider,
      firstSignIn: now,
      lastSignIn: now,
      lastVisit: now,
    };
    if (!isValidRecord(incoming)) {
      return;
    }
    this.mergeIn(incoming);
    await this.save();
  },

  async add(sites) {
    await this.init();
    const known = new Set(this.list().map(({ site }) => site));
    for (const { site, lastVisit } of sites) {
      if (!known.has(site)) {
        this.mergeIn({
          site,
          accountName: "",
          method: "unknown",
          provider: "",
          firstSignIn: 0,
          lastSignIn: 0,
          lastVisit,
          addedAt: Date.now(),
        });
      }
    }
    await this.save();
  },

  async remove(account) {
    await this.init();
    this.markRemoved(account);
    await this.save();
  },

  async removeSite(site) {
    await this.init();
    const removed = this.list().filter(account => account.site === site);
    if (removed.length) {
      removed.forEach(account => this.markRemoved(account));
      await this.save();
    }
  },

  async clearAll() {
    await this.init();
    this.list().forEach(account => this.markRemoved(account));
    await this.save();
  },

  async updateVisits(lastVisits) {
    await this.init();
    const changed = this.list().filter(
      ({ site, lastVisit }) => (lastVisits.get(site) ?? 0) > lastVisit
    );
    for (const account of changed) {
      this.put({ ...account, lastVisit: lastVisits.get(account.site) });
    }
    if (changed.length) {
      await this.save();
    }
  },

  async applyRemote(records) {
    await this.init();
    let hasChanges = false;
    for (const record of records.filter(isValidRecord)) {
      const incoming = withSettledTimes(record);
      const key = keyOf(incoming);
      const current = this.records.get(key);
      const result = current ? merged(current, incoming) : incoming;
      const isUnknownRemoval = !current && incoming.deletedAt;
      if (current) {
        current.isOnServer = true;
      }
      if (isUnknownRemoval || (current && isSameRecord(current, result))) {
        continue;
      }
      hasChanges = true;
      this.records.set(key, {
        ...result,
        isOnServer: true,
        unsynced: !isSameRecord(result, incoming),
      });
    }
    if (hasChanges) {
      await this.save();
    }
  },

  takeUnsynced() {
    const outgoing = [...this.records.values()].filter(
      ({ unsynced }) => unsynced
    );
    for (const record of outgoing) {
      record.isOnServer = true;
    }
    return outgoing;
  },

  markAllUnsynced() {
    for (const record of this.records.values()) {
      record.unsynced = true;
    }
  },

  markSynced(records) {
    for (const record of records) {
      const key = keyOf(record);
      if (this.records.get(key) !== record) {
        continue;
      }
      if (record.deletedAt) {
        this.records.delete(key);
      } else {
        record.unsynced = false;
      }
    }
    return this.save();
  },

  toSync: cleanRecord,
};
