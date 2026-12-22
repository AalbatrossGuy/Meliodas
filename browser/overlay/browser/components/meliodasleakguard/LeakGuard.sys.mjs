import { FORM_ACTION_EVENTS } from "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  askAboutLeak:
    "moz-src:///browser/components/meliodasleakguard/LeakGuardBar.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  isAllowedService:
    "moz-src:///browser/components/meliodasleakguard/AllowedServices.sys.mjs",
  OutgoingMatcher:
    "moz-src:///browser/components/meliodasleakguard/LeakMatcher.sys.mjs",
  SiteExceptions:
    "moz-src:///browser/components/meliodasfixer/SiteExceptions.sys.mjs",
  siteOrigin: "moz-src:///browser/components/meliodasfixer/PageReload.sys.mjs",
  StoppedLeaks:
    "moz-src:///browser/components/meliodasleakguard/StoppedLeaks.sys.mjs",
  textsOfMessage:
    "moz-src:///browser/components/meliodasleakguard/OutgoingText.sys.mjs",
  textsOfRequest:
    "moz-src:///browser/components/meliodasleakguard/OutgoingText.sys.mjs",
  TypedValues:
    "moz-src:///browser/components/meliodasleakguard/TypedValues.sys.mjs",
});

const ACTOR_NAME = "LeakGuard";
const SCRAMBLED_PREF = "meliodas.leakGuard.blockScrambled";
const READABLE_PREF = "meliodas.leakGuard.blockReadable";
const WEBSOCKET_PREF = "meliodas.leakGuard.screenWebSockets";
const REQUEST_TOPIC = "http-on-before-connect";
const WEBSOCKET_TOPIC = "meliodas-websocket-message";
const PRIVATE_BROWSING_ENDED = "last-pb-context-exited";
const SITE_OF_PARTITION = /^\([^,]+,([^,)]+)/;
const SCRAMBLED_KINDS = ["email", "phone"];

const ACTOR_OPTIONS = {
  parent: {
    esModuleURI:
      "moz-src:///browser/components/meliodasleakguard/LeakGuardParent.sys.mjs",
  },
  child: {
    esModuleURI:
      "moz-src:///browser/components/meliodasleakguard/LeakGuardChild.sys.mjs",
    events: {
      input: { capture: true, wantUntrusted: true },
      ...FORM_ACTION_EVENTS,
    },
  },
  matches: ["http://*/*", "https://*/*"],
  allFrames: true,
  safeForUntrustedWebProcess: true,
};

function pageOf(loadInfo) {
  return {
    partitionKey: loadInfo.cookieJarSettings?.partitionKey ?? "",
    privateId: loadInfo.originAttributes.privateBrowsingId,
  };
}

function valuesGivenTo(company, typed) {
  const isKnownElsewhere = known =>
    typed.some(
      ({ value, frameSite }) => value === known && frameSite !== company
    );
  return typed
    .filter(
      ({ frameSite, isTyped, value }) =>
        frameSite === company && (isTyped || !isKnownElsewhere(value))
    )
    .map(({ value }) => value);
}

function browserFor(loadInfo, page) {
  const embedder = loadInfo.browsingContext?.top.embedderElement;
  if (embedder) {
    return embedder;
  }
  return lazy.BrowserWindowTracker.orderedWindows
    .flatMap(win => win.gBrowser?.browsers ?? [])
    .find(browser => {
      const { cookieJarSettings, documentPrincipal } =
        browser.browsingContext?.currentWindowGlobal ?? {};
      return (
        cookieJarSettings?.partitionKey === page.partitionKey &&
        documentPrincipal.privateBrowsingId === page.privateId
      );
    });
}

