import { findCulprits } from "moz-src:///browser/components/meliodasfixer/CulpritSearch.sys.mjs";
import { HawkControl } from "moz-src:///browser/components/meliodasfixer/HawkControl.sys.mjs";
import {
  hasRegistrableDomain,
  isFormResult,
  reloadWithoutCache,
  siteOrigin,
} from "moz-src:///browser/components/meliodasfixer/PageReload.sys.mjs";
import { ProtectionLog } from "moz-src:///browser/components/meliodasfixer/ProtectionLog.sys.mjs";
import { SiteExceptions } from "moz-src:///browser/components/meliodasfixer/SiteExceptions.sys.mjs";
import {
  EVERYTHING,
  FINGERPRINTING_PARTS,
  fixKey,
} from "moz-src:///browser/components/meliodasfixer/SiteFix.sys.mjs";
import { SiteFixerBar } from "moz-src:///browser/components/meliodasfixer/SiteFixerBar.sys.mjs";
import {
  describeFix,
  siteFixerNotice,
  siteFixerText,
} from "moz-src:///browser/components/meliodasfixer/SiteFixerText.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const LATE_REQUESTS_MS = 1500;
const HAWK_GROUPS = ["hiding", "script"];
const STOP = { id: "stop" };
const STOP_CHECKING = { ...STOP, textId: "stop-checking", isRare: true };
const NEEDS_CARE = new Set(["site-fixer-logger-open", "site-fixer-form-result"]);
const VERDICTS = [
  { id: "works", primary: true },
  { id: "broken" },
  { id: "unsure", isRare: true },
  STOP_CHECKING,
];

class SessionStopped extends Error {}

function keyOf(fixes) {
  return fixes.map(fixKey).sort().join("\n");
}

class FixingSession {
  constructor(tab) {
    this.tab = tab;
    this.browser = tab.linkedBrowser;
    this.origin = siteOrigin(this.browser.currentURI);
    this.isPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(this.browser);
    this.testsFingerprinting = hasRegistrableDomain(this.browser.currentURI);
    this.checks = 0;
    this.verdicts = new Map();
    this.loadedKey = null;
    this.stopped = Promise.withResolvers();
    this.stopped.promise.catch(() => {});
    this.bar = new SiteFixerBar(this.browser, () => this.stop());
    this.changesPage = false;
  }

  stop() {
    this.stopped.reject(new SessionStopped());
  }

  isOnSite() {
    return siteOrigin(this.browser.currentURI) === this.origin;
  }

  untilStopped(work) {
    return Promise.race([work, this.stopped.promise]);
  }

  fix(kind, value = EVERYTHING) {
    return { origin: this.origin, kind, value };
  }

  async say(messageId, details, choices) {
    const text = {
      ...siteFixerNotice(messageId, details),
      tone: NEEDS_CARE.has(messageId) ? "warning" : "info",
    };
    const choice = await this.untilStopped(this.bar.show(text, choices));
    if (choice === STOP.id) {
      throw new SessionStopped();
    }
    return choice;
  }

  announce(messageId, details) {
    this.say(messageId, details, [STOP]).catch(() => this.stop());
  }

  async run() {
    const hawk = await HawkControl.status(`${this.origin}/`);
    const testsHawk = hawk.supported && !hawk.trusted;
    this.canOnlyTurnHawkOff =
      !hawk.supported && hawk.canTrust && !this.isPrivate;
    if (testsHawk && (await HawkControl.readLog(this.tab)).busy) {
      await this.say("site-fixer-logger-open", {}, []);
      return;
    }
    this.log = new ProtectionLog(this.tab, this.origin, testsHawk);
    this.changesPage = true;
    this.announce("site-fixer-preparing");
    await this.reload([]);
    await this.untilStopped(
      new Promise(resolve => lazy.setTimeout(resolve, LATE_REQUESTS_MS))
    );
    await this.untilStopped(this.log.collect());

    const groups = this.groups(testsHawk);
    if (!(await this.worksWithout(groups))) {
      await this.finishUnfixed();
      return;
    }
    const culprits = await findCulprits(
      () => groups,
      fixes => this.worksWithout(fixes)
    );
    const fixes = await this.narrow(culprits ?? groups);
    if (!(await this.isConfirmed(fixes))) {
      await this.finishUnfixed();
      return;
    }
    await this.offer(fixes);
  }

  groups(testsHawk) {
    const kinds = [
      "request",
      ...(testsHawk ? HAWK_GROUPS : []),
      ...(this.testsFingerprinting ? ["fingerprinting"] : []),
      "cookies",
      ...(this.log.leaks.size ? ["leak"] : []),
      ...(testsHawk ? ["hawk"] : []),
    ];
    return kinds.map(kind => this.fix(kind));
  }

  partsOf({ kind }) {
    switch (kind) {
      case "request":
        return [...this.log.requests.values()];
      case "script":
        return [...this.log.scripts.values()];
      case "leak":
        return [...this.log.leaks.values()];
      case "hiding":
        return ["generic", "specific"].map(value => this.fix(kind, value));
      case "fingerprinting":
        return Object.keys(FINGERPRINTING_PARTS).map(value =>
          this.fix(kind, value)
        );
      default:
        return [];
    }
  }

  async narrow(groups) {
    let settled = groups;
    for (const group of groups) {
      const others = settled.filter(fix => fix !== group);
      const parts = await findCulprits(
        () => this.partsOf(group),
        fixes => this.worksWithout([...others, ...fixes])
      );
      settled = parts ? [...others, ...parts] : settled;
    }
    return settled;
  }

