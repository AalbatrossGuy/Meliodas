import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import { InstallLog } from "moz-src:///browser/components/meliodastransparency/InstallLog.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  DraftReturn: "moz-src:///browser/components/meliodasforms/DraftReturn.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  UpdateNews: "moz-src:///browser/components/meliodasupdate/UpdateNews.sys.mjs",
});

const TEXTS = "browser/meliodasUpdates.ftl";
const ANNOUNCED_PREF = "meliodas.update.announcedBuildID";
const SECURITY_ID = "meliodas-update-available";
const DONE_ID = "meliodas-update-done";
const DONE_MS = 6000;
const TRY_AGAIN_MS = 5 * 60 * 1000;

export const OPEN_CARD = "meliodas-update-open-card";

function freeWindow() {
  const win = lazy.BrowserWindowTracker.getTopWindow();
  return win && !win.document.fullscreenElement ? win : null;
}

function buttonLabel(id) {
  return noticeText(TEXTS, id).title;
}

function securityButtons(win, { phase }) {
  if (phase !== "ready") {
    return [
      {
        label: buttonLabel("update-word-download"),
        primary: true,
        callback: () => lazy.UpdateNews.download(win),
      },
    ];
  }
  return [
    {
      label: buttonLabel("update-word-restart"),
      primary: true,
      callback: () => lazy.UpdateNews.pick("now", win),
    },
    {
      label: buttonLabel("update-word-other-times"),
      callback: () => Services.obs.notifyObservers(win, OPEN_CARD),
    },
  ];
}

export const UpdateMessages = {
  isWaiting: false,

  async announce(update) {
    const announced = Services.prefs.getStringPref(ANNOUNCED_PREF, "");
    if (announced === update.buildId || this.isWaiting) {
      return;
    }
    const win = freeWindow();
    if (!win) {
      this.announceLater();
      return;
    }
    Services.prefs.setStringPref(ANNOUNCED_PREF, update.buildId);
    await showNotice(win.gNotificationBox, {
      id: SECURITY_ID,
      text: { ...noticeText(TEXTS, "update-security-ready"), tone: "warning" },
      priority: win.gNotificationBox.PRIORITY_INFO_HIGH,
      buttons: securityButtons(win, update),
    });
  },

  announceLater() {
    this.isWaiting = true;
    lazy.setTimeout(() => {
      this.isWaiting = false;
      const { update } = lazy.UpdateNews;
      if (update?.isSecurity) {
        this.announce(update).catch(console.error);
      }
    }, TRY_AGAIN_MS);
  },

  async welcomeBack() {
    await Promise.all([InstallLog.load(), lazy.DraftReturn.ready]);
    const win = freeWindow();
    if (!InstallLog.hasJustUpdated || !win || lazy.DraftReturn.hasDrafts) {
      return;
    }
    const version = Services.prefs.getStringPref("meliodas.version", "");
    const notice = await showNotice(win.gNotificationBox, {
      id: DONE_ID,
      text: noticeText(TEXTS, "update-done", { version }),
      priority: win.gNotificationBox.PRIORITY_INFO_LOW,
    });
    lazy.setTimeout(() => notice.close(), DONE_MS);
  },
};