export const LeakGuard = {
  actorRegistered: false,

  init() {
    const defaults = Services.prefs.getDefaultBranch("");
    for (const pref of [SCRAMBLED_PREF, READABLE_PREF]) {
      defaults.setBoolPref(pref, true);
      Services.prefs.addObserver(pref, this);
    }
    Services.obs.addObserver(this, PRIVATE_BROWSING_ENDED);
    this.updateActor();
  },

  get blocksScrambled() {
    return Services.prefs.getBoolPref(SCRAMBLED_PREF);
  },

  get blocksReadable() {
    return Services.prefs.getBoolPref(READABLE_PREF);
  },

  updateActor() {
    const isEnabled = this.blocksScrambled || this.blocksReadable;
    if (isEnabled === this.actorRegistered) {
      return;
    }
    this.actorRegistered = isEnabled;
    if (isEnabled) {
      lazy.TypedValues.onWatchChange = isWatching =>
        this.watchRequests(isWatching);
      ChromeUtils.registerWindowActor(ACTOR_NAME, ACTOR_OPTIONS);
    } else {
      ChromeUtils.unregisterWindowActor(ACTOR_NAME);
      lazy.TypedValues.clear();
    }
  },

  watchRequests(isWatching) {
    const change = isWatching ? "addObserver" : "removeObserver";
    Services.obs[change](this, REQUEST_TOPIC);
    Services.obs[change](this, WEBSOCKET_TOPIC);
    Services.prefs
      .getDefaultBranch("")
      .setBoolPref(WEBSOCKET_PREF, isWatching);
  },

  observe(subject, topic) {
    switch (topic) {
      case REQUEST_TOPIC:
        this.screenRequest(subject);
        break;
      case WEBSOCKET_TOPIC:
        this.screenMessage(subject);
        break;
      case PRIVATE_BROWSING_ENDED:
        lazy.TypedValues.clearPrivate();
        break;
      default:
        this.updateActor();
    }
  },

  screenRequest(subject) {
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    const { loadInfo, URI } = channel;
    if (loadInfo.externalContentPolicyType === Ci.nsIContentPolicy.TYPE_DOCUMENT) {
      return;
    }
    if (this.stops(loadInfo, URI, () => lazy.textsOfRequest(channel))) {
      channel.cancel(Cr.NS_ERROR_ABORT);
    }
  },

  screenMessage(subject) {
    const message = subject.QueryInterface(Ci.nsIWritablePropertyBag2);
    const { loadInfo, URI } = message.getPropertyAsInterface(
      "channel",
      Ci.nsIWebSocketChannel
    );
    const readTexts = message.getPropertyAsBool("oversized")
      ? null
      : () => lazy.textsOfMessage(message.getPropertyAsACString("payload"));
    if (this.stops(loadInfo, URI, readTexts)) {
      message.setPropertyAsBool("refused", true);
    }
  },

  stops(loadInfo, uri, readTexts) {
    const page = pageOf(loadInfo);
    const company = Services.eTLD.getSchemelessSite(uri);
    const [, site] = SITE_OF_PARTITION.exec(page.partitionKey) ?? [];
    const typed = lazy.TypedValues.entries(page);
    const givenToCompany = valuesGivenTo(company, typed);
    const entries = typed.filter(({ value }) => !givenToCompany.includes(value));
    if (company === site || !entries.length || this.isException(site, company, page)) {
      return false;
    }
    const leak = readTexts
      ? this.findLeak(entries, uri, readTexts())
      : this.unreadLeak(entries);
    if (!leak) {
      return false;
    }
    this.report(browserFor(loadInfo, page), { ...leak, company });
    return true;
  },

  isException(site, company, { privateId }) {
    return lazy.SiteExceptions.allowsLeak(site, company, privateId > 0);
  },

  unreadLeak(entries) {
    const tracked = entries.find(
      ({ kind, submitted }) => !submitted || kind !== "password"
    );
    return tracked ? { kind: tracked.kind, scrambled: false } : null;
  },

  findLeak(entries, uri, texts) {
    const matcher = new lazy.OutgoingMatcher(texts);
    const readable = this.blocksReadable
      ? entries.find(entry => this.isReadableLeak(entry, uri, matcher))
      : null;
    if (readable) {
      return { kind: readable.kind, scrambled: false };
    }
    const scrambled = this.blocksScrambled
      ? entries.find(
          entry =>
            SCRAMBLED_KINDS.includes(entry.kind) && matcher.hasHash(entry)
        )
      : null;
    return scrambled ? { kind: scrambled.kind, scrambled: true } : null;
  },

  isReadableLeak(entry, uri, matcher) {
    const { kind, submitted } = entry;
    if ((submitted && kind !== "card") || lazy.isAllowedService(uri, kind)) {
      return false;
    }
    return (
      matcher.hasReadable(entry) ||
      (!SCRAMBLED_KINDS.includes(kind) && matcher.hasHash(entry))
    );
  },

  report(browser, leak) {
    if (!browser) {
      return;
    }
    lazy.StoppedLeaks.add(browser, leak);
    if (!leak.scrambled) {
      lazy
        .askAboutLeak(browser, leak, () => this.allow(browser, leak.company))
        .catch(console.error);
    }
  },

  allow(browser, company) {
    const origin = lazy.siteOrigin(browser.currentURI);
    const isPrivate =
      browser.browsingContext.originAttributes.privateBrowsingId > 0;
    const fixes = [{ origin, kind: "leak", value: company }];
    const saving = isPrivate
      ? lazy.SiteExceptions.addForSession(fixes)
      : lazy.SiteExceptions.add(fixes);
    saving.catch(console.error);
  },
};
