import { AccountsEngine } from "moz-src:///browser/components/meliodassync/AccountsEngine.sys.mjs";
import { BookmarksEngine } from "moz-src:///browser/components/meliodassync/BookmarksEngine.sys.mjs";
import { EditorDraftsEngine } from "moz-src:///browser/components/meliodassync/EditorDraftsEngine.sys.mjs";
import { EditorLibraryEngine } from "moz-src:///browser/components/meliodassync/EditorLibraryEngine.sys.mjs";
import { HistoryClearQuestion } from "moz-src:///browser/components/meliodassync/HistoryClearQuestion.sys.mjs";
import { HistoryEngine } from "moz-src:///browser/components/meliodassync/HistoryEngine.sys.mjs";
import { PagesEngine } from "moz-src:///browser/components/meliodassync/PagesEngine.sys.mjs";
import { ParkingEngine } from "moz-src:///browser/components/meliodassync/ParkingEngine.sys.mjs";
import { PrefsEngine } from "moz-src:///browser/components/meliodassync/PrefsEngine.sys.mjs";
import { RecordVersions } from "moz-src:///browser/components/meliodassync/RecordVersions.sys.mjs";
import { SearchRulesEngine } from "moz-src:///browser/components/meliodassync/SearchRulesEngine.sys.mjs";
import { SiteFixesEngine } from "moz-src:///browser/components/meliodassync/SiteFixesEngine.sys.mjs";
import { SiteTrustEngine } from "moz-src:///browser/components/meliodassync/SiteTrustEngine.sys.mjs";
import { SyncActivity } from "moz-src:///browser/components/meliodassync/SyncActivity.sys.mjs";
import { StoreChanged } from "moz-src:///browser/components/meliodassync/StoreIdentity.sys.mjs";
import { ACCOUNT_CHANGED_TOPIC } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { createToolbarButton } from "moz-src:///browser/components/meliodassync/SyncButton.sys.mjs";
import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { SyncDevices } from "moz-src:///browser/components/meliodassync/SyncDevices.sys.mjs";
import { SyncKinds } from "moz-src:///browser/components/meliodassync/SyncKinds.sys.mjs";
import { SyncKeys } from "moz-src:///browser/components/meliodassync/SyncKeys.sys.mjs";
import { SyncPlace } from "moz-src:///browser/components/meliodassync/SyncPlace.sys.mjs";
import {
  CONNECTION_MINUTES_PREF,
  SyncSettings,
} from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { TabsEngine } from "moz-src:///browser/components/meliodassync/TabsEngine.sys.mjs";
import { UnreadableRecords } from "moz-src:///browser/components/meliodassync/UnreadableRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ENGINES = [
  BookmarksEngine,
  HistoryEngine,
  TabsEngine,
  PrefsEngine,
  SiteFixesEngine,
  AccountsEngine,
  SearchRulesEngine,
  SiteTrustEngine,
  PagesEngine,
  ParkingEngine,
  EditorDraftsEngine,
  EditorLibraryEngine,
];
const FULL_SYNC_INTERVAL_MS = 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const FIRST_SYNC_DELAY_MS = 15 * 1000;
const PUSH_SYNC_DELAY_MS = 2 * 1000;
const WAKE_SYNC_DELAY_MS = 10 * 1000;
const STORE_CHANGE_PAUSE_MS = 10 * 60 * 1000;
const DEVICE_REGISTRATION_MS = 24 * 60 * 60 * 1000;
const NOT_ALLOWED = 403;
const CHANGED_MEANWHILE = 409;
const SYNC_ATTEMPTS = 3;
const REGISTRATION_SETTING = "deviceRegistration";
const STATUS_TOPIC = "meliodas-sync:status";
const WAKE_TOPIC = "wake_notification";
const PREF_TOPIC = "nsPref:changed";
const EVERYTHING = { everything: true };
const NETWORK_PROBLEM = /NetworkError/i;
const FAILURES_UNTIL_GONE = 2;

function nothingWanted() {
  return {
    everything: false,
    localChanges: false,
    requested: false,
    collections: new Set(),
  };
}