  async worksWithout(fixes) {
    const key = keyOf(fixes);
    if (!this.verdicts.has(key)) {
      this.verdicts.set(key, await this.askUntilSure(fixes));
    }
    return this.verdicts.get(key);
  }

  async isConfirmed(fixes) {
    return this.loadedKey === keyOf(fixes) || this.askUntilSure(fixes);
  }

  async askUntilSure(fixes) {
    this.checks++;
    let verdict = "unsure";
    while (verdict === "unsure") {
      this.announce("site-fixer-reloading", { check: this.checks });
      await this.reload(fixes);
      verdict = await this.say(
        "site-fixer-question",
        { check: this.checks },
        VERDICTS
      );
      await this.untilStopped(this.log.collect());
    }
    return verdict === "works";
  }

  async reload(fixes) {
    if (isFormResult(this.browser)) {
      await this.say("site-fixer-form-result", {}, []);
      throw new SessionStopped();
    }
    await this.untilStopped(this.log.collect());
    const filtersRebuilt = await this.untilStopped(
      SiteExceptions.setTest(fixes)
    );
    if (filtersRebuilt || this.log.pageScriptsReset) {
      this.log.pageScriptsReset = false;
      await this.untilStopped(reloadWithoutCache(this.browser));
    }
    await this.untilStopped(reloadWithoutCache(this.browser));
    this.loadedKey = keyOf(fixes);
  }

  refreshPage() {
    if (
      this.tab.isConnected &&
      this.isOnSite() &&
      !isFormResult(this.browser)
    ) {
      this.browser.reload();
    }
  }

  async finishUnfixed() {
    await SiteExceptions.setTest([]);
    this.refreshPage();
    this.changesPage = false;
    if (!this.canOnlyTurnHawkOff) {
      const messageId = this.testsFingerprinting
        ? "site-fixer-not-the-cause"
        : "site-fixer-fingerprinting-untested";
      await this.say(messageId, {}, []);
      return;
    }
    const choice = await this.say("site-fixer-hawk-untested", {}, [
      { id: "hawk-off", primary: true },
    ]);
    if (choice === "hawk-off") {
      await SiteExceptions.save([this.fix("hawk")]);
      this.refreshPage();
    }
  }

  async withListName({ rawFilter, ...fix }) {
    const [listName] = rawFilter ? await HawkControl.listNames(rawFilter) : [];
    return listName ? { ...fix, listName } : fix;
  }

  async offer(culprits) {
    const fixes = await Promise.all(
      culprits.map(fix => this.withListName(fix))
    );
    const choice = await this.say(
      this.isPrivate ? "site-fixer-found-private" : "site-fixer-found",
      {
        site: new URL(this.origin).hostname,
        causes: new Intl.ListFormat().format(fixes.map(describeFix)),
      },
      [{ id: "keep", primary: true }, { id: "undo" }]
    );
    if (choice !== "keep") {
      return;
    }
    this.changesPage = false;
    if (this.isPrivate) {
      await SiteExceptions.keepForSession(fixes);
    } else {
      await SiteExceptions.save(fixes);
    }
  }

  async cleanUp() {
    this.bar.close();
    await SiteExceptions.setTest([]);
    if (this.log?.usesHawk) {
      await HawkControl.closeLog();
    }
    if (this.changesPage) {
      this.refreshPage();
    }
  }
}

export const SiteFixer = {
  session: null,

  canStart(browser) {
    return Boolean(siteOrigin(browser.currentURI));
  },

  attachPanelItem(item, hidePanel) {
    const { gBrowser } = item.documentGlobal;
    const panel = item.closest("panel");
    item.setAttribute("label", siteFixerText("site-fixer-menu-item"));
    item.addEventListener("command", () => {
      hidePanel();
      this.start(gBrowser.selectedTab);
    });
    const refresh = () => {
      item.hidden = !this.canStart(gBrowser.selectedBrowser);
    };
    panel.addEventListener("popupshowing", refresh);
    refresh();
  },

  async start(tab) {
    if (this.session) {
      const { tab: activeTab } = this.session;
      activeTab.documentGlobal.gBrowser.selectedTab = activeTab;
      activeTab.documentGlobal.focus();
      return;
    }
    const session = new FixingSession(tab);
    this.session = session;
    const win = tab.documentGlobal;
    const stopOnClose = ({ type, target }) => {
      if (type === "unload" || target === tab) {
        session.stop();
      }
    };
    const stopOnLeave = {
      onLocationChange(browser, progress) {
        if (
          browser === session.browser &&
          progress.isTopLevel &&
          !session.isOnSite()
        ) {
          session.stop();
        }
      },
    };
    win.gBrowser.addTabsProgressListener(stopOnLeave);
    tab.addEventListener("TabClose", stopOnClose);
    win.addEventListener("unload", stopOnClose, { once: true });
    try {
      await session.run();
    } catch (error) {
      if (!(error instanceof SessionStopped)) {
        console.error("Site fixer stopped unexpectedly", error);
      }
    } finally {
      win.gBrowser?.removeTabsProgressListener(stopOnLeave);
      tab.removeEventListener("TabClose", stopOnClose);
      win.removeEventListener("unload", stopOnClose);
      await session.cleanUp().catch(console.error);
      this.session = null;
    }
  },
};
