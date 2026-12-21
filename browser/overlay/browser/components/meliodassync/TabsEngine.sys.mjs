import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
});

const COLLECTION = "tabs";
const MAX_TABS = 200;
const SHAREABLE_URL = /^(https?|ftp):/i;

async function faviconFor(url) {
  const favicon = await lazy.PlacesUtils.favicons
    .getFaviconForPage(lazy.PlacesUtils.toURI(url))
    .catch(() => null);
  return favicon?.uri.spec ?? "";
}

async function localTabs() {
  const tabs = lazy.BrowserWindowTracker.getOrderedWindows({ private: false })
    .flatMap(win => [...win.gBrowser.tabs])
    .map(tab => ({
      url: tab.linkedBrowser?.currentURI?.spec ?? "",
      title: tab.linkedBrowser?.contentTitle || tab.label || "",
      lastUsed: tab.lastAccessed || 0,
    }))
    .filter(tab => SHAREABLE_URL.test(tab.url))
    .sort((first, second) => second.lastUsed - first.lastUsed)
    .slice(0, MAX_TABS);
  for (const tab of tabs) {
    tab.icon = await faviconFor(tab.url);
  }
  return tabs;
}

export const TabsEngine = {
  name: COLLECTION,
  remoteDevices: [],

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    await collection.push([
      {
        id: SyncSettings.deviceId,
        data: {
          deviceName: SyncSettings.deviceName,
          updatedAt: Date.now(),
          tabs: await localTabs(),
        },
      },
    ]);
    const { records } = await collection.pull(0);
    this.remoteDevices = records
      .filter(({ id, data }) => id !== SyncSettings.deviceId && !data.deleted)
      .map(({ id, data }) => ({ id, ...data }))
      .sort((first, second) => second.updatedAt - first.updatedAt);
  },

  openRemoteTab(url) {
    if (!SHAREABLE_URL.test(url)) {
      return;
    }
    const win = lazy.BrowserWindowTracker.getTopWindow();
    lazy.URILoadingHelper.openTrustedLinkIn(win, url, "tab");
  },
};
