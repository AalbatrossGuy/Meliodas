import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const RECORD_ID = "prefs";
const SNAPSHOT_SETTING = "prefsSnapshot";
const APPLIED_SETTING = "prefsAppliedCursor";
const UNSAFE_VALUE = /^(moz-extension|blob|data|file):/i;
const SYNCED_PREFS = [
  "browser.uidensity",
  "browser.toolbars.bookmarks.visibility",
  "browser.startup.page",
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

function mergedValues(local, remote, snapshot) {
  return Object.fromEntries(
    SYNCED_PREFS.map(name => {
      const localUnchanged = !snapshot || local[name] === snapshot[name];
      return [name, localUnchanged ? (remote[name] ?? null) : local[name]];
    })
  );
}

function sameValues(first, second) {
  return JSON.stringify(first) === JSON.stringify(second);
}

async function publish(collection, values) {
  await collection.push([{ id: RECORD_ID, fields: { values } }]);
  SyncSettings.storeJson(SNAPSHOT_SETTING, values);
}

export const PrefsEngine = {
  name: COLLECTION,

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const { records } = await collection.pull(0);
    const remote = records.find(({ id }) => id === RECORD_ID);
    const local = localValues();
    const snapshot = SyncSettings.storedJson(SNAPSHOT_SETTING, null);
    const appliedCursor = SyncSettings.storedJson(APPLIED_SETTING, 0);
    if (!remote) {
      await publish(collection, local);
      return;
    }
    if (remote.cursor <= appliedCursor) {
      if (!sameValues(local, snapshot)) {
        await publish(collection, local);
      }
      return;
    }
    const merged = mergedValues(local, remote.fields.values, snapshot);
    for (const name of SYNCED_PREFS) {
      if (merged[name] !== local[name]) {
        writePref(name, merged[name]);
      }
    }
    SyncSettings.storeJson(APPLIED_SETTING, remote.cursor);
    SyncSettings.storeJson(SNAPSHOT_SETTING, localValues());
    if (!sameValues(merged, remote.fields.values)) {
      await publish(collection, localValues());
    }
  },
};
