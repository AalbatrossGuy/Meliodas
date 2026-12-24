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

function publishedMark(tabs) {
  return JSON.stringify([SyncSettings.deviceName, tabs.map(({ url }) => url)]);
}

export const TabsEngine = {
  name: COLLECTION,
  collections: [COLLECTION],
  remoteDevices: [],
  devicesById: new Map(),
  cursor: 0,
  lastPublished: "",

  get localCount() {
    return localTabs().length;
  },

  hasPending() {
    return publishedMark(localTabs()) !== this.lastPublished;
  },

  forget() {
    this.lastPublished = "";
    this.cursor = 0;
    this.devicesById.clear();
    this.remoteDevices = [];
  },

  async publish(collection) {
    const tabs = localTabs();
    const mark = publishedMark(tabs);
    if (mark === this.lastPublished) {
      return;
    }
    const fields = {
      deviceName: SyncSettings.deviceName,
      updatedAt: Date.now(),
      tabs,
    };
    await collection.push([{ id: SyncSettings.deviceId, fields }]);
    this.lastPublished = mark;
  },

  keep({ id, cursor, fields }) {
    if (id === SyncSettings.deviceId || fields.deleted) {
      this.devicesById.delete(id);
      return;
    }
    this.devicesById.set(id, { id, changedAt: cursor, ...fields });
  },

  async sync(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    await this.publish(collection);
    const { records, cursor } = await collection.pull(this.cursor);
    records.forEach(record => this.keep(record));
    await collection.keepVersions();
    this.cursor = cursor;
    this.remoteDevices = [...this.devicesById.values()].sort(
      (first, second) => second.changedAt - first.changedAt
    );
  },

  async retract(rootKey) {
    const collection = await SyncedCollection.open(rootKey, COLLECTION);
    await collection.push([
      { id: SyncSettings.deviceId, fields: { deleted: true } },
    ]);
    this.forget();
  },

  openRemoteTab(url) {
    if (!SHAREABLE_URL.test(url)) {
      return;
    }
    const win = lazy.BrowserWindowTracker.getTopWindow();
    lazy.URILoadingHelper.openTrustedLinkIn(win, url, "tab");
  },
};
