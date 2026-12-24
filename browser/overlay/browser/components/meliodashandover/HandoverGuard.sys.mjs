import {
  firstUseOf,
  isTrustedSite,
} from "moz-src:///browser/components/meliodashandover/FirstUse.sys.mjs";
import { HandoverBar } from "moz-src:///browser/components/meliodashandover/HandoverBar.sys.mjs";
import { RegistryLookup } from "moz-src:///browser/components/meliodashandover/RegistryLookup.sys.mjs";
import { SiteTrust } from "moz-src:///browser/components/meliodashandover/SiteTrust.sys.mjs";
import { TrustPause } from "moz-src:///browser/components/meliodashandover/TrustPause.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Accounts: "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ENABLED_PREF = "meliodas.handover.enabled";
const REQUEST_TOPIC = "http-on-modify-request";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const FORGET_SITE_TOPIC = "meliodas-forget-site";
const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 30 * DAY_MS;
const EARLY_CHECK_MS = 14 * DAY_MS;
const LONGEST_WAIT_MS = 2000;
const LONGEST_START_WAIT_MS = 1000;
const { TYPE_DOCUMENT } = Ci.nsIContentPolicy;
const { LOCATION_CHANGE_ERROR_PAGE } = Ci.nsIWebProgressListener;

function siteOf(uri) {
  return /^https?$/.test(uri.scheme) ? Services.eTLD.getSchemelessSite(uri) : "";
}

function timeLimit(limitMs = LONGEST_WAIT_MS) {
  const { promise, resolve } = Promise.withResolvers();
  lazy.setTimeout(resolve, limitMs);
  return promise;
}

function changedHands(record, registeredAt, firstUse) {
  const isAccepted =
    record.choice === "trusted" && registeredAt <= record.registeredAt + DAY_MS;
  return firstUse > 0 && registeredAt > firstUse + DAY_MS && !isAccepted;
}

function reopen({ loadInfo, URI }) {
  const browser = loadInfo.targetBrowsingContext?.top.embedderElement;
  browser?.loadURI(URI, {
    triggeringPrincipal: loadInfo.triggeringPrincipal,
  });
}

