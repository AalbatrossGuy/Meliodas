import {
  companyOf,
  OTHER_COMPANIES,
} from "moz-src:///browser/components/meliodasdashboard/TrackerCompanies.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  CompanyCounts:
    "moz-src:///browser/components/meliodasdashboard/CompanyCounts.sys.mjs",
});

const STOP_TOPIC = "http-on-stop-request";
const HAWK_ID = "uBlock0@raymondhill.net";
const COUNTED_PROPERTY = "meliodas-company-counted";
const { nsILoadInfo, nsIContentPolicy } = Ci;
const PROTECTION_REASONS = [
  nsILoadInfo.BLOCKING_REASON_CLASSIFY_TRACKING_URI,
  nsILoadInfo.BLOCKING_REASON_CLASSIFY_CRYPTOMINING_URI,
  nsILoadInfo.BLOCKING_REASON_CLASSIFY_FINGERPRINTING_URI,
  nsILoadInfo.BLOCKING_REASON_CLASSIFY_SOCIALTRACKING_URI,
  nsILoadInfo.BLOCKING_REASON_CLASSIFY_EMAILTRACKING_URI,
];

function isBlockedByHawk(channel) {
  if (
    channel.loadInfo.requestBlockingReason !==
    nsILoadInfo.BLOCKING_REASON_EXTENSION_WEBREQUEST
  ) {
    return false;
  }
  try {
    const properties = channel.QueryInterface(Ci.nsIPropertyBag);
    return properties.getProperty("cancelledByExtension") === HAWK_ID;
  } catch {
    return false;
  }
}

function baseDomainOf(uri) {
  try {
    return Services.eTLD.getBaseDomain(uri);
  } catch {
    return uri.asciiHost;
  }
}

function isAlreadyCounted(channel) {
  const properties = channel.QueryInterface(Ci.nsIWritablePropertyBag);
  try {
    return properties.getProperty(COUNTED_PROPERTY);
  } catch {
    properties.setProperty(COUNTED_PROPERTY, true);
    return false;
  }
}

function trackerCompany(channel) {
  const { loadInfo, URI } = channel;
  const page = loadInfo.browsingContext?.top.currentWindowGlobal;
  const pageDomain = page?.documentPrincipal.baseDomain;
  const isPageLoad =
    loadInfo.externalContentPolicyType === nsIContentPolicy.TYPE_DOCUMENT;
  if (!pageDomain || isPageLoad) {
    return null;
  }
  const requestDomain = baseDomainOf(URI);
  const company = companyOf(requestDomain);
  const isOwnRequest =
    requestDomain === pageDomain ||
    (company !== OTHER_COMPANIES && company === companyOf(pageDomain));
  return isOwnRequest ? null : company;
}

export const BlockedRequestCounter = {
  init() {
    Services.obs.addObserver(this, STOP_TOPIC);
  },

  observe(subject) {
    if (!(subject instanceof Ci.nsIHttpChannel)) {
      return;
    }
    if (Components.isSuccessCode(subject.status)) {
      return;
    }
    const { loadInfo } = subject;
    if (loadInfo.originAttributes.privateBrowsingId) {
      return;
    }
    const isBlocked =
      PROTECTION_REASONS.includes(loadInfo.requestBlockingReason) ||
      isBlockedByHawk(subject);
    if (!isBlocked || isAlreadyCounted(subject)) {
      return;
    }
    const company = trackerCompany(subject);
    if (company) {
      lazy.CompanyCounts.add(company).catch(console.error);
    }
  },
};
