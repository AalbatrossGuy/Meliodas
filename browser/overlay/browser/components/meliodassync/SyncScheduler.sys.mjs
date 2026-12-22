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
import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncClient } from "moz-src:///browser/components/meliodassync/SyncClient.sys.mjs";
import { SyncKeys } from "moz-src:///browser/components/meliodassync/SyncKeys.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { TabsEngine } from "moz-src:///browser/components/meliodassync/TabsEngine.sys.mjs";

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
const SYNC_INTERVAL_MS = 5 * 60 * 1000;
const FIRST_SYNC_DELAY_MS = 15 * 1000;
const PUSH_SYNC_DELAY_MS = 2 * 1000;
const STATUS_TOPIC = "meliodas-sync:status";
const SYNC_PAGE = "about:meliodas-sync";
const WIDGET_ID = "meliodas-sync-button";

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

export const SyncScheduler = {
  status: { state: "idle", lastSyncAt: 0, errors: [] },
  running: false,
  rerunRequested: false,
  intervalTimer: null,
  pendingTimer: null,
  pendingAt: 0,
  pushSocket: null,

  init() {
    if (!SyncSettings.isConfigured) {
      return;
    }
    createToolbarButton();
    HistoryEngine.startTracking();
    this.pushSocket = new PushSocket(() => this.syncSoon(PUSH_SYNC_DELAY_MS));
    this.intervalTimer = lazy.setInterval(
      () => this.syncNow(),
      SYNC_INTERVAL_MS
    );
    this.syncSoon(FIRST_SYNC_DELAY_MS);
  },

  uninit() {
    lazy.clearInterval(this.intervalTimer);
    lazy.clearTimeout(this.pendingTimer);
    this.pushSocket?.stop();
    HistoryEngine.stopTracking();
  },

  syncSoon(delayMs) {
    const dueAt = Date.now() + delayMs;
    if (this.pendingAt > Date.now() && this.pendingAt <= dueAt) {
      return;
    }
    lazy.clearTimeout(this.pendingTimer);
    this.pendingAt = dueAt;
    this.pendingTimer = lazy.setTimeout(() => this.syncNow(), delayMs);
  },

  setStatus(changes) {
    this.status = { ...this.status, ...changes };
    Services.obs.notifyObservers(null, STATUS_TOPIC);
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

  async runEngines(rootKey) {
    const errors = [];
    for (const engine of ENGINES) {
      try {
        await engine.sync(rootKey);
      } catch (error) {
        console.error(`Meliodas sync: ${engine.name} failed`, error);
        errors.push(`${engine.name}: ${error.message}`);
      }
    }
    return errors;
  },

  async syncNow() {
    if (this.running) {
      this.rerunRequested = true;
      return;
    }
    this.running = true;
    try {
      await this.syncOnce();
    } finally {
      this.running = false;
      if (this.rerunRequested) {
        this.rerunRequested = false;
        this.syncSoon(PUSH_SYNC_DELAY_MS);
      }
    }
  },

  async syncOnce() {
    const readiness = await this.readiness();
    if (readiness !== "ready") {
      this.setStatus({ state: readiness });
      return;
    }
    this.setStatus({ state: "syncing" });
    try {
      await SyncClient.registerDevice();
      const errors = await this.runEngines(await SyncKeys.rootKey());
      this.setStatus({ state: "idle", lastSyncAt: Date.now(), errors });
      if (this.pushSocket?.stopped) {
        await this.pushSocket.start();
      }
    } catch (error) {
      this.setStatus({ state: "error", errors: [error.message] });
    }
  },

  async retractDevice() {
    await TabsEngine.retract(await SyncKeys.rootKey());
    await SyncClient.removeDevice(SyncSettings.deviceId);
  },

  async signOut() {
    this.pushSocket?.stop();
    if ((await this.readiness()) === "ready") {
      await this.retractDevice().catch(error =>
        console.warn("Meliodas sync: could not retract this device", error)
      );
    }
    await SyncAuth.signOut();
    SyncSettings.resetSyncState();
    this.setStatus({ state: "signed-out", lastSyncAt: 0, errors: [] });
  },
};