export const HandoverGuard = {
  pendingChecks: new Map(),
  slowSites: new Set(),

  init() {
    Services.prefs.getDefaultBranch("").setBoolPref(ENABLED_PREF, true);
    Services.prefs.addObserver(ENABLED_PREF, this);
    Services.obs.addObserver(this, REQUEST_TOPIC);
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    Services.obs.addObserver(this, FORGET_SITE_TOPIC);
    this.ready().catch(console.error);
  },

  ready() {
    return Promise.all([
      RegistryLookup.init(),
      SiteTrust.init(),
      lazy.Accounts.init(),
    ]);
  },

  get isEnabled() {
    return Services.prefs.getBoolPref(ENABLED_PREF);
  },

  observe(subject, topic, message) {
    switch (topic) {
      case REQUEST_TOPIC:
        this.pageRequested(subject);
        break;
      case WINDOW_READY_TOPIC:
        subject.gBrowser.addTabsProgressListener(this);
        break;
      case FORGET_SITE_TOPIC:
        this.forgetSite(message).catch(console.error);
        break;
      default:
        this.toggled().catch(console.error);
    }
  },

  async toggled() {
    await this.ready();
    if (!this.isEnabled) {
      for (const { site } of SiteTrust.paused()) {
        TrustPause.resume(site);
        SiteTrust.update(site, { nextCheckAt: 0 });
      }
    }
  },

  async forgetSite(site) {
    await this.ready();
    TrustPause.forget(site);
  },

  isDue(site, maxAgeMs = CHECK_INTERVAL_MS) {
    if (!site || !this.isEnabled || !SiteTrust.isReady) {
      return false;
    }
    const { checkedAt = 0, nextCheckAt = 0 } = SiteTrust.get(site);
    const isOld = Date.now() >= Math.min(nextCheckAt, checkedAt + maxAgeMs);
    return isOld && RegistryLookup.serverFor(site) !== "" && isTrustedSite(site);
  },

  pageRequested(subject) {
    if (!(subject instanceof Ci.nsIIdentChannel) || !subject.isDocument) {
      return;
    }
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    const { externalContentPolicyType, originAttributes } = channel.loadInfo;
    if (
      externalContentPolicyType !== TYPE_DOCUMENT ||
      originAttributes.privateBrowsingId
    ) {
      return;
    }
    const site = siteOf(channel.URI);
    if (site && this.isEnabled && !SiteTrust.isReady) {
      channel.suspend();
      this.releaseWhenLoaded(channel, site).catch(console.error);
    } else if (this.isDue(site) && !this.slowSites.has(site)) {
      channel.suspend();
      this.releaseWhenChecked(channel, site).catch(console.error);
    }
  },

  async releaseWhenLoaded(channel, site) {
    const loading = this.ready().catch(() => null);
    await Promise.race([loading, timeLimit(LONGEST_START_WAIT_MS)]);
    if (this.isDue(site) && !this.slowSites.has(site)) {
      await this.releaseWhenChecked(channel, site);
    } else {
      channel.resume();
    }
  },

  async releaseWhenChecked(channel, site) {
    const wasPaused = SiteTrust.get(site).isPaused;
    let shouldReopen = false;
    try {
      await Promise.race([this.check(site), timeLimit()]);
      if (this.pendingChecks.has(site)) {
        this.slowSites.add(site);
      }
      const isStillWanted = !channel.canceled;
      const isNewlyPaused = !wasPaused && SiteTrust.get(site).isPaused;
      shouldReopen = isStillWanted && isNewlyPaused;
      if (shouldReopen) {
        channel.cancel(Cr.NS_BINDING_ABORTED);
      }
    } finally {
      channel.resume();
    }
    if (shouldReopen) {
      reopen(channel);
    }
  },

  check(site) {
    const pending = this.pendingChecks.get(site);
    if (pending) {
      return pending;
    }
    const checking = this.lookUp(site)
      .catch(console.error)
      .finally(() => {
        this.pendingChecks.delete(site);
        this.slowSites.delete(site);
      });
    this.pendingChecks.set(site, checking);
    return checking;
  },

  async registrationOf(site) {
    try {
      return await RegistryLookup.find(site);
    } catch (error) {
      console.error("Registration date lookup failed", error);
      return null;
    }
  },

  async lookUp(site) {
    const now = Date.now();
    const registration = await this.registrationOf(site);
    if (!registration) {
      SiteTrust.update(site, {
        checkedAt: now,
        nextCheckAt: now + DAY_MS,
      });
      return;
    }
    const { registeredAt, isEnding } = registration;
    const record = SiteTrust.get(site);
    const dates = [await firstUseOf(site), record.firstCheckedAt ?? 0];
    const firstUse = Math.min(...dates.filter(Boolean));
    const isChanged = changedHands(record, registeredAt, firstUse);
    SiteTrust.update(site, {
      registeredAt: registeredAt || record.registeredAt || 0,
      isEnding,
      checkedAt: now,
      firstCheckedAt: record.firstCheckedAt ?? now,
      nextCheckAt: now + CHECK_INTERVAL_MS,
    });
    if (isChanged && !record.isPaused) {
      SiteTrust.update(site, { choice: "", isUnsynced: false });
      TrustPause.pause(site);
    }
  },

  onLocationChange(browser, webProgress, request, uri, flags) {
    if (webProgress.isTopLevel) {
      const hasFailed = Boolean(flags & LOCATION_CHANGE_ERROR_PAGE);
      this.pageShown(browser, siteOf(uri), hasFailed).catch(console.error);
    }
  },

  async pageShown(browser, site, hasFailed) {
    if (!site || !this.isEnabled) {
      HandoverBar.hide(browser);
      return;
    }
    await this.ready();
    const wasPaused = SiteTrust.get(site).isPaused;
    const isPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(browser);
    const maxAgeMs = hasFailed ? DAY_MS : EARLY_CHECK_MS;
    const isWaiting = this.pendingChecks.has(site);
    if (!isPrivate && (isWaiting || this.isDue(site, maxAgeMs))) {
      await this.check(site);
    }
    if (!browser.isConnected || siteOf(browser.currentURI) !== site) {
      return;
    }
    if (!wasPaused && SiteTrust.get(site).isPaused) {
      browser.reload();
      return;
    }
    await this.updateBar(browser, site);
  },

  async updateBar(browser, site) {
    const record = SiteTrust.get(site);
    if (record.isPaused && !record.isAcknowledged) {
      await HandoverBar.showPaused(browser, record, {
        keep: () => this.keepPaused(site),
        trust: () => this.trust(site, browser),
        clear: () => this.clearData(site, browser).catch(console.error),
      });
      return;
    }
    HandoverBar.hide(browser);
    if (record.isEnding && !record.isEndingNoted) {
      SiteTrust.update(site, { isEndingNoted: true });
      await HandoverBar.showEnding(browser, site);
    }
  },

  keepPaused(site) {
    SiteTrust.update(site, { isAcknowledged: true });
    SiteTrust.choose(site, "paused");
  },

  trust(site, browser = null) {
    TrustPause.resume(site);
    SiteTrust.choose(site, "trusted");
    browser?.reload();
  },

  async clearData(site, browser) {
    await TrustPause.clearData(site);
    SiteTrust.choose(site, "paused");
    browser.reload();
  },

  applyChoices(incoming) {
    for (const choice of SiteTrust.newerChoices(incoming)) {
      SiteTrust.acceptChoice(choice);
      if (choice.choice === "trusted") {
        TrustPause.resume(choice.site);
      } else if (this.isEnabled) {
        TrustPause.pause(choice.site);
        SiteTrust.update(choice.site, { isAcknowledged: true });
      }
    }
  },
};
