import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  isAnythingLost,
  restartLosses,
  UpdateRestart,
} from "moz-src:///browser/components/meliodasupdate/UpdateRestart.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  pageWork: "moz-src:///browser/components/meliodassleep/SleepCheckParent.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  tabLosses: "moz-src:///browser/components/meliodasparking/TabCapture.sys.mjs",
});
XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "idleService",
  "@mozilla.org/widget/useridleservice;1",
  Ci.nsIUserIdleService
);

const AWAY_SECONDS = 5 * 60;
const TRY_AGAIN_MS = 60 * 1000;

function loadedTabs() {
  return lazy.BrowserWindowTracker.orderedWindows.flatMap(win =>
    win.gBrowser.tabs.filter(tab => tab.linkedPanel)
  );
}

function isPlayingOrCalling({ soundPlaying, linkedBrowser }) {
  const { browsingContext } = linkedBrowser;
  return (
    soundPlaying ||
    Boolean(browsingContext.mediaController?.isPlaying) ||
    Boolean(browsingContext.currentWindowGlobal?.hasActivePeerConnections())
  );
}

async function holdsWork({ linkedBrowser }) {
  const [losses, work] = await Promise.all([
    lazy.tabLosses(linkedBrowser),
    lazy.pageWork(linkedBrowser),
  ]);
  return losses.length > 0 || work.length > 0;
}

function isFullScreen() {
  return lazy.BrowserWindowTracker.orderedWindows.some(
    ({ document }) => document.fullscreenElement
  );
}

export const UpdateAway = {
  isFollowing: false,
  timer: null,

  follow(isFollowing) {
    if (isFollowing === this.isFollowing) {
      return;
    }
    this.isFollowing = isFollowing;
    if (isFollowing) {
      lazy.idleService.addIdleObserver(this, AWAY_SECONDS);
    } else {
      lazy.idleService.removeIdleObserver(this, AWAY_SECONDS);
      this.stopTrying();
    }
  },

  observe(_subject, topic) {
    this.stopTrying();
    if (topic === "idle") {
      this.tryNow().catch(console.error);
    }
  },

  stopTrying() {
    lazy.clearTimeout(this.timer);
    this.timer = null;
  },

  async isQuiet() {
    const tabs = loadedTabs();
    if (isFullScreen() || tabs.some(isPlayingOrCalling)) {
      return false;
    }
    if (isAnythingLost(await restartLosses())) {
      return false;
    }
    return !(await Promise.all(tabs.map(holdsWork))).includes(true);
  },

  async tryNow() {
    const isQuiet = await this.isQuiet();
    const isStillAway = lazy.idleService.idleTime >= AWAY_SECONDS * 1000;
    if (!this.isFollowing || !isStillAway) {
      return;
    }
    if (isQuiet) {
      UpdateRestart.restart();
      return;
    }
    this.timer = lazy.setTimeout(
      () => this.tryNow().catch(console.error),
      TRY_AGAIN_MS
    );
  },
};
