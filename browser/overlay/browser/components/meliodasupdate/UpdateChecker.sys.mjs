const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const MANIFEST_PREF = "meliodas.update.manifestURL";
const DISMISSED_PREF = "meliodas.update.dismissedBuildID";
const NOTIFICATION_ID = "meliodas-update-available";
const FIRST_CHECK_DELAY_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BUILD_ID_PATTERN = /^\d{14}$/;

function platformName() {
  const platforms = { Darwin: "macos", Linux: "linux", WINNT: "windows" };
  return platforms[Services.appinfo.OS] ?? "";
}

function manifestUrl() {
  const base = Services.prefs.getStringPref(MANIFEST_PREF, "");
  return base && platformName() ? `${base.replace(/\/+$/, "")}/${platformName()}.json` : "";
}

function isNewer(manifest) {
  const dismissed = Services.prefs.getStringPref(DISMISSED_PREF, "");
  return (
    BUILD_ID_PATTERN.test(manifest.buildId) &&
    manifest.buildId > Services.appinfo.appBuildID &&
    manifest.buildId !== dismissed
  );
}

function trustedDownloadUrl(manifest) {
  const download = new URL(manifest.url, manifestUrl());
  return download.origin === new URL(manifestUrl()).origin ? download.href : "";
}

function showNotification(manifest, downloadUrl) {
  const win = lazy.BrowserWindowTracker.getTopWindow();
  if (!win || win.gNotificationBox.getNotificationWithValue(NOTIFICATION_ID)) {
    return;
  }
  win.gNotificationBox.appendNotification(
    NOTIFICATION_ID,
    {
      label: `Meliodas ${manifest.version} is available.`,
      priority: win.gNotificationBox.PRIORITY_INFO_HIGH,
      eventCallback: event => {
        if (event === "dismissed") {
          Services.prefs.setStringPref(DISMISSED_PREF, manifest.buildId);
        }
      },
    },
    [
      {
        label: "Download",
        callback: () => win.openTrustedLinkIn(downloadUrl, "tab"),
      },
    ]
  );
}

export const UpdateChecker = {
  intervalTimer: null,
  firstTimer: null,

  init() {
    if (!manifestUrl()) {
      return;
    }
    this.firstTimer = lazy.setTimeout(() => this.check(), FIRST_CHECK_DELAY_MS);
    this.intervalTimer = lazy.setInterval(() => this.check(), CHECK_INTERVAL_MS);
  },

  uninit() {
    lazy.clearTimeout(this.firstTimer);
    lazy.clearInterval(this.intervalTimer);
  },

  async check() {
    try {
      const response = await fetch(manifestUrl(), { cache: "no-store" });
      if (!response.ok) {
        return;
      }
      const manifest = await response.json();
      const downloadUrl = trustedDownloadUrl(manifest);
      if (downloadUrl && isNewer(manifest)) {
        showNotification(manifest, downloadUrl);
      }
    } catch (error) {
      console.warn("Meliodas update check failed", error);
    }
  },
};
