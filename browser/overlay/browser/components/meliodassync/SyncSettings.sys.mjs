const PREF_ROOT = "meliodas.sync.";
const KEPT_ON_SIGN_OUT = ["serverURL", "issuerURL", "clientId", "deviceId"];
const KEPT_ON_STORE_CHANGE = [...KEPT_ON_SIGN_OUT, "deviceName"];

function stringPref(name, fallback = "") {
  return Services.prefs.getStringPref(PREF_ROOT + name, fallback);
}

function setStringPref(name, value) {
  Services.prefs.setStringPref(PREF_ROOT + name, value);
}

function clearAllExcept(keptSettings) {
  const kept = new Set(keptSettings.map(setting => PREF_ROOT + setting));
  for (const name of Services.prefs.getChildList(PREF_ROOT)) {
    if (!kept.has(name)) {
      Services.prefs.clearUserPref(name);
    }
  }
}

export const SyncSettings = {
  get serverUrl() {
    return stringPref("serverURL").replace(/\/+$/, "");
  },

  get issuerUrl() {
    return stringPref("issuerURL").replace(/\/+$/, "");
  },

  get clientId() {
    return stringPref("clientId");
  },

  get isConfigured() {
    return Boolean(this.serverUrl && this.issuerUrl && this.clientId);
  },

  get deviceId() {
    let deviceId = stringPref("deviceId");
    if (!deviceId) {
      deviceId = Services.uuid.generateUUID().toString().slice(1, -1);
      setStringPref("deviceId", deviceId);
    }
    return deviceId;
  },

  get deviceName() {
    return stringPref("deviceName", `Meliodas on ${Services.appinfo.OS}`);
  },

  set deviceName(name) {
    setStringPref("deviceName", name);
  },

  cursor(collection) {
    return Number(stringPref(`cursor.${collection}`, "0"));
  },

  setCursor(collection, cursor) {
    setStringPref(`cursor.${collection}`, String(cursor));
  },

  storedJson(name, fallback) {
    return JSON.parse(stringPref(name, JSON.stringify(fallback)));
  },

  storeJson(name, value) {
    setStringPref(name, JSON.stringify(value));
  },

  get storeId() {
    return stringPref("storeId");
  },

  set storeId(storeId) {
    setStringPref("storeId", storeId);
  },

  resetSyncState() {
    clearAllExcept(KEPT_ON_SIGN_OUT);
  },

  forgetServerState() {
    clearAllExcept(KEPT_ON_STORE_CHANGE);
  },
};
