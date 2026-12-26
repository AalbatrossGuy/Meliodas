import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { currentVersion } from "moz-src:///browser/components/meliodastransparency/OwnReleases.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});
if (AppConstants.MOZ_UPDATER) {
  XPCOMUtils.defineLazyServiceGetter(
    lazy,
    "updates",
    "@mozilla.org/updates/update-manager;1",
    Ci.nsIUpdateManager
  );
  XPCOMUtils.defineLazyServiceGetter(
    lazy,
    "updateService",
    "@mozilla.org/updates/update-service;1",
    Ci.nsIApplicationUpdateService
  );
}

const FILE_NAME = "meliodas-install-log.json";
const MAX_ENTRIES = 200;
const SIGNATURE_ERRORS = [17, 18, 19];

async function cameFromUpdater(buildId) {
  const update = await lazy.updates?.lastUpdateInstalled();
  return update?.buildID === buildId;
}

function kindOf(last, buildId) {
  if (!last) {
    return "start";
  }
  return buildId > last.buildId ? "update" : "change";
}

export const InstallLog = {
  file: null,
  loading: null,
  hasJustUpdated: false,

  init() {
    this.load().catch(error => console.error("Install log failed", error));
  },

  load() {
    this.loading ??= this.readFile();
    return this.loading;
  },

  async readFile() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
    });
    await this.file.load();
    this.file.data.entries ??= [];
    await this.noteThisBuild();
  },

  async noteThisBuild() {
    const { entries } = this.file.data;
    const { appBuildID: buildId } = Services.appinfo;
    const last = entries.at(-1);
    if (last?.buildId === buildId) {
      return;
    }
    const kind = kindOf(last, buildId);
    this.hasJustUpdated = kind === "update";
    entries.push({
      kind,
      buildId,
      version: currentVersion(),
      time: Date.now(),
      isSigned: kind === "update" && (await cameFromUpdater(buildId)),
    });
    entries.splice(0, entries.length - MAX_ENTRIES);
    this.file.saveSoon();
  },

  async refusedUpdates() {
    const history = (await lazy.updates?.getHistory()) ?? [];
    return history
      .filter(({ errorCode }) => SIGNATURE_ERRORS.includes(errorCode))
      .map(({ buildID, displayVersion, installDate }) => ({
        kind: "refused",
        buildId: buildID,
        version: displayVersion,
        time: installDate,
      }));
  },

  async readyUpdate() {
    const update = await lazy.updates?.getReadyUpdate();
    if (!update) {
      return null;
    }
    const details = update.QueryInterface(Ci.nsIPropertyBag);
    return {
      version: update.displayVersion,
      engine: update.appVersion,
      buildId: update.buildID,
      properties: name => details.getProperty(name),
    };
  },

  get isUpdatePending() {
    return (
      lazy.updateService?.currentState ===
      Ci.nsIApplicationUpdateService.STATE_PENDING
    );
  },

  async entries() {
    await this.load();
    const entries = [
      ...this.file.data.entries,
      ...(await this.refusedUpdates()),
    ];
    return entries.sort((first, second) => second.time - first.time);
  },
};
