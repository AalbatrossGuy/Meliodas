import { Accounts } from "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs";

const COOKIE_TOPIC = "cookie-changed";
const TAB_CLOSED_TOPIC = "browsing-context-discarded";
const FLOW_LIFETIME_MS = 10 * 60 * 1000;
const AFTER_POPUP_MS = 20 * 1000;
const RESULT_NAMES = ["code", "id_token", "access_token", "token"];
const PROVIDERS = [
  [/(^|\.)google\.com$/, "Google"],
  [/(^|\.)apple\.com$/, "Apple"],
  [/(^|\.)(facebook|meta)\.com$/, "Facebook"],
  [/(^|\.)(microsoftonline|live|microsoft)\.com$/, "Microsoft"],
  [/(^|\.)github\.com$/, "GitHub"],
  [/(^|\.)gitlab\.com$/, "GitLab"],
  [/(^|\.)(twitter|x)\.com$/, "X"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)amazon\.[a-z.]+$/, "Amazon"],
  [/(^|\.)discord\.com$/, "Discord"],
  [/(^|\.)atlassian\.com$/, "Atlassian"],
];

function siteOf(url) {
  return Services.eTLD.getSchemelessSite(url.URI);
}

function providerName(host) {
  const known = PROVIDERS.find(([pattern]) => pattern.test(host));
  return known ? known[1] : host;
}

function returnAddress(parameters) {
  const address = parameters.get("redirect_uri") ?? parameters.get("origin");
  const relay = /^storagerelay:\/\/(https?)\/([^/?]+)/.exec(address ?? "");
  return URL.parse(relay ? `${relay[1]}://${relay[2]}/` : address);
}

function flowFrom(url) {
  const parameters = url.searchParams;
  if (!parameters.has("client_id")) {
    return null;
  }
  const returnUrl = returnAddress(parameters);
  if (!returnUrl || !/^https?:$/.test(returnUrl.protocol)) {
    return null;
  }
  const providerSite = siteOf(url);
  const site = siteOf(returnUrl);
  return site === providerSite
    ? null
    : {
        site,
        providerSite,
        provider: providerName(url.hostname),
        returnAddress: returnUrl.origin + returnUrl.pathname,
        startedAt: Date.now(),
      };
}

export const ProviderSignIns = {
  flows: new Map(),
  isWatching: false,

  visited(tab, url, { method, cameFrom, startedBy }) {
    const flow = flowFrom(url);
    const isAskedBySite =
      flow &&
      cameFrom.includes(flow.site) &&
      [flow.site, ""].includes(startedBy);
    if (isAskedBySite) {
      const flows = this.flowsOf(tab).filter(({ site }) => site !== flow.site);
      this.setFlows(tab, [...flows, flow]);
      return;
    }
    const returned = this.flowsOf(tab).find(
      ({ returnAddress }) => returnAddress === url.origin + url.pathname
    );
    if (returned) {
      this.returned(tab, returned, url, method);
    }
  },

  flowsOf(tab) {
    const oldest = Date.now() - FLOW_LIFETIME_MS;
    return (this.flows.get(tab) ?? []).filter(
      ({ startedAt }) => startedAt > oldest
    );
  },

  returned(tab, flow, url, method) {
    const isPosted = method === "POST";
    const succeeded =
      isPosted ||
      (!url.searchParams.has("error") &&
        RESULT_NAMES.some(name => url.searchParams.has(name)));
    if (!succeeded) {
      return;
    }
    const remaining = this.flowsOf(tab).filter(other => other !== flow);
    const outerFlow = remaining.find(
      ({ providerSite }) => providerSite === flow.site
    );
    if (outerFlow) {
      outerFlow.provider = flow.provider;
    } else {
      this.record(flow);
    }
    this.setFlows(tab, remaining);
  },

  setFlows(tab, flows) {
    if (flows.length) {
      this.flows.set(tab, flows);
    } else {
      this.flows.delete(tab);
    }
    this.watch();
  },

  record({ site, provider }) {
    Accounts.recordSignIn({ site, method: "provider", provider }).catch(
      console.error
    );
  },

  watch() {
    for (const tab of this.flows.keys()) {
      if (!this.flowsOf(tab).length) {
        this.flows.delete(tab);
      }
    }
    const shouldWatch = this.flows.size > 0;
    if (shouldWatch !== this.isWatching) {
      this.isWatching = shouldWatch;
      const change = shouldWatch ? "addObserver" : "removeObserver";
      Services.obs[change](this, COOKIE_TOPIC);
      Services.obs[change](this, TAB_CLOSED_TOPIC);
    }
  },

  observe(subject, topic) {
    if (topic === TAB_CLOSED_TOPIC) {
      for (const flow of this.flows.get(subject) ?? []) {
        flow.closedAt = Date.now();
      }
      return;
    }
    const { cookie, baseDomain } = subject.QueryInterface(
      Ci.nsICookieNotification
    );
    if (cookie?.isHttpOnly) {
      this.cookieSet(baseDomain);
    }
  },

  cookieSet(cookieSite) {
    const earliestClose = Date.now() - AFTER_POPUP_MS;
    for (const [tab, flows] of this.flows) {
      const finished = flows.find(
        ({ site, closedAt }) => site === cookieSite && closedAt > earliestClose
      );
      if (finished) {
        this.record(finished);
        this.setFlows(tab, []);
      }
    }
  },

  clear() {
    this.flows.clear();
    this.watch();
  },
};
