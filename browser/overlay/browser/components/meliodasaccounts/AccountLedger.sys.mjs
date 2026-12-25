import { FORM_ACTION_EVENTS } from "moz-src:///browser/components/meliodasleakguard/FormActions.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Accounts: "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs",
  lastVisitsOf:
    "moz-src:///browser/components/meliodasaccounts/SiteVisits.sys.mjs",
  ProviderSignIns:
    "moz-src:///browser/components/meliodasaccounts/ProviderSignIns.sys.mjs",
  SignInAttempts:
    "moz-src:///browser/components/meliodasaccounts/SignInAttempts.sys.mjs",
});

const ROOT = "moz-src:///browser/components/meliodasaccounts/";
const ENABLED_PREF = "meliodas.accounts.enabled";
const UNUSED_MONTHS_PREF = "meliodas.accounts.unusedMonths";
const DEFAULT_UNUSED_MONTHS = 12;
const DOCUMENT_TOPIC = "http-on-modify-request";
const FORGET_SITE_TOPIC = "meliodas-forget-site";
const DAILY_TOPIC = "idle-daily";
const { TYPE_DOCUMENT } = Ci.nsIContentPolicy;

const SIGN_IN_ACTOR = {
  parent: { esModuleURI: `${ROOT}SignInParent.sys.mjs` },
  child: {
    esModuleURI: `${ROOT}SignInChild.sys.mjs`,
    events: { input: { capture: true }, ...FORM_ACTION_EVENTS },
  },
  matches: ["http://*/*", "https://*/*"],
  allFrames: true,
  safeForUntrustedWebProcess: true,
};
const RECORDING_ACTORS = {
  BoarPasskey: {
    parent: { esModuleURI: `${ROOT}BoarPasskeyParent.sys.mjs` },
    child: {
      esModuleURI: `${ROOT}BoarPasskeyChild.sys.mjs`,
      events: { pagehide: {} },
    },
    matches: ["moz-extension://*/popup/index.html*"],
    remoteTypes: ["extension"],
  },
};

const UNKNOWN_STARTER = "?";

const isWebPage = ({ isContentPrincipal, URI }) =>
  isContentPrincipal && /^https?$/.test(URI.scheme);

function starterOf({ triggeringPrincipal }) {
  if (triggeringPrincipal.isSystemPrincipal) {
    return "";
  }
  return isWebPage(triggeringPrincipal)
    ? Services.eTLD.getSchemelessSite(triggeringPrincipal.URI)
    : UNKNOWN_STARTER;
}

function sitesBefore({ triggeringPrincipal, redirectChain }) {
  return [triggeringPrincipal, ...redirectChain.map(({ principal }) => principal)]
    .filter(isWebPage)
    .map(({ URI }) => Services.eTLD.getSchemelessSite(URI));
}

export const AccountLedger = {
  isWatching: false,
  areFormsWatched: false,

  watchForms() {
    if (!this.areFormsWatched) {
      this.areFormsWatched = true;
      ChromeUtils.registerWindowActor("SignIn", SIGN_IN_ACTOR);
    }
  },

  init() {
    const defaults = Services.prefs.getDefaultBranch("");
    defaults.setBoolPref(ENABLED_PREF, true);
    defaults.setIntPref(UNUSED_MONTHS_PREF, DEFAULT_UNUSED_MONTHS);
    Services.prefs.addObserver(ENABLED_PREF, this);
    Services.obs.addObserver(this, FORGET_SITE_TOPIC);
    Services.obs.addObserver(this, DAILY_TOPIC);
    this.watchForms();
    this.updateWatching();
  },

  get unusedMonths() {
    return Services.prefs.getIntPref(UNUSED_MONTHS_PREF);
  },

  updateWatching() {
    const isEnabled = Services.prefs.getBoolPref(ENABLED_PREF);
    if (isEnabled === this.isWatching) {
      return;
    }
    this.isWatching = isEnabled;
    for (const [name, options] of Object.entries(RECORDING_ACTORS)) {
      if (isEnabled) {
        ChromeUtils.registerWindowActor(name, options);
      } else {
        ChromeUtils.unregisterWindowActor(name);
      }
    }
    if (isEnabled) {
      Services.obs.addObserver(this, DOCUMENT_TOPIC);
    } else {
      Services.obs.removeObserver(this, DOCUMENT_TOPIC);
      lazy.SignInAttempts.clear();
      lazy.ProviderSignIns.clear();
    }
  },

  observe(subject, topic, message) {
    switch (topic) {
      case DOCUMENT_TOPIC:
        this.documentRequested(subject);
        break;
      case FORGET_SITE_TOPIC:
        lazy.Accounts.removeSite(message).catch(console.error);
        break;
      case DAILY_TOPIC:
        this.updateVisits().catch(console.error);
        break;
      default:
        this.updateWatching();
    }
  },

  documentRequested(subject) {
    if (!(subject instanceof Ci.nsIIdentChannel) || !subject.isDocument) {
      return;
    }
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    const { loadInfo, URI, requestMethod } = channel;
    const tab = loadInfo.targetBrowsingContext;
    if (
      loadInfo.externalContentPolicyType !== TYPE_DOCUMENT ||
      loadInfo.originAttributes.privateBrowsingId ||
      !tab
    ) {
      return;
    }
    lazy.ProviderSignIns.visited(tab, new URL(URI.spec), {
      method: requestMethod,
      cameFrom: sitesBefore(loadInfo),
      startedBy: starterOf(loadInfo),
    });
  },

  async updateVisits() {
    await lazy.Accounts.init();
    const sites = lazy.Accounts.list().map(({ site }) => site);
    await lazy.Accounts.updateVisits(await lazy.lastVisitsOf(sites));
  },
};
