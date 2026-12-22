import { FirefoxProtections } from "moz-src:///browser/components/meliodasfixer/FirefoxProtections.sys.mjs";
import { HawkControl } from "moz-src:///browser/components/meliodasfixer/HawkControl.sys.mjs";
import {
  EVERYTHING,
  fixKey,
  hawkChanges,
  isValidFix,
  siteOf,
} from "moz-src:///browser/components/meliodasfixer/SiteFix.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});

const FILE_NAME = "meliodas-site-fixes.json";
const PRIVATE_BROWSING_ENDED = "last-pb-context-exited";

export const SITE_FIXES_CHANGED = "meliodas-site-fixes:changed";

function withoutDuplicates(fixes, excluded) {
  const seen = new Set(excluded.map(fixKey));
  return fixes.filter(fix => {
    const key = fixKey(fix);
    const isNew = !seen.has(key);
    seen.add(key);
    return isNew;
  });
}

export const SiteExceptions = {
  file: null,
  loading: null,
  privateFixes: [],
  testFixes: [],
  hawkInUse: false,

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
      dataPostProcessor: ({ fixes = [] }) => ({
        fixes: fixes.filter(fix => fix.deleted || isValidFix(fix)),
      }),
    });
    await this.file.load();
    Services.obs.addObserver(this, PRIVATE_BROWSING_ENDED);
    this.applyFirefox();
    const saved = this.list();
    if (saved.length) {
      this.restoreHawk(saved);
    }
  },

  async restoreHawk(saved) {
    const { supported } = await HawkControl.statusWhenReady();
    if (supported) {
      await HawkControl.persist(hawkChanges(saved));
      await this.applyHawk();
    }
  },

  observe() {
    if (this.privateFixes.length) {
      this.privateFixes = [];
      this.apply();
    }
  },

  list() {
    return this.file.data.fixes.filter(fix => !fix.deleted);
  },

  unsynced() {
    return this.file.data.fixes.filter(fix => fix.unsynced);
  },

  markAllUnsynced() {
    for (const fix of this.file.data.fixes) {
      fix.unsynced = true;
    }
  },

  store(fixes) {
    this.file.data.fixes = fixes;
    this.file.saveSoon();
    Services.obs.notifyObservers(null, SITE_FIXES_CHANGED);
  },

  allowsLeak(site, company, isPrivate) {
    if (!this.file?.dataReady) {
      return false;
    }
    const active = [
      ...this.list(),
      ...this.testFixes,
      ...(isPrivate ? this.privateFixes : []),
    ];
    return active.some(
      fix =>
        fix.kind === "leak" &&
        siteOf(fix) === site &&
        [EVERYTHING, company].includes(fix.value)
    );
  },

  applyFirefox() {
    FirefoxProtections.apply([
      ...this.list(),
      ...this.privateFixes,
      ...this.testFixes,
    ]);
  },

  async applyHawk() {
    const saved = this.list();
    const temporary = hawkChanges(
      withoutDuplicates([...this.privateFixes, ...this.testFixes], saved)
    );
    const { supported, userFiltersEnabled } = await HawkControl.status();
    if (!supported) {
      return false;
    }
    if (!userFiltersEnabled) {
      temporary.filters.push(...hawkChanges(saved).filters);
    }
    const inUse = Object.values(temporary).some(changes => changes.length);
    if (!inUse && !this.hawkInUse) {
      return false;
    }
    this.hawkInUse = inUse;
    const { pageScriptsReset } = await HawkControl.apply(temporary);
    return pageScriptsReset;
  },

  apply() {
    this.applyFirefox();
    return this.applyHawk();
  },

  async setTest(fixes) {
    await this.init();
    this.testFixes = fixes;
    return this.apply();
  },

  async addForSession(fixes) {
    await this.init();
    this.privateFixes = [
      ...this.privateFixes,
      ...withoutDuplicates(fixes, this.privateFixes),
    ];
    await this.apply();
  },

  async keepForSession(fixes) {
    this.testFixes = [];
    await this.addForSession(fixes);
  },

  async add(fixes) {
    await this.init();
    const added = withoutDuplicates(fixes, this.list()).map(fix => ({
      ...fix,
      id: Services.uuid.generateUUID().toString().slice(1, -1),
      createdAt: Date.now(),
      unsynced: true,
    }));
    await this.addSaved(added);
  },

  async save(fixes) {
    await this.setTest([]);
    await this.add(fixes);
  },

  async addSaved(fixes) {
    this.store([...this.file.data.fixes, ...fixes]);
    await this.apply();
    await this.changeHawkStorage("persist", fixes);
  },

  async remove(id) {
    const fix = this.list().find(saved => saved.id === id);
    if (fix) {
      await this.removeSaved([fix], { id, deleted: true, unsynced: true });
    }
  },

  async removeSaved(removed, tombstone) {
    const ids = new Set(removed.map(({ id }) => id));
    const kept = this.file.data.fixes.filter(({ id }) => !ids.has(id));
    this.store(tombstone ? [...kept, tombstone] : kept);
    await this.apply();
    await this.changeHawkStorage(
      "forget",
      withoutDuplicates(removed, this.list())
    );
  },

  async changeHawkStorage(action, fixes) {
    const changes = hawkChanges(fixes);
    if (!Object.values(changes).some(values => values.length)) {
      return;
    }
    const { supported, canTrust } = await HawkControl.status();
    const onlyTrust = !changes.rules.length && !changes.filters.length;
    if (supported || (canTrust && onlyTrust)) {
      await HawkControl[action](changes);
    }
  },

  async applyRemote(records) {
    const local = new Map(this.list().map(fix => [fix.id, fix]));
    const everSeen = new Set(this.file.data.fixes.map(({ id }) => id));
    const removed = records.filter(({ deleted }) => deleted);
    const added = records
      .filter(fix => !fix.deleted && !everSeen.has(fix.id) && isValidFix(fix))
      .map(({ id, origin, kind, value, listName, createdAt }) => ({
        id,
        origin,
        kind,
        value,
        listName: typeof listName === "string" ? listName : "",
        createdAt,
      }));
    const known = removed.map(({ id }) => local.get(id)).filter(Boolean);
    if (known.length) {
      await this.removeSaved(known);
    }
    if (added.length) {
      await this.addSaved(added);
    }
  },

  markSynced(records) {
    const sent = new Set(records);
    const remaining = this.file.data.fixes.filter(
      fix => !(fix.deleted && sent.has(fix))
    );
    for (const fix of remaining.filter(kept => sent.has(kept))) {
      delete fix.unsynced;
    }
    this.store(remaining);
  },
};
