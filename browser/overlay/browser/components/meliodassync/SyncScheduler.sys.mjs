import { AccountsEngine } from "moz-src:///browser/components/meliodassync/AccountsEngine.sys.mjs";
import { BookmarksEngine } from "moz-src:///browser/components/meliodassync/BookmarksEngine.sys.mjs";
import { EditorDraftsEngine } from "moz-src:///browser/components/meliodassync/EditorDraftsEngine.sys.mjs";
import { EditorLibraryEngine } from "moz-src:///browser/components/meliodassync/EditorLibraryEngine.sys.mjs";
import { HistoryEngine } from "moz-src:///browser/components/meliodassync/HistoryEngine.sys.mjs";
import { PagesEngine } from "moz-src:///browser/components/meliodassync/PagesEngine.sys.mjs";
import { ParkingEngine } from "moz-src:///browser/components/meliodassync/ParkingEngine.sys.mjs";
import { PrefsEngine } from "moz-src:///browser/components/meliodassync/PrefsEngine.sys.mjs";
import { PushSocket } from "moz-src:///browser/components/meliodassync/PushSocket.sys.mjs";
import { SearchRulesEngine } from "moz-src:///browser/components/meliodassync/SearchRulesEngine.sys.mjs";
import { SiteFixesEngine } from "moz-src:///browser/components/meliodassync/SiteFixesEngine.sys.mjs";
import { SiteTrustEngine } from "moz-src:///browser/components/meliodassync/SiteTrustEngine.sys.mjs";
import {
  ACCOUNT_CHANGED_TOPIC,
  SyncAuth,
} from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import {
  StoreChanged,
  SyncClient,
} from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { SyncKeys } from "moz-src:///browser/components/meliodassync/SyncKeys.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { TabsEngine } from "moz-src:///browser/components/meliodassync/TabsEngine.sys.mjs";
import { UnreadableRecords } from "moz-src:///browser/components/meliodassync/UnreadableRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  CustomizableUI:
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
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
const REGISTRATION_SETTING = "deviceRegistration";
const STATUS_TOPIC = "meliodas-sync:status";
const WAKE_TOPIC = "wake_notification";
const SYNC_PAGE = "about:meliodas-sync";
const WIDGET_ID = "meliodas-sync-button";
const EVERYTHING = { everything: true };

function createToolbarButton() {
  const existing = lazy.CustomizableUI.getWidget(WIDGET_ID);
  if (existing?.provider === lazy.CustomizableUI.PROVIDER_API) {
    return;
  }
  lazy.CustomizableUI.createWidget({
    id: WIDGET_ID,
    type: "button",
    label: "Sync",
    tooltiptext: "Meliodas Sync",
    defaultArea: lazy.CustomizableUI.AREA_NAVBAR,
    onCommand: event =>
      event.target.documentGlobal.openTrustedLinkIn(SYNC_PAGE, "tab"),
  });
}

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
  signOuts: 0,
  lastFullSyncAt: 0,
  lastStoreChangeAt: 0,
  checkTimer: null,
  pendingTimer: null,
  pendingAt: 0,
  pushSocket: null,

  init() {
    if (!SyncSettings.isConfigured) {
      return;
    }
    createToolbarButton();
    HistoryEngine.startTracking();
    this.pushSocket = new PushSocket({
      onChange: collection =>
        this.syncSoon(PUSH_SYNC_DELAY_MS, { collections: [collection] }),
      onReconnect: () => this.syncSoon(PUSH_SYNC_DELAY_MS, EVERYTHING),
    });
    this.checkTimer = lazy.setInterval(() => this.check(), CHECK_INTERVAL_MS);
    Services.obs.addObserver(this, WAKE_TOPIC);
    Services.obs.addObserver(this, ACCOUNT_CHANGED_TOPIC);
    this.syncSoon(FIRST_SYNC_DELAY_MS, EVERYTHING);
  },

  uninit() {
    if (!this.pushSocket) {
      return;
    }
    lazy.clearInterval(this.checkTimer);
    lazy.clearTimeout(this.pendingTimer);
    Services.obs.removeObserver(this, WAKE_TOPIC);
    Services.obs.removeObserver(this, ACCOUNT_CHANGED_TOPIC);
    this.pushSocket.stop();
    HistoryEngine.stopTracking();
  },

  observe(subject, topic) {
    if (topic === WAKE_TOPIC) {
      this.syncSoon(WAKE_SYNC_DELAY_MS, EVERYTHING);
      return;
    }
    this.forgetServerRecords().catch(console.error);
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
    const errors = [...this.engineErrors].map(
      ([name, message]) => `${name}: ${message}`
    );
    if (unreadable) {
      errors.push(`${unreadable} synced items cannot be read with this key`);
    }
    return { errors, unreadable };
  },

  async readiness() {
    if (!(await SyncAuth.isSignedIn())) {
      return "signed-out";
    }
    if (!(await SyncKeys.hasLocalRootKey())) {
      return "needs-key";
    }
    return "ready";
  },

  async enginesFor({ everything, localChanges, requested, collections }) {
    if (everything) {
      return ENGINES;
    }
    const chosen = [];
    for (const engine of ENGINES) {
      const isNamed = engine.collections.some(name => collections.has(name));
      const isChosen =
        isNamed || (localChanges && (await hasLocalChanges(engine, requested)));
      if (isChosen) {
        chosen.push(engine);
      }
    }
    return chosen;
  },

  async registerDeviceWhenDue() {
    const name = SyncSettings.deviceName;
    const known = SyncSettings.storedJson(REGISTRATION_SETTING, null);
    const isCurrent =
      known?.name === name && Date.now() - known.at < DEVICE_REGISTRATION_MS;
    if (isCurrent) {
      return;
    }
    await SyncClient.registerDevice();
    SyncSettings.storeJson(REGISTRATION_SETTING, { name, at: Date.now() });
  },

  async runEngines(engines, rootKey, signOuts) {
    for (const engine of engines) {
      if (signOuts !== this.signOuts) {
        return;
      }
      try {
        await engine.sync(rootKey);
        this.engineErrors.delete(engine.name);
      } catch (error) {
        if (await this.followStoreChange(error)) {
          return;
        }
        console.error(`Meliodas sync: ${engine.name} failed`, error);
        this.engineErrors.set(engine.name, error.message);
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

  async syncOnce(scope) {
    const signOuts = this.signOuts;
    try {
      await this.syncScope(scope, signOuts);
    } catch (error) {
      if (signOuts === this.signOuts) {
        this.setStatus({ state: "error", errors: [error.message] });
      }
    }
    if (signOuts !== this.signOuts) {
      await this.forgetServerRecords(() => SyncSettings.resetSyncState());
    }
  },

  async syncScope(scope, signOuts) {
    const readiness = await this.readiness();
    if (readiness !== "ready") {
      this.setStatus({ state: readiness });
      return;
    }
    const engines = await this.enginesFor(scope);
    if (!engines.length) {
      return;
    }
    this.setStatus({ state: "syncing" });
    await this.registerDeviceWhenDue();
    await this.runEngines(engines, await SyncKeys.rootKey(), signOuts);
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
    await SyncAuth.signOut();
    await this.forgetServerRecords(() => SyncSettings.resetSyncState());
    this.setStatus({
      state: "signed-out",
      lastSyncAt: 0,
      errors: [],
      unreadable: 0,
    });
  },
};
