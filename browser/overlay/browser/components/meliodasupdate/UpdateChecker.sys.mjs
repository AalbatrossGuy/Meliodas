import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { showNotice } from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import {
  feedFileUrl,
  fetchSignedNotice,
  platformName,
} from "moz-src:///browser/components/meliodasupdate/SignedNotice.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  UpdateDownload:
    "moz-src:///browser/components/meliodasupdate/UpdateDownload.sys.mjs",
});

const DISMISSED_PREF = "meliodas.update.dismissedBuildID";
const AWAITED_DOWNLOADS_PREF = "meliodas.update.awaitedDownloads";
const NOTIFICATION_ID = "meliodas-update-available";
const FIRST_CHECK_DELAY_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BUILD_ID_PATTERN = /^\d{14}$/;
const VERSION_PATTERN = /^\d+(\.\d+){1,3}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function updatesItself() {
  return (
    AppConstants.MOZ_UPDATER && !Services.sysinfo.getProperty("isPackagedApp")
  );
}

function manifestUrl() {
  return platformName() ? feedFileUrl(`${platformName()}.json`) : "";
}

function isCurrentNotice(manifest) {
  return (
    manifest.platform === platformName() &&
    Number.isSafeInteger(manifest.expires) &&
    manifest.expires * 1000 > Date.now()
  );
}

function isNewer(manifest) {
  const dismissed = Services.prefs.getStringPref(DISMISSED_PREF, "");
  return (
    isCurrentNotice(manifest) &&
    typeof manifest.buildId === "string" &&
    typeof manifest.version === "string" &&
    BUILD_ID_PATTERN.test(manifest.buildId) &&
    VERSION_PATTERN.test(manifest.version) &&
    SHA256_PATTERN.test(manifest.sha256) &&
    manifest.buildId > Services.appinfo.appBuildID &&
    manifest.buildId !== dismissed
  );
}

function trustedDownloadUrl(manifest) {
  const download = new URL(manifest.url, manifestUrl());
  return download.origin === new URL(manifestUrl()).origin ? download.href : "";
}

async function showNotification(manifest, downloadUrl) {
  const win = lazy.BrowserWindowTracker.getTopWindow();
  if (!win || win.gNotificationBox.getNotificationWithValue(NOTIFICATION_ID)) {
    return;
  }
  await showNotice(win.gNotificationBox, {
    id: NOTIFICATION_ID,
    text: { title: `Meliodas ${manifest.version} is available` },
    priority: win.gNotificationBox.PRIORITY_INFO_HIGH,
    eventCallback: event => {
      if (event === "dismissed") {
        Services.prefs.setStringPref(DISMISSED_PREF, manifest.buildId);
      }
    },
    buttons: [
      {
        label: "Download",
        primary: true,
        callback: () => {
          lazy.UpdateDownload.expect(downloadUrl, manifest.sha256).catch(
            console.error
          );
          win.openTrustedLinkIn(downloadUrl, "tab");
        },
      },
    ],
  });
}

export const UpdateChecker = {
  intervalTimer: null,
  firstTimer: null,

  init() {
    if (updatesItself() || !manifestUrl()) {
      return;
    }
    if (Services.prefs.prefHasUserValue(AWAITED_DOWNLOADS_PREF)) {
      lazy.UpdateDownload.resume().catch(console.error);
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
      const manifest = await fetchSignedNotice(`${platformName()}.json`);
      if (!manifest) {
        return;
      }
      const downloadUrl = trustedDownloadUrl(manifest);
      if (downloadUrl && isNewer(manifest)) {
        await showNotification(manifest, downloadUrl);
      }
    } catch (error) {
      console.warn("Meliodas update check failed", error);
    }
  },
};
