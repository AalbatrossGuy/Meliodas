import { UpdateNews } from "moz-src:///browser/components/meliodasupdate/UpdateNews.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  DraftStore: "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs",
  PrivateBrowsingUtils:
    "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  unsentText: "moz-src:///browser/components/meliodasforms/UnsentText.sys.mjs",
});

const QUESTION = "chrome://browser/content/meliodasupdate/restartQuestion.html";
const QUESTION_FEATURES = "resizable=no";
const RESTART_WAIT_MS = 10 * 1000;

function isRunning({ stopped, succeeded }) {
  return !stopped && !succeeded;
}

export async function runningDownloads() {
  const list = await lazy.Downloads.getList(lazy.Downloads.ALL);
  return (await list.getAll()).filter(isRunning).map(download => ({
    name: PathUtils.filename(download.target.path),
    percent: download.hasProgress ? download.progress : null,
  }));
}

function privateWindowCount() {
  return lazy.BrowserWindowTracker.orderedWindows.filter(win =>
    lazy.PrivateBrowsingUtils.isWindowPrivate(win)
  ).length;
}

export async function restartLosses() {
  const [text, downloads] = await Promise.all([
    lazy.unsentText(),
    runningDownloads(),
  ]);
  return { text, downloads, privateWindows: privateWindowCount() };
}

export function isAnythingLost({ text, downloads, privateWindows }) {
  return Boolean(text || downloads.length || privateWindows);
}

function isRestartRefused() {
  const refused = Cc["@mozilla.org/supports-PRBool;1"].createInstance(
    Ci.nsISupportsPRBool
  );
  Services.obs.notifyObservers(refused, "quit-application-requested", "restart");
  return refused.data;
}

export const UpdateRestart = {
  isAsking: false,
  watchedDownloads: null,

  async ask(win) {
    if (this.isAsking) {
      return;
    }
    this.isAsking = true;
    try {
      const losses = await restartLosses();
      const choice = isAnythingLost(losses)
        ? await this.openQuestion(win, losses)
        : "restart";
      await this.follow(choice, losses);
    } finally {
      this.isAsking = false;
    }
  },

  async openQuestion(win, losses) {
    const { gBrowser } = win;
    const answer = { losses, choice: "" };
    const { closedPromise } = gBrowser
      .getTabDialogBox(gBrowser.selectedBrowser)
      .open(QUESTION, { features: QUESTION_FEATURES }, answer);
    await closedPromise;
    return answer.choice;
  },

  async follow(choice, { downloads }) {
    switch (choice) {
      case "wait":
        UpdateNews.setPlan("download");
        break;
      case "keep":
        await lazy.DraftStore.keepForRestart();
        this.restart({ isAgreed: downloads.length > 0 });
        lazy.setTimeout(() => {
          lazy.DraftStore.forgetRestart().catch(console.error);
        }, RESTART_WAIT_MS);
        break;
      case "restart":
        this.restart({ isAgreed: downloads.length > 0 });
        break;
    }
  },

  restart({ isAgreed = false } = {}) {
    if (!isAgreed && isRestartRefused()) {
      return;
    }
    this.quit();
  },

  quit() {
    Services.startup.quit(
      Services.startup.eAttemptQuit | Services.startup.eRestart
    );
  },

  followDownloads(isWaiting) {
    if (isWaiting) {
      this.watchDownloads().catch(console.error);
      return;
    }
    this.watchedDownloads?.removeView(this);
    this.watchedDownloads = null;
  },

  async watchDownloads() {
    this.watchedDownloads = await lazy.Downloads.getList(lazy.Downloads.ALL);
    await this.watchedDownloads.addView(this);
    await this.onDownloadChanged();
  },

  async onDownloadChanged() {
    if ((await runningDownloads()).length || UpdateNews.plan !== "download") {
      return;
    }
    UpdateNews.setPlan("");
    const win = lazy.BrowserWindowTracker.getTopWindow();
    if (win) {
      await this.ask(win);
    }
  },
};