function hasLocalChanges(engine, isRequested) {
  if (!engine.hasPending) {
    return isRequested;
  }
  return Promise.resolve()
    .then(() => engine.hasPending())
    .catch(() => true);
}

export const SyncScheduler = {
  status: { state: "idle", lastSyncAt: 0, errors: [], unreadable: 0 },
  engineErrors: new Map(),
  wanted: nothingWanted(),
  running: null,
  isStarted: false,
  signOuts: 0,
  lastFullSyncAt: 0,
  lastStoreChangeAt: 0,
  checkTimer: null,
  pendingTimer: null,
  pendingAt: 0,
  pushSocket: null,

  get isInUse() {
    return SyncSettings.storedJson(REGISTRATION_SETTING, null) !== null;
  },

  init() {
    if (!SyncSettings.isConfigured) {
      this.setStatus({ state: "off" });
      return;
    }
    createToolbarButton();
    Services.obs.addObserver(this, ACCOUNT_CHANGED_TOPIC);
    this.isStarted = true;
    if (this.isInUse) {
      this.wake();
    } else {
      this.setStatus({ state: "off" });
    }
    this.syncSoon(FIRST_SYNC_DELAY_MS, EVERYTHING);
  },

  wake() {
    if (this.pushSocket) {
      return;
    }
    HistoryEngine.startTracking();
    HistoryClearQuestion.start({
      isSyncing: async () =>
        SyncKinds.isOn("history") && (await this.readiness()) === "ready",
      onClearEverywhere: () => this.syncSoon(0, { collections: ["history"] }),
    });
    this.pushSocket = SyncPlace.createSignal({
      onChange: collection =>
        this.syncSoon(PUSH_SYNC_DELAY_MS, { collections: [collection] }),
      onReconnect: () => this.syncSoon(PUSH_SYNC_DELAY_MS, EVERYTHING),
    });
    this.checkTimer = lazy.setInterval(() => this.check(), CHECK_INTERVAL_MS);
    Services.obs.addObserver(this, WAKE_TOPIC);
    Services.prefs.addObserver(CONNECTION_MINUTES_PREF, this);
  },

  uninit() {
    if (!this.isStarted) {
      return;
    }
    lazy.clearTimeout(this.pendingTimer);
    Services.obs.removeObserver(this, ACCOUNT_CHANGED_TOPIC);
    this.sleep();
  },

  sleep() {
    if (!this.pushSocket) {
      return;
    }
    lazy.clearInterval(this.checkTimer);
    Services.obs.removeObserver(this, WAKE_TOPIC);
    Services.prefs.removeObserver(CONNECTION_MINUTES_PREF, this);
    this.pushSocket.stop();
    this.pushSocket = null;
    HistoryEngine.stopTracking();
    HistoryClearQuestion.stop();
  },

  observe(subject, topic) {
    if (topic === WAKE_TOPIC) {
      this.syncSoon(WAKE_SYNC_DELAY_MS, EVERYTHING);
      return;
    }
    if (topic === PREF_TOPIC) {
      this.pushSocket.renew();
      return;
    }
    this.forgetAccount().catch(console.error);
  },

  want({ everything, localChanges, requested, collections = [] }) {
    this.wanted.everything ||= Boolean(everything);
    this.wanted.requested ||= Boolean(requested);
    this.wanted.localChanges ||= Boolean(localChanges || requested);
    collections.forEach(collection => this.wanted.collections.add(collection));
  },

  hasWanted() {
    const { everything, localChanges, collections } = this.wanted;
    return everything || localChanges || collections.size > 0;
  },

  syncSoon(delayMs, scope = { requested: true }) {
    this.want(scope);
    const dueAt = Date.now() + delayMs;
    if (this.pendingAt > Date.now() && this.pendingAt <= dueAt) {
      return;
    }
    lazy.clearTimeout(this.pendingTimer);
    this.pendingAt = dueAt;
    this.pendingTimer = lazy.setTimeout(() => this.start(), delayMs);
  },

  syncNow() {
    this.want(EVERYTHING);
    return this.start();
  },

  check() {
    const fullSyncInterval = this.pushSocket?.isHealthy
      ? FULL_SYNC_INTERVAL_MS
      : CHECK_INTERVAL_MS;
    const isFullSyncDue = Date.now() - this.lastFullSyncAt >= fullSyncInterval;
    this.want(isFullSyncDue ? EVERYTHING : { localChanges: true });
    return this.start();
  },

  start() {
    this.running ??= this.runWanted().finally(() => {
      this.running = null;
      if (this.hasWanted()) {
        this.start();
      }
    });
    return this.running;
  },

  async runWanted() {
    while (this.hasWanted()) {
      const scope = this.wanted;
      this.wanted = nothingWanted();
      await this.syncOnce(scope);
    }
  },

  setStatus(changes) {
    this.status = { ...this.status, ...changes };
    Services.obs.notifyObservers(null, STATUS_TOPIC);
  },

  problems() {
    const unreadable = UnreadableRecords.count();
    const outdated = RecordVersions.outdatedCount();
    const errors = [...this.engineErrors].map(
      ([name, message]) => `${name}: ${message}`
    );
    if (unreadable) {
      errors.push(`${unreadable} synced items cannot be read with this key`);
    }
    if (outdated) {
      errors.push(
        `${outdated} older copies were offered; the newer ones were kept`
      );
    }
    const notices = SyncPlace.notices();
    return {
      errors: [...errors, ...notices],
      unreadable: unreadable + outdated,
      isRefused: false,
    };
  },

  async readiness() {
    if (!(await SyncPlace.isConnected())) {
      return "signed-out";
    }
    if (!(await SyncKeys.hasLocalRootKey())) {
      return "needs-key";
    }
    return "ready";
  },

  async enginesFor({ everything, localChanges, requested, collections }) {
    const engines = ENGINES.filter(engine => SyncKinds.isEngineOn(engine));
    if (everything) {
      return engines;
    }
    const chosen = [];
    for (const engine of engines) {
      const isNamed = engine.collections.some(name => collections.has(name));
      const isChosen =
        isNamed || (localChanges && (await hasLocalChanges(engine, requested)));
      if (isChosen) {
        chosen.push(engine);
      }
    }
    return chosen;
  },

  async chooseKind(kind, isOn) {
    SyncKinds.set(kind, isOn);
    if (isOn) {
      this.syncSoon(0, EVERYTHING);
      return;
    }
    for (const { name } of ENGINES) {
      if (SyncKinds.kindOf(name) === kind) {
        this.engineErrors.delete(name);
      }
    }
    this.setStatus(this.problems());
    if (kind === "tabs" && (await this.readiness()) === "ready") {
      await this.running;
      await TabsEngine.retract(await SyncKeys.rootKey());
      this.setStatus({});
    }
  },

  async registerDeviceWhenDue(rootKey) {
    const name = SyncSettings.deviceName;
    const known = SyncSettings.storedJson(REGISTRATION_SETTING, null);
    const isCurrent =
      known?.name === name && Date.now() - known.at < DEVICE_REGISTRATION_MS;
    if (isCurrent) {
      return;
    }
    await SyncDevices.register(rootKey);
    SyncSettings.storeJson(REGISTRATION_SETTING, { name, at: Date.now() });
  },

  async syncEngine(engine, rootKey) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await engine.sync(rootKey);
        return;
      } catch (error) {
        const canRetry =
          error.status === CHANGED_MEANWHILE && attempt < SYNC_ATTEMPTS;
        if (!canRetry) {
          throw error;
        }
      }
    }
  },

  async runEngines(engines, rootKey, signOuts) {
    let networkFailures = 0;
    for (const engine of engines) {
      if (signOuts !== this.signOuts) {
        return;
      }
      try {
        SyncActivity.begin(SyncKinds.kindOf(engine.name));
        await this.syncEngine(engine, rootKey);
        this.engineErrors.delete(engine.name);
        networkFailures = 0;
      } catch (error) {
        networkFailures += NETWORK_PROBLEM.test(error.message) ? 1 : 0;
        const isServerGone = networkFailures === FAILURES_UNTIL_GONE;
        if (error.status === NOT_ALLOWED || isServerGone) {
          throw error;
        }
        if (await this.followStoreChange(error)) {
          return;
        }
        console.error(`Meliodas sync: ${engine.name} failed`, error);
        this.engineErrors.set(engine.name, error.message);
      } finally {
        SyncActivity.finish();
      }
    }
  },

  async followStoreChange(error) {
    const isRepeated =
      Date.now() - this.lastStoreChangeAt < STORE_CHANGE_PAUSE_MS;
    if (!(error instanceof StoreChanged) || isRepeated) {
      return false;
    }
    this.lastStoreChangeAt = Date.now();
    await this.forgetServerRecords(() => SyncSettings.forgetServerState());
    if (error.storeId) {
      SyncSettings.storeId = error.storeId;
    }
    this.want(EVERYTHING);
    return true;
  },

  async forgetServerRecords(clearSettings = () => {}) {
    clearSettings();
    this.engineErrors.clear();
    this.lastFullSyncAt = 0;
    await UnreadableRecords.clear();
    for (const engine of ENGINES) {
      await engine.forget?.();
    }
  },

  async forgetAccount(clearSettings) {
    await this.forgetServerRecords(clearSettings);
    await RecordVersions.clear();
  },

  async startOverWithoutVersions() {
    if (await RecordVersions.areKept()) {
      return false;
    }
    await this.forgetServerRecords(() => SyncSettings.forgetServerState());
    await RecordVersions.startOver();
    return true;
  },

  async syncOnce(scope) {
    const signOuts = this.signOuts;
    try {
      await this.syncScope(scope, signOuts);
    } catch (error) {
      if (signOuts === this.signOuts) {
        this.setStatus({
          state: "error",
          errors: [error.message],
          isRefused: error.status === NOT_ALLOWED,
        });
      }
    }
    if (signOuts !== this.signOuts) {
      await this.forgetAccount(() => SyncSettings.resetSyncState());
    }
  },

  async syncScope(wantedScope, signOuts) {
    const readiness = await this.readiness();
    if (readiness === "signed-out" && !this.isInUse) {
      this.sleep();
      this.setStatus({ state: "off", errors: [], unreadable: 0 });
      return;
    }
    this.wake();
    if (readiness !== "ready") {
      this.setStatus({ state: readiness, errors: [], unreadable: 0 });
      return;
    }
    const scope = (await this.startOverWithoutVersions())
      ? EVERYTHING
      : wantedScope;
    const engines = await this.enginesFor(scope);
    if (!engines.length) {
      return;
    }
    this.setStatus({ state: "syncing" });
    const rootKey = await SyncKeys.rootKey();
    await SyncPlace.beginRound();
    try {
      await this.registerDeviceWhenDue(rootKey);
      await this.runEngines(engines, rootKey, signOuts);
    } finally {
      await SyncPlace.finishRound();
    }
    if (signOuts !== this.signOuts) {
      return;
    }
    if (engines.every(engine => this.engineErrors.has(engine.name))) {
      this.setStatus({ state: "error", ...this.problems() });
      return;
    }
    if (scope.everything) {
      this.lastFullSyncAt = Date.now();
    }
    this.setStatus({ state: "idle", lastSyncAt: Date.now(), ...this.problems() });
    if (this.pushSocket?.stopped) {
      this.pushSocket.start();
    }
  },

  async retractDevice() {
    await TabsEngine.retract(await SyncKeys.rootKey());
    await SyncClient.removeDevice(SyncSettings.deviceId);
    await SyncPlace.finishRound();
  },

  async signOut() {
    this.signOuts += 1;
    this.pushSocket?.stop();
    const isReady = await this.readiness().then(
      readiness => readiness === "ready",
      () => false
    );
    if (isReady) {
      await this.retractDevice().catch(error =>
        console.warn("Meliodas sync: could not retract this device", error)
      );
    }
    await SyncPlace.leave();
    await this.forgetAccount(() => SyncSettings.resetSyncState());
    this.sleep();
    this.setStatus({
      state: "off",
      lastSyncAt: 0,
      errors: [],
      unreadable: 0,
    });
  },
};
