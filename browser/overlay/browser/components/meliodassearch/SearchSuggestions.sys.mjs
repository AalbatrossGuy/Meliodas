import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import { proposals } from "moz-src:///browser/components/meliodassearch/SearchLearner.sys.mjs";
import { SearchCounts } from "moz-src:///browser/components/meliodassearch/SearchCounts.sys.mjs";
import {
  SEARCH_TEXTS,
  searchText,
} from "moz-src:///browser/components/meliodassearch/SearchText.sys.mjs";
import { SiteRules } from "moz-src:///browser/components/meliodassearch/SiteRules.sys.mjs";
import { visitSignals } from "moz-src:///browser/components/meliodassearch/VisitSignals.sys.mjs";

const NOTIFICATION_ID = "meliodas-search-suggestion";
const DAY_MS = 24 * 60 * 60 * 1000;
const RECHECK_DAYS = 182;
const DECLINED_DAYS = 90;
const PAGES_KEPT_OPEN = 4;

function dueForRecheck() {
  const oldest = Date.now() - RECHECK_DAYS * DAY_MS;
  const rule = SiteRules.list().find(
    ({ site, level, decidedAt }) =>
      level === "lowered" &&
      decidedAt < oldest &&
      SearchCounts.mayAskAbout(site)
  );
  return rule ? { site: rule.site, level: "normal", reason: "recheck" } : null;
}

async function nextSuggestion(searchHost) {
  const recheck = dueForRecheck();
  if (recheck) {
    return recheck;
  }
  const signals = [
    ...SearchCounts.signals(),
    ...(await visitSignals(searchHost)),
  ];
  return proposals(signals).find(
    ({ site }) =>
      SiteRules.levelOf(site) === "normal" && SearchCounts.mayAskAbout(site)
  );
}

function button(id, site, callback, look = {}) {
  return {
    label: searchText(id),
    ...look,
    callback: () => {
      SearchCounts.setAnswered(site);
      callback();
      return false;
    },
  };
}

function buttonsFor({ site, level, reason }) {
  const accept = () => SiteRules.set(site, level);
  if (reason === "recheck") {
    return [
      button(
        "search-keep-lowered",
        site,
        () => SiteRules.set(site, "lowered"),
        { primary: true }
      ),
      button("search-stop-lowering", site, accept),
    ];
  }
  return [
    button(
      level === "raised" ? "search-raise" : "search-lower",
      site,
      accept,
      { primary: true }
    ),
    button("search-never", site, () => SearchCounts.mute(site), {
      isRare: true,
    }),
  ];
}

export async function suggest(browser, searchHost) {
  if (SearchCounts.askedToday) {
    return;
  }
  const suggestion = await nextSuggestion(searchHost);
  if (!suggestion || !browser.isConnected || SearchCounts.askedToday) {
    return;
  }
  SearchCounts.setAsked(suggestion.site);
  const box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
  const notification = await showNotice(box, {
    id: NOTIFICATION_ID,
    text: noticeText(SEARCH_TEXTS, "search-suggestion", {
      site: suggestion.site,
      reason: suggestion.reason,
    }),
    priority: box.PRIORITY_INFO_MEDIUM,
    buttons: buttonsFor(suggestion),
    eventCallback: event => {
      if (event === "dismissed") {
        SearchCounts.setAnswered(suggestion.site);
        SearchCounts.decline(suggestion.site, DECLINED_DAYS);
      }
    },
  });
  notification.persistence = PAGES_KEPT_OPEN;
}
