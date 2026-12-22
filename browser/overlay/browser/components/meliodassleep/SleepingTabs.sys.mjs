import { TabUnloader } from "moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
});

const ENABLED_PREF = "meliodas.tabs.sleep";
const UNUSED_MINUTES_PREF = "meliodas.tabs.sleepAfterMinutes";
const MINUTE_MS = 60 * 1000;
const CHECK_EVERY_MS = 10 * MINUTE_MS;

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
    !maySendNotifications(linkedBrowser)
  );
}

function hasTypedText(tab) {
  const { formdata } = JSON.parse(lazy.SessionStore.getTabState(tab));
  return Boolean(formdata);
}

export const SleepingTabs = {
  timer: null,
  isChecking: false,

  init() {
    Services.prefs.addObserver(ENABLED_PREF, this);
    this.observe();
  },

  observe() {
    this.timer?.cancel();
    this.timer = null;
    if (!Services.prefs.getBoolPref(ENABLED_PREF, true)) {
      return;
    }
    this.timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    this.timer.initWithCallback(
      () => this.check().catch(console.error),
      CHECK_EVERY_MS,
      Ci.nsITimer.TYPE_REPEATING_SLACK_LOW_PRIORITY
    );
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
      Services.prefs.getIntPref(UNUSED_MINUTES_PREF, 120) * MINUTE_MS;
    const unused = await TabUnloader.getSortedTabs(unusedMs);
    for (const { tab, gBrowser, weight } of unused) {
      if (TabUnloader.isDiscardable({ weight }) && isQuietPage(tab)) {
        await this.sleep(tab, gBrowser);
      }
    }
  },

  async sleep(tab, gBrowser) {
    const { linkedBrowser } = tab;
    const { permitUnload } = await linkedBrowser.asyncPermitUnload("dontUnload");
    if (!permitUnload) {
      return;
    }
    await gBrowser.prepareDiscardBrowser(tab);
    if (!tab.selected && !hasTypedText(tab)) {
      gBrowser.discardBrowser(tab);
    }
  },
};
