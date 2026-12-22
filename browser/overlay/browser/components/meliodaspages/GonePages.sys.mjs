import {
  addressKey,
  cleanAddress,
  isFrontPage,
  isPublicHost,
  isWebAddress,
} from "moz-src:///browser/components/meliodaspages/PageAddress.sys.mjs";
import { PageBars } from "moz-src:///browser/components/meliodaspages/PageBars.sys.mjs";
import { PageStore } from "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const GONE_STATUSES = [404, 410];
const ARCHIVE_HOST = "web.archive.org";
const ANSWER_TOPICS = [
  "http-on-examine-response",
  "http-on-examine-cached-response",
  "http-on-examine-merged-response",
];
const FINISHED_TOPIC = "http-on-stop-request";
const MAX_WAITING_ANSWERS = 200;
const { TYPE_DOCUMENT } = Ci.nsIContentPolicy;
const { LOCATION_CHANGE_SAME_DOCUMENT } = Ci.nsIWebProgressListener;

function isOnline() {
  const { promise, resolve } = Promise.withResolvers();
  const listener = {
    QueryInterface: ChromeUtils.generateQI(["nsIDNSListener"]),
    onLookupComplete: (request, record, status) =>
      resolve(Components.isSuccessCode(status)),
  };
  try {
    Services.dns.asyncResolve(
      ARCHIVE_HOST,
      Ci.nsIDNSService.RESOLVE_TYPE_DEFAULT,
      0,
      null,
      listener,
      Services.tm.mainThread,
      {}
    );
  } catch {
    resolve(false);
  }
  return promise;
}

function pageTab({ loadInfo }) {
  return loadInfo.externalContentPolicyType === TYPE_DOCUMENT
    ? loadInfo.targetBrowsingContext
    : null;
}

export const GonePages = {
  answers: new Map(),

  init() {
    for (const topic of [...ANSWER_TOPICS, FINISHED_TOPIC]) {
      Services.obs.addObserver(this, topic);
    }
  },

  observe(subject, topic) {
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    const tab = pageTab(channel);
    const isMissing = channel.status === Cr.NS_ERROR_UNKNOWN_HOST;
    if (!tab || (topic === FINISHED_TOPIC && !isMissing)) {
      return;
    }
    if (this.answers.size >= MAX_WAITING_ANSWERS) {
      this.answers.delete(this.answers.keys().next().value);
    }
    this.answers.set(tab.browserId, {
      isMissing,
      status: isMissing ? 0 : channel.responseStatus,
      requested: channel.originalURI,
      arrived: channel.URI,
    });
  },

  watch(win) {
    win.gBrowser.addTabsProgressListener(this);
  },

  onLocationChange(browser, webProgress, request, uri, flags) {
    if (!webProgress.isTopLevel || flags & LOCATION_CHANGE_SAME_DOCUMENT) {
      return;
    }
    PageBars.close(browser);
    const answer = this.answers.get(browser.browserId);
    this.answers.delete(browser.browserId);
    if (answer && isWebAddress(uri) && answer.arrived.equalsExceptRef(uri)) {
      this.check(browser, answer).catch(console.error);
    }
  },

  async check(browser, { isMissing, status, requested, arrived }) {
    const isGone = GONE_STATUSES.includes(status);
    if (isGone || (isMissing && (await this.lostKnownPage(requested)))) {
      await this.offer(browser, requested, arrived);
      return;
    }
    if (isFrontPage(arrived) && !isFrontPage(requested)) {
      const copy = await PageStore.latestCopy(addressKey(requested));
      if (copy && browser.currentURI.equalsExceptRef(arrived)) {
        await PageBars.showGoneWithCopy(browser, copy);
      }
    }
  },

  async lostKnownPage(uri) {
    const isKnown =
      (await PageStore.latestCopy(addressKey(uri))) ||
      (await lazy.PlacesUtils.history.hasVisits(uri));
    return Boolean(isKnown) && isOnline();
  },

  async offer(browser, requested, arrived) {
    const copy =
      (await PageStore.latestCopy(addressKey(requested))) ??
      (await PageStore.latestCopy(addressKey(arrived)));
    if (!browser.isConnected || !browser.currentURI.equalsExceptRef(arrived)) {
      return;
    }
    if (copy) {
      await PageBars.showGoneWithCopy(browser, copy);
    } else if (isPublicHost(requested) && requested.host !== ARCHIVE_HOST) {
      await PageBars.showGone(browser, cleanAddress(requested));
    }
  },
};
