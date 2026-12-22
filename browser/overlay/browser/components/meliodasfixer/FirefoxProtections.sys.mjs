import {
  EVERYTHING,
  FINGERPRINTING_PARTS,
  siteOf,
} from "moz-src:///browser/components/meliodasfixer/SiteFix.sys.mjs";

const FINGERPRINTING_PREF =
  "privacy.fingerprintingProtection.granularOverrides";
const COOKIE_PREF = "privacy.restrict3rdpartystorage.skip_list";
const TRACKER_PREF = "meliodas.siteFixes.trackerExceptions";

const {
  STATE_BLOCKED_TRACKING_CONTENT,
  STATE_BLOCKED_FINGERPRINTING_CONTENT,
  STATE_BLOCKED_CRYPTOMINING_CONTENT,
  STATE_BLOCKED_SOCIALTRACKING_CONTENT,
  STATE_BLOCKED_EMAILTRACKING_CONTENT,
} = Ci.nsIWebProgressListener;

const BLOCKED_REQUEST_STATES =
  STATE_BLOCKED_TRACKING_CONTENT |
  STATE_BLOCKED_FINGERPRINTING_CONTENT |
  STATE_BLOCKED_CRYPTOMINING_CONTENT |
  STATE_BLOCKED_SOCIALTRACKING_CONTENT |
  STATE_BLOCKED_EMAILTRACKING_CONTENT;

function setInMemory(pref, value) {
  Services.prefs.getDefaultBranch("").setStringPref(pref, value);
}

function trackerException(fix) {
  const topLevelUrlPattern = `*://*.${siteOf(fix)}/*`;
  if (fix.value === EVERYTHING) {
    return { urlPattern: "*://*/*", topLevelUrlPattern };
  }
  const { hostname, pathname } = new URL(fix.value);
  return pathname === "/"
    ? { urlPattern: `*://${hostname}/*`, topLevelUrlPattern }
    : null;
}

function disabledTargets(values) {
  if (values.includes(EVERYTHING)) {
    return "-AllTargets";
  }
  return values
    .flatMap(value => FINGERPRINTING_PARTS[value])
    .map(target => `-${target}`)
    .join(",");
}

function fingerprintingOverrides(fixes) {
  const fixesBySite = Object.groupBy(fixes, siteOf);
  return Object.entries(fixesBySite).flatMap(([site, siteFixes]) => {
    const overrides = disabledTargets(siteFixes.map(({ value }) => value));
    return [
      { firstPartyDomain: site, overrides },
      { firstPartyDomain: site, thirdPartyDomain: "*", overrides },
    ];
  });
}

function cookieExceptions(fix) {
  const url = new URL(fix.origin);
  return [
    `${fix.origin},*`,
    `${url.protocol}//*.${url.host},*`,
  ];
}

function isBlockedRequest([state, blocked]) {
  return blocked && Boolean(state & BLOCKED_REQUEST_STATES);
}

export const FirefoxProtections = {
  apply(fixes) {
    const ofKind = kind => fixes.filter(fix => fix.kind === kind);
    setInMemory(
      TRACKER_PREF,
      JSON.stringify(ofKind("request").map(trackerException).filter(Boolean))
    );
    setInMemory(
      FINGERPRINTING_PREF,
      JSON.stringify(fingerprintingOverrides(ofKind("fingerprinting")))
    );
    setInMemory(COOKIE_PREF, ofKind("cookies").flatMap(cookieExceptions).join(";"));
  },

  blockedOrigins(browser) {
    const log = JSON.parse(browser.getContentBlockingLog() || "{}");
    return Object.entries(log)
      .filter(([, events]) => events.some(isBlockedRequest))
      .map(([origin]) => origin);
  },
};
