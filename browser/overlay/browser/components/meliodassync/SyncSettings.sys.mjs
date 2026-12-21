const PREF_ROOT = "meliodas.sync.";

function stringPref(name, fallback = "") {
  return Services.prefs.getStringPref(PREF_ROOT + name, fallback);
}

function setStringPref(name, value) {
  Services.prefs.setStringPref(PREF_ROOT + name, value);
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

  resetSyncState() {
    for (const name of Services.prefs.getChildList(PREF_ROOT)) {
      const keep = ["serverURL", "issuerURL", "clientId", "deviceId"].some(
        setting => name === PREF_ROOT + setting
      );
      if (!keep) {
        Services.prefs.clearUserPref(name);
      }
    }
  },
};
