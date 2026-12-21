import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
});

const COLLECTION = "tabs";
const MAX_TABS = 200;
const SHAREABLE_URL = /^https?:/i;

function localTabs() {
  return lazy.BrowserWindowTracker.getOrderedWindows({ private: false })
    .flatMap(win => [...win.gBrowser.tabs])
    .map(tab => ({
      url: tab.linkedBrowser?.currentURI?.spec ?? "",
      title: tab.linkedBrowser?.contentTitle || tab.label || "",
    }))
    .filter(tab => SHAREABLE_URL.test(tab.url))
    .slice(0, MAX_TABS);
}

export const TabsEngine = {
  name: COLLECTION,
  remoteDevices: [],
  lastPublished: "",

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    const tabs = localTabs();
    const published = JSON.stringify([SyncSettings.deviceName, tabs]);
    if (published !== this.lastPublished) {
      await collection.push([
        {
          id: SyncSettings.deviceId,
          fields: {
            deviceName: SyncSettings.deviceName,
            updatedAt: Date.now(),
            tabs,
          },
        },
      ]);
      this.lastPublished = published;
    }
    const { records } = await collection.pull(0);
    this.remoteDevices = records
      .filter(({ id, fields }) => id !== SyncSettings.deviceId && !fields.deleted)
      .sort((first, second) => second.cursor - first.cursor)
      .map(({ id, fields }) => ({ id, ...fields }));
  },

  async retract(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    await collection.push([
      { id: SyncSettings.deviceId, fields: { deleted: true } },
    ]);
    this.lastPublished = "";
    this.remoteDevices = [];
  },

  openRemoteTab(url) {
    if (!SHAREABLE_URL.test(url)) {
      return;
    }
    const win = lazy.BrowserWindowTracker.getTopWindow();
    lazy.URILoadingHelper.openTrustedLinkIn(win, url, "tab");
  },
};
