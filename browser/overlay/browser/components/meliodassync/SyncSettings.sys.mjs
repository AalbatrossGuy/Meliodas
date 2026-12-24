const PREF_ROOT = "meliodas.sync.";
export const SYNC_CHOICES = `${PREF_ROOT}off.`;
const KEPT_ON_SIGN_OUT = [
  "serverURL",
  "issuerURL",
  "clientId",
  "deviceId",
  "connectionMinutes",
];
const KEPT_ON_STORE_CHANGE = [
  ...KEPT_ON_SIGN_OUT,
  "place",
  "placeStore",
  "deviceName",
  "versionsKept",
  "historyClearedAt",
  "historyClearRequestedAt",
];

function stringPref(name, fallback = "") {
  return Services.prefs.getStringPref(PREF_ROOT + name, fallback);
}

function setStringPref(name, value) {
  Services.prefs.setStringPref(PREF_ROOT + name, value);
}

function clearAllExcept(keptSettings) {
  const kept = new Set(keptSettings.map(setting => PREF_ROOT + setting));
  for (const name of Services.prefs.getChildList(PREF_ROOT)) {
    if (!kept.has(name) && !name.startsWith(SYNC_CHOICES)) {
      Services.prefs.clearUserPref(name);
    }
  }
}

const DEFAULT_CONNECTION_MINUTES = 30;
const SERVER_PLACE = { kind: "server" };
const PROVIDER_ADDRESSES = {
  github: ["https://api.github.com"],
  google: ["https://www.googleapis.com", "https://oauth2.googleapis.com"],
};

export const CONNECTION_MINUTES_PREF = `${PREF_ROOT}connectionMinutes`;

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

  get place() {
    return this.storedJson("place", SERVER_PLACE);
  },

  set place(place) {
    this.storeJson("place", place);
  },

  get isServerUsed() {
    return this.place.kind === SERVER_PLACE.kind;
  },

  get placeAddresses() {
    const { kind, address = "" } = this.place;
    return PROVIDER_ADDRESSES[kind] ?? [address];
  },

  get placeStoreId() {
    return stringPref("placeStore");
  },

  set placeStoreId(storeId) {
    setStringPref("placeStore", storeId);
  },

  get isConfigured() {
    return (
      !this.isServerUsed ||
      Boolean(this.serverUrl && this.issuerUrl && this.clientId)
    );
  },

  get deviceId() {
    let deviceId = stringPref("deviceId");
    if (!deviceId) {
      deviceId = Services.uuid.generateUUID().toString().slice(1, -1);
      setStringPref("deviceId", deviceId);
    }
    return deviceId;
  },

  renewDeviceId() {
    Services.prefs.clearUserPref(`${PREF_ROOT}deviceId`);
  },

  get deviceName() {
    return stringPref("deviceName") || `Meliodas on ${Services.appinfo.OS}`;
  },

  set deviceName(name) {
    setStringPref("deviceName", name);
  },

  get connectionMinutes() {
    return Services.prefs.getIntPref(
      CONNECTION_MINUTES_PREF,
      DEFAULT_CONNECTION_MINUTES
    );
  },

  cursor(collection) {
    return Number(stringPref(`cursor.${collection}`, "0"));
  },

  hasSynced(collection) {
    return Services.prefs.prefHasUserValue(`${PREF_ROOT}cursor.${collection}`);
  },

  forgetCursor(collection) {
    Services.prefs.clearUserPref(`${PREF_ROOT}cursor.${collection}`);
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
