import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const RECORD_ID = "prefs";
const SNAPSHOT_SETTING = "prefsSnapshot";
const APPLIED_SETTING = "prefsAppliedAt";
const UNSAFE_VALUE = /^(moz-extension|blob|data|file):/i;
const SYNCED_PREFS = [
  "browser.uidensity",
  "browser.toolbars.bookmarks.visibility",
  "browser.startup.page",
  "browser.tabs.closeWindowWithLastTab",
  "browser.urlbar.suggest.history",
  "browser.urlbar.suggest.bookmark",
  "browser.urlbar.suggest.openpage",
  "privacy.globalprivacycontrol.enabled",
  "privacy.donottrackheader.enabled",
  "layout.spellcheckDefault",
  "general.smoothScroll",
  "media.autoplay.default",
];

function readPref(name) {
  if (!Services.prefs.prefHasUserValue(name)) {
    return null;
  }
  switch (Services.prefs.getPrefType(name)) {
    case Services.prefs.PREF_STRING:
      return Services.prefs.getStringPref(name);
    case Services.prefs.PREF_INT:
      return Services.prefs.getIntPref(name);
    case Services.prefs.PREF_BOOL:
      return Services.prefs.getBoolPref(name);
    default:
      return null;
  }
}

function writePref(name, value) {
  if (Services.prefs.prefIsLocked(name)) {
    return;
  }
  if (value === null) {
    Services.prefs.clearUserPref(name);
    return;
  }
  if (typeof value === "boolean") {
    Services.prefs.setBoolPref(name, value);
  } else if (Number.isInteger(value)) {
    Services.prefs.setIntPref(name, value);
  } else if (typeof value === "string" && !UNSAFE_VALUE.test(value)) {
    Services.prefs.setStringPref(name, value);
  }
}

function localValues() {
  return Object.fromEntries(SYNCED_PREFS.map(name => [name, readPref(name)]));
}

export const PrefsEngine = {
  name: COLLECTION,

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const { records } = await collection.pull(0);
    const remote = records.find(({ id }) => id === RECORD_ID)?.data;
    const local = localValues();
    const snapshot = SyncSettings.storedJson(SNAPSHOT_SETTING, null);
    const localChanged = JSON.stringify(local) !== JSON.stringify(snapshot);
    const appliedAt = SyncSettings.storedJson(APPLIED_SETTING, 0);
    const firstSync = snapshot === null;
    const remoteNewer = remote && remote.uploadedAt > appliedAt;
    if (remoteNewer && (firstSync || !localChanged)) {
      for (const name of SYNCED_PREFS) {
        writePref(name, remote.values[name] ?? null);
      }
      SyncSettings.storeJson(APPLIED_SETTING, remote.uploadedAt);
      SyncSettings.storeJson(SNAPSHOT_SETTING, localValues());
      return;
    }
    if (!localChanged && remote) {
      return;
    }
    const uploadedAt = Date.now();
    await collection.push([
      { id: RECORD_ID, data: { values: local, uploadedAt } },
    ]);
    SyncSettings.storeJson(APPLIED_SETTING, uploadedAt);
    SyncSettings.storeJson(SNAPSHOT_SETTING, local);
  },
};
