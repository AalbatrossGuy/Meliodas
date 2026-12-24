import {
  isRemoteChosen,
  settledTime,
} from "moz-src:///browser/components/meliodassync/RecordOrder.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});

const FILE_NAME = "meliodas-search-rules.json";
const LEVELS = ["raised", "normal", "lowered", "hidden"];
const SITE = /^[a-z0-9._-]{1,253}$/;

export const SEARCH_RULES_CHANGED = "meliodas-search-rules:changed";

function isValidRule(rule) {
  return (
    rule !== null &&
    typeof rule === "object" &&
    SITE.test(rule.site) &&
    LEVELS.includes(rule.level) &&
    Number.isSafeInteger(rule.decidedAt)
  );
}

function cleanRule({ site, level, decidedAt }) {
  return { site, level, decidedAt };
}

export const SiteRules = {
  file: null,
  loading: null,

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
      dataPostProcessor: ({ rules }) => ({
        rules: Array.isArray(rules) ? rules.filter(isValidRule) : [],
      }),
    });
    await this.file.load();
  },

  get rules() {
    return this.file.data.rules;
  },

  save(rules) {
    this.file.data.rules = rules;
    this.file.saveSoon();
    Services.obs.notifyObservers(null, SEARCH_RULES_CHANGED);
  },

  list() {
    return this.rules.filter(({ level }) => level !== "normal");
  },

  levels() {
    return Object.fromEntries(
      this.list().map(({ site, level }) => [site, level])
    );
  },

  levelOf(site) {
    return this.levels()[site] ?? "normal";
  },

  set(site, level) {
    const current = this.rules.find(rule => rule.site === site);
    const others = this.rules.filter(rule => rule !== current);
    const isOnServer = Boolean(current?.isOnServer);
    if (level === "normal" && !isOnServer) {
      this.save(others);
      return;
    }
    const decidedAt = Date.now();
    this.save([
      ...others,
      { site, level, decidedAt, isOnServer, unsynced: true },
    ]);
  },

  applyRemote(records) {
    const bySite = new Map(this.rules.map(rule => [rule.site, rule]));
    let hasChanges = false;
    for (const record of records.filter(({ fields }) => isValidRule(fields))) {
      const incoming = cleanRule(record.fields);
      incoming.decidedAt = settledTime(incoming.decidedAt);
      const current = bySite.get(incoming.site);
      if (current) {
        current.isOnServer = true;
      }
      const isUnknownReset = !current && incoming.level === "normal";
      const isKept =
        current &&
        !isRemoteChosen(record, {
          isEdited: current.unsynced,
          localTime: current.decidedAt,
          remoteTime: incoming.decidedAt,
        });
      if (isUnknownReset || isKept) {
        continue;
      }
      hasChanges = true;
      bySite.set(incoming.site, { ...incoming, isOnServer: true });
    }
    if (hasChanges) {
      this.save([...bySite.values()]);
    }
  },

  markAllUnsynced() {
    for (const rule of this.rules) {
      rule.unsynced = true;
    }
  },

  takeUnsynced() {
    const outgoing = this.rules.filter(({ unsynced }) => unsynced);
    for (const rule of outgoing) {
      rule.isOnServer = true;
    }
    return outgoing;
  },

  markSynced(sent) {
    for (const rule of sent) {
      rule.unsynced = false;
    }
    this.file.data.rules = this.rules.filter(
      rule => rule.level !== "normal" || !sent.includes(rule)
    );
    this.file.saveSoon();
  },

  toSync: cleanRule,
};
