import { SearchCounts } from "moz-src:///browser/components/meliodassearch/SearchCounts.sys.mjs";
import {
  SEARCH_RULES_CHANGED,
  SiteRules,
} from "moz-src:///browser/components/meliodassearch/SiteRules.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  attachSearchMenu:
    "moz-src:///browser/components/meliodassearch/SearchMenu.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  showOwnEnginesOnce:
    "moz-src:///browser/components/meliodassearch/OwnEngines.sys.mjs",
  suggest:
    "moz-src:///browser/components/meliodassearch/SearchSuggestions.sys.mjs",
});

const ACTOR_NAME = "SearchResults";
const SUGGEST_PREF = "meliodas.search.suggest";
const ENGINE_TOPIC = "browser-search-engine-modified";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const FORGET_SITE_TOPIC = "meliodas-forget-site";
const SUGGEST_DELAY_MS = 2000;
const SUGGEST_INTERVAL_MS = 60 * 60 * 1000;
const LOW_POSITION = 3;
const MAX_SKIPPED_SITES = 20;
const MAX_COUNTED_SKIPS = 5000;
const SITE = /^[a-z0-9._-]{1,253}$/;

function isSite(name) {
  return typeof name === "string" && SITE.test(name) && name !== "__proto__";
}
const ROOT = "moz-src:///browser/components/meliodassearch/";

function searchUri() {
  return lazy.SearchService.defaultEngine?.getSubmission("search")?.uri ?? null;
}

export const SearchTuning = {
  searchHost: "",
  suggestedAt: 0,
  countedSkips: new Set(),

  init() {
    Services.prefs.getDefaultBranch("").setBoolPref(SUGGEST_PREF, true);
    Services.obs.addObserver(this, ENGINE_TOPIC);
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    Services.obs.addObserver(this, FORGET_SITE_TOPIC);
    Services.obs.addObserver(this, SEARCH_RULES_CHANGED);
    PlacesObservers.addListener(["history-cleared", "page-removed"], events => {
      if (events.some(event => this.removesSearch(event))) {
        this.countedSkips.clear();
        SearchCounts.init()
          .then(() => SearchCounts.forgetLearned())
          .catch(console.error);
      }
    });
    Promise.all([
      SiteRules.init(),
      SearchCounts.init(),
      lazy.showOwnEnginesOnce(lazy.SearchService),
    ]).catch(console.error);
  },

  observe(subject, topic, message) {
    switch (topic) {
      case WINDOW_READY_TOPIC:
        lazy.attachSearchMenu(subject, browser => this.isSearchPage(browser));
        this.updateSearchHost().catch(console.error);
        break;
      case ENGINE_TOPIC:
        if (message === "engine-default") {
          this.updateSearchHost().catch(console.error);
        }
        break;
      case FORGET_SITE_TOPIC:
        this.forgetSite(message).catch(console.error);
        break;
      case SEARCH_RULES_CHANGED:
        this.updateOpenPages();
        break;
    }
  },

  removesSearch({ type, url, reason }) {
    if (type === "history-cleared") {
      return true;
    }
    const isExpiry = reason === PlacesVisitRemoved.REASON_EXPIRED;
    return !isExpiry && URL.parse(url)?.hostname === this.searchHost;
  },

  async forgetSite(site) {
    await Promise.all([SiteRules.init(), SearchCounts.init()]);
    SearchCounts.forgetSite(site);
    if (SiteRules.levelOf(site) !== "normal") {
      SiteRules.set(site, "normal");
    }
  },

  async updateSearchHost() {
    await lazy.SearchService.init();
    const uri = searchUri();
    const host = uri?.asciiHost ?? "";
    if (host === this.searchHost) {
      return;
    }
    if (this.searchHost) {
      ChromeUtils.unregisterWindowActor(ACTOR_NAME);
    }
    this.searchHost = host;
    if (host) {
      ChromeUtils.registerWindowActor(ACTOR_NAME, {
        parent: { esModuleURI: `${ROOT}SearchResultsParent.sys.mjs` },
        child: {
          esModuleURI: `${ROOT}SearchResultsChild.sys.mjs`,
          events: {
            DOMContentLoaded: {},
            pageshow: { createActor: false },
            click: { capture: true, createActor: false },
            auxclick: { capture: true, createActor: false },
          },
        },
        matches: [`${uri.scheme}://${host}/*`],
        safeForUntrustedWebProcess: true,
      });
    }
  },

  isSearchPage({ currentURI }) {
    return (
      Boolean(this.searchHost) &&
      /^https?$/.test(currentURI.scheme) &&
      currentURI.asciiHost === this.searchHost
    );
  },

  async opened(browser, isPrivate) {
    await Promise.all([SiteRules.init(), SearchCounts.init()]);
    const isDue = Date.now() - this.suggestedAt > SUGGEST_INTERVAL_MS;
    if (!isPrivate && isDue && Services.prefs.getBoolPref(SUGGEST_PREF)) {
      this.suggestedAt = Date.now();
      lazy.setTimeout(
        () => lazy.suggest(browser, this.searchHost).catch(console.error),
        SUGGEST_DELAY_MS
      );
    }
    return SiteRules.levels();
  },

  clicked({ site, position, skipped }, address) {
    if (!isSite(site) || !Array.isArray(skipped)) {
      return;
    }
    if (this.countedSkips.size > MAX_COUNTED_SKIPS) {
      this.countedSkips.clear();
    }
    const skippedSites = skipped.filter(isSite).slice(0, MAX_SKIPPED_SITES);
    for (const skippedSite of skippedSites) {
      const key = `${address} ${skippedSite}`;
      if (!this.countedSkips.has(key)) {
        this.countedSkips.add(key);
        SearchCounts.add(skippedSite, "skip");
      }
    }
    if (position >= LOW_POSITION) {
      SearchCounts.add(site, "reach");
    }
  },

  updateOpenPages() {
    const levels = SiteRules.levels();
    const pages = lazy.BrowserWindowTracker.orderedWindows
      .flatMap(win => win.gBrowser?.browsers ?? [])
      .filter(browser => this.isSearchPage(browser))
      .map(browser => browser.browsingContext?.currentWindowGlobal);
    for (const page of pages.filter(Boolean)) {
      page.getActor(ACTOR_NAME).sendAsyncMessage("Search:Levels", levels);
    }
  },
};
