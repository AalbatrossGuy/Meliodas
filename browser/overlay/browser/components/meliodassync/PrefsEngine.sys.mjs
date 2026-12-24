import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const COLLECTION = "prefs";
const RECORD_ID = "prefs";
const SNAPSHOT_SETTING = "prefsSnapshot";
const APPLIED_SETTING = "prefsAppliedCursor";
const KNOWN_ON_SERVER_SETTING = "prefsKnownOnServer";
const CURSOR_NAME = "prefsValues";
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
  "meliodas.colors.light",
  "meliodas.colors.dark",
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

function applyRemote(remote, local, snapshot) {
  const merged = mergedValues(local, remote.fields.values, snapshot);
  for (const name of SYNCED_PREFS) {
    if (merged[name] !== local[name]) {
      writePref(name, merged[name]);
    }
  }
  SyncSettings.storeJson(APPLIED_SETTING, remote.cursor);
  SyncSettings.storeJson(SNAPSHOT_SETTING, localValues());
  return !sameValues(merged, remote.fields.values);
}

export const PrefsEngine = {
  name: COLLECTION,
  collections: [COLLECTION],

  hasPending() {
    const snapshot = SyncSettings.storedJson(SNAPSHOT_SETTING, null);
    return !sameValues(localValues(), snapshot);
  },

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const { records } = await collection.pull(SyncSettings.cursor(CURSOR_NAME), {
      owns: id => id === RECORD_ID,
    });
    if (collection.isUnreadable(RECORD_ID)) {
      await collection.keepCursor(CURSOR_NAME);
      throw new Error("the settings on the server cannot be read with this key");
    }
    const [remote] = records;
    const local = localValues();
    const snapshot = SyncSettings.storedJson(SNAPSHOT_SETTING, null);
    const isRemoteNewer =
      remote && remote.cursor > SyncSettings.storedJson(APPLIED_SETTING, 0);
    const isKnownOnServer =
      Boolean(remote) || SyncSettings.storedJson(KNOWN_ON_SERVER_SETTING, false);
    const needsPublishing = isRemoteNewer
      ? applyRemote(remote, local, snapshot)
      : !isKnownOnServer || !sameValues(local, snapshot);
    if (needsPublishing) {
      await publish(collection, localValues());
    }
    SyncSettings.storeJson(KNOWN_ON_SERVER_SETTING, true);
    await collection.keepCursor(CURSOR_NAME);
  },
};
