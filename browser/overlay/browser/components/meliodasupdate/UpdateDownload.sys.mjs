import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
});

const WARNING_ID = "meliodas-update-mismatch";
const AWAITED_PREF = "meliodas.update.awaitedDownloads";
const CHECKED_TOPIC = "meliodas-update-checked";

function savedAwaited() {
  try {
    const saved = Services.prefs.getStringPref(AWAITED_PREF, "{}");
    return new Map(Object.entries(JSON.parse(saved)));
  } catch {
    return new Map();
  }
}

function saveAwaited(awaited) {
  if (!awaited.size) {
    Services.prefs.clearUserPref(AWAITED_PREF);
    return;
  }
  Services.prefs.setStringPref(
    AWAITED_PREF,
    JSON.stringify(Object.fromEntries(awaited))
  );
}

export async function matchesNotice(path, sha256) {
  return (await IOUtils.computeHexDigest(path, "sha256")) === sha256;
}

async function warn(download) {
  const win = lazy.BrowserWindowTracker.getTopWindow();
  if (!win) {
    return;
  }
  const [warning, deleteFile, keepFile] = [
    "audit-update-mismatch",
    "audit-update-delete",
    "audit-update-keep",
  ].map(id => noticeText("browser/meliodasAudit.ftl", id));
  await showNotice(win.gNotificationBox, {
    id: WARNING_ID,
    text: warning,
    priority: win.gNotificationBox.PRIORITY_CRITICAL_HIGH,
    buttons: [
      {
        label: deleteFile.title,
        primary: true,
        callback: () => {
          IOUtils.remove(download.target.path, { ignoreAbsent: true }).catch(
            console.error
          );
        },
      },
      { label: keepFile.title, callback: () => false },
    ],
  });
}

export const UpdateDownload = {
  awaited: null,
  isWatching: false,
  phase: "",
  finished: null,

  showPhase(phase, finished = null) {
    this.phase = phase;
    this.finished = finished;
    Services.obs.notifyObservers(null, CHECKED_TOPIC);
  },

  showFile() {
    this.finished?.showContainingDirectory().catch(console.error);
  },

  async expect(url, sha256) {
    this.awaited ??= savedAwaited();
    this.awaited.set(url, sha256);
    saveAwaited(this.awaited);
    await this.watch();
  },

  async resume() {
    this.awaited ??= savedAwaited();
    if (this.awaited.size) {
      await this.watch();
    }
  },

  async watch() {
    if (this.isWatching) {
      return;
    }
    this.isWatching = true;
    const downloads = await lazy.Downloads.getList(lazy.Downloads.ALL);
    await downloads.addView(this);
  },

  onDownloadAdded(download) {
    this.onDownloadChanged(download);
  },

  onDownloadChanged(download) {
    const sha256 = this.awaited.get(download.source.url);
    if (!sha256) {
      return;
    }
    if (!download.succeeded) {
      this.followProgress(download);
      return;
    }
    this.awaited.delete(download.source.url);
    saveAwaited(this.awaited);
    this.check(download, sha256).catch(console.error);
  },

  followProgress({ stopped }) {
    const phase = stopped ? "" : "downloading";
    if (phase !== this.phase) {
      this.showPhase(phase);
    }
  },

  async check(download, sha256) {
    const isMatch = await matchesNotice(download.target.path, sha256).catch(
      () => null
    );
    this.showPhase(isMatch ? "downloaded" : "", isMatch ? download : null);
    if (isMatch === false) {
      await warn(download);
    }
  },
};
