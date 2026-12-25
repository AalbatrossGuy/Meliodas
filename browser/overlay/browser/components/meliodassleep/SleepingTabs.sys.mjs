import {
  isBusy,
  SLEEP_CHECK_ACTOR,
  wasTypedIn,
} from "moz-src:///browser/components/meliodassleep/SleepCheckParent.sys.mjs";
import { TabUnloader } from "moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  tabLosses: "moz-src:///browser/components/meliodasparking/TabCapture.sys.mjs",
});

const ROOT = "moz-src:///browser/components/meliodassleep/";
const SLEEP_CHECK_OPTIONS = {
  parent: { esModuleURI: `${ROOT}SleepCheckParent.sys.mjs` },
  child: {
    esModuleURI: `${ROOT}SleepCheckChild.sys.mjs`,
    events: { input: { capture: true } },
  },
  allFrames: true,
  safeForUntrustedWebProcess: true,
};
const ENABLED_PREF = "meliodas.tabs.sleep";
const UNUSED_MINUTES_PREF = "meliodas.tabs.sleepAfterMinutes";
const MINUTE_MS = 60 * 1000;
const CHECK_EVERY_MS = 10 * MINUTE_MS;
const DEFAULT_UNUSED_MINUTES = 30;
const pagesKeptAwake = new WeakSet();

function maySendNotifications({ contentPrincipal }) {
  const permission = Services.perms.testPermissionFromPrincipal(
    contentPrincipal,
    "desktop-notification"
  );
  return permission === Services.perms.ALLOW_ACTION;
}

function isQuietPage({ pinned, linkedBrowser }) {
  const { currentURI, browsingContext } = linkedBrowser;
  const isWebPage = currentURI.schemeIs("https") || currentURI.schemeIs("http");
  return (
    isWebPage &&
    !pinned &&
    !browsingContext.isActive &&
    !pagesKeptAwake.has(browsingContext.currentWindowGlobal) &&
    !maySendNotifications(linkedBrowser)
  );
}

function holdsUserWork(tab) {
  const { browsingContext } = tab.linkedBrowser;
  const { formdata } = JSON.parse(lazy.SessionStore.getTabState(tab));
  return (
    wasTypedIn(tab.linkedBrowser) ||
    Boolean(formdata) ||
    Boolean(browsingContext.activeSessionHistoryEntry?.postData)
  );
}

export const SleepingTabs = {
  timer: null,
  isChecking: false,

  init() {
    Services.prefs.addObserver(ENABLED_PREF, this);
    this.observe();
  },

  observe() {
    const isEnabled = Services.prefs.getBoolPref(ENABLED_PREF, true);
    if (isEnabled === Boolean(this.timer)) {
      return;
    }
    if (isEnabled) {
      this.start();
    } else {
      this.stop();
    }
  },

  start() {
    ChromeUtils.registerWindowActor(SLEEP_CHECK_ACTOR, SLEEP_CHECK_OPTIONS);
    this.timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    this.timer.initWithCallback(
      () => this.check().catch(console.error),
      CHECK_EVERY_MS,
      Ci.nsITimer.TYPE_REPEATING_SLACK_LOW_PRIORITY
    );
  },

  stop() {
    this.timer.cancel();
    this.timer = null;
    ChromeUtils.unregisterWindowActor(SLEEP_CHECK_ACTOR);
  },

  async check() {
    if (this.isChecking) {
      return;
    }
    this.isChecking = true;
    try {
      await this.sleepUnusedTabs();
    } finally {
      this.isChecking = false;
    }
  },

  async sleepUnusedTabs() {
    const unusedMs =
      Services.prefs.getIntPref(UNUSED_MINUTES_PREF, DEFAULT_UNUSED_MINUTES) *
      MINUTE_MS;
    const unused = await TabUnloader.getSortedTabs(unusedMs);
    for (const { tab, gBrowser, weight } of unused) {
      if (TabUnloader.isDiscardable({ weight }) && isQuietPage(tab)) {
        await this.sleep(tab, gBrowser).catch(console.error);
      }
    }
  },

  async sleep(tab, gBrowser) {
    const { linkedBrowser } = tab;
    await gBrowser.prepareDiscardBrowser(tab);
    if (holdsUserWork(tab) || (await isBusy(linkedBrowser))) {
      return;
    }
    const page = linkedBrowser.browsingContext.currentWindowGlobal;
    if ((await lazy.tabLosses(linkedBrowser)).length) {
      pagesKeptAwake.add(page);
      return;
    }
    if (!tab.selected && !tab.closing && !wasTypedIn(linkedBrowser)) {
      gBrowser.discardBrowser(tab);
    }
  },
};
