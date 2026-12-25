import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { NoticeWording } from "moz-src:///browser/components/meliodaslook/NoticeWording.sys.mjs";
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
const LAST_CHECK_PREF = "meliodas.update.lastCheck";
const CHECKED_TOPIC = "meliodas-update-checked";
const NOTIFICATION_ID = "meliodas-update-available";
const FIRST_CHECK_DELAY_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const SHORTEST_CHECK_MS = 700;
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
  return (
    typeof manifest.buildId === "string" &&
    typeof manifest.version === "string" &&
    BUILD_ID_PATTERN.test(manifest.buildId) &&
    VERSION_PATTERN.test(manifest.version) &&
    SHA256_PATTERN.test(manifest.sha256) &&
    manifest.buildId > Services.appinfo.appBuildID
  );
}

function trustedDownloadUrl(manifest) {
  const download = new URL(manifest.url, manifestUrl());
  return download.origin === new URL(manifestUrl()).origin ? download.href : "";
}

function isDismissed({ buildId }) {
  return buildId === Services.prefs.getStringPref(DISMISSED_PREF, "");
}

function openDownloadPage(win, { sha256 }, downloadUrl) {
  lazy.UpdateDownload.expect(downloadUrl, sha256).catch(console.error);
  win.openTrustedLinkIn(downloadUrl, "tab");
}

async function findUpdate() {
  const manifest = await fetchSignedNotice(`${platformName()}.json`);
  if (!manifest || !isCurrentNotice(manifest)) {
    throw new Error("there is no current update notice");
  }
  const downloadUrl = trustedDownloadUrl(manifest);
  return downloadUrl && isNewer(manifest) ? { manifest, downloadUrl } : null;
}

async function showNotification(manifest, downloadUrl) {
  const win = lazy.BrowserWindowTracker.getTopWindow();
  if (!win || win.gNotificationBox.getNotificationWithValue(NOTIFICATION_ID)) {
    return;
  }
  await showNotice(win.gNotificationBox, {
    id: NOTIFICATION_ID,
    text: NoticeWording.textOf("update", {
      newVersion: manifest.version,
      version: Services.prefs.getStringPref("meliodas.version", ""),
    }),
    priority: win.gNotificationBox.PRIORITY_INFO_HIGH,
    eventCallback: event => {
      if (event === "dismissed") {
        Services.prefs.setStringPref(DISMISSED_PREF, manifest.buildId);
      }
    },
    buttons: [
      {
        label: NoticeWording.buttonText("download"),
        primary: true,
        callback: () => openDownloadPage(win, manifest, downloadUrl),
      },
    ],
  });
}

export const UpdateChecker = {
  topic: CHECKED_TOPIC,
  state: "checkForUpdates",
  found: null,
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

  get newVersion() {
    return this.found?.manifest.version ?? "";
  },

  get lastCheck() {
    return Services.prefs.getIntPref(LAST_CHECK_PREF, 0) * 1000;
  },

  isKnownLatest() {
    return Date.now() - this.lastCheck < CHECK_INTERVAL_MS;
  },

  rememberLatest() {
    Services.prefs.setIntPref(LAST_CHECK_PREF, Math.floor(Date.now() / 1000));
  },

  show(state) {
    this.state = state;
    Services.obs.notifyObservers(null, CHECKED_TOPIC);
  },

  async look() {
    try {
      this.found = await findUpdate();
    } catch (error) {
      console.warn("Meliodas update check failed", error);
      return "checkingFailed";
    }
    if (this.found) {
      Services.prefs.clearUserPref(LAST_CHECK_PREF);
      return "packageAvailable";
    }
    this.rememberLatest();
    return "noUpdatesFound";
  },

  async check() {
    this.show(await this.look());
    if (this.found && !isDismissed(this.found.manifest)) {
      await showNotification(this.found.manifest, this.found.downloadUrl);
    }
  },

  async checkNow() {
    if (this.state === "checkingForUpdates") {
      return;
    }
    this.show("checkingForUpdates");
    const [state] = await Promise.all([
      this.look(),
      new Promise(resolve => lazy.setTimeout(resolve, SHORTEST_CHECK_MS)),
    ]);
    this.show(state);
  },

  openDownload(win) {
    openDownloadPage(win, this.found.manifest, this.found.downloadUrl);
  },
};
