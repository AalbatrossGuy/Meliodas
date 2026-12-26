import { InstallLog } from "moz-src:///browser/components/meliodastransparency/InstallLog.sys.mjs";
import {
  UpdateChecker,
  updatesItself,
} from "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  UpdateAway: "moz-src:///browser/components/meliodasupdate/UpdateAway.sys.mjs",
  UpdateDownload:
    "moz-src:///browser/components/meliodasupdate/UpdateDownload.sys.mjs",
  UpdateMessages:
    "moz-src:///browser/components/meliodasupdate/UpdateMessages.sys.mjs",
  UpdateRestart:
    "moz-src:///browser/components/meliodasupdate/UpdateRestart.sys.mjs",
});

const UPDATER_TOPICS = [
  "update-staged",
  "update-downloaded",
  "update-downloading",
  "update-swap",
  "update-error",
];
const FOLDED_PREF = "meliodas.update.dismissedBuildID";

export const UPDATE_NEWS = "meliodas-update-news";

function isBehind(lastSecurityVersion) {
  return (
    Boolean(lastSecurityVersion) &&
    Services.vc.compare(
      Services.appinfo.platformVersion,
      lastSecurityVersion
    ) < 0
  );
}

async function readyUpdate() {
  const update = await InstallLog.readyUpdate();
  if (!update || !InstallLog.isUpdatePending) {
    return null;
  }
  return {
    phase: "ready",
    version: update.version,
    buildId: update.buildId,
    isSecurity:
      update.properties("hasSecurityFixes") === "true" ||
      isBehind(update.properties("lastSecurityVersion")),
  };
}

function packageUpdate() {
  const manifest = UpdateChecker.found?.manifest;
  if (!manifest) {
    return null;
  }
  return {
    phase: lazy.UpdateDownload.phase || "available",
    version: manifest.version,
    buildId: manifest.buildId,
    isSecurity:
      manifest.hasSecurityFixes === true ||
      isBehind(manifest.lastSecurityVersion),
  };
}

export const UpdateNews = {
  update: null,
  plan: "",
  isStarted: false,

  init() {
    if (this.isStarted) {
      return;
    }
    this.isStarted = true;
    const topics = updatesItself() ? UPDATER_TOPICS : [UpdateChecker.topic];
    topics.forEach(topic => Services.obs.addObserver(this, topic));
    this.refresh().catch(console.error);
    lazy.UpdateMessages.welcomeBack().catch(console.error);
  },

  observe() {
    this.refresh().catch(console.error);
  },

  async refresh() {
    this.show(updatesItself() ? await readyUpdate() : packageUpdate());
  },

  show(update) {
    if (update?.buildId !== this.update?.buildId) {
      this.setPlan("");
    }
    this.update = update;
    this.notify();
    if (update?.isSecurity) {
      lazy.UpdateMessages.announce(update).catch(console.error);
    }
  },

  notify() {
    Services.obs.notifyObservers(null, UPDATE_NEWS);
  },

  get isFolded() {
    const folded = Services.prefs.getStringPref(FOLDED_PREF, "");
    return Boolean(this.update) && folded === this.update.buildId;
  },

  fold() {
    if (this.update) {
      Services.prefs.setStringPref(FOLDED_PREF, this.update.buildId);
      this.notify();
    }
  },

  setPlan(plan) {
    if (plan === this.plan) {
      return;
    }
    this.plan = plan;
    if (plan) {
      Services.prefs.clearUserPref(FOLDED_PREF);
    }
    lazy.UpdateAway.follow(plan === "away");
    lazy.UpdateRestart.followDownloads(plan === "download");
    this.notify();
  },

  pick(time, win) {
    if (time === "now") {
      lazy.UpdateRestart.ask(win).catch(console.error);
      return;
    }
    this.setPlan(time);
  },

  download(win) {
    UpdateChecker.openDownload(win);
  },

  showFile() {
    lazy.UpdateDownload.showFile();
  },
};
