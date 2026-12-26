import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { ConnectionLog } from "moz-src:///browser/components/meliodasaudit/ConnectionLog.sys.mjs";
import { UNWANTED } from "moz-src:///browser/components/meliodasaudit/KnownHosts.sys.mjs";
import { SelfAudit } from "moz-src:///browser/components/meliodasaudit/SelfAudit.sys.mjs";

const UPLOAD_PREFS = [
  "datareporting.healthreport.uploadEnabled",
  "datareporting.policy.dataSubmissionEnabled",
  "datareporting.usage.uploadEnabled",
];
const SPONSOR_PREFS = [
  "browser.newtabpage.activity-stream.showSponsored",
  "browser.newtabpage.activity-stream.showSponsoredTopSites",
];
const STUDY_FEATURES = ["Shield", "NimbusRollouts", "FirefoxLabs"];

function isLockedOff(pref) {
  return Services.prefs.prefIsLocked(pref) && !Services.prefs.getBoolPref(pref);
}

function usageReports() {
  const isLeftOut =
    !AppConstants.MOZILLA_OFFICIAL && !Services.telemetry.isOfficialTelemetry;
  return isLeftOut && UPLOAD_PREFS.every(isLockedOff) ? "never" : "possible";
}

async function reportServers() {
  await ConnectionLog.init();
  const found = SelfAudit.hosts().filter(({ purpose }) => purpose === UNWANTED);
  if (found.length) {
    return { result: "found", count: found.length };
  }
  if (SelfAudit.hasFailed) {
    return { result: "incomplete" };
  }
  const { firstDay } = ConnectionLog;
  return firstDay
    ? { result: "none", since: new Date(`${firstDay}T12:00`).getTime() }
    : { result: "empty" };
}

export async function checkReports() {
  const isAllowed = feature => Services.policies.isAllowed(feature);
  return {
    usage: usageReports(),
    crashes: AppConstants.MOZ_CRASHREPORTER ? "possible" : "never",
    studies: STUDY_FEATURES.some(isAllowed) ? "possible" : "blocked",
    sponsors: SPONSOR_PREFS.every(isLockedOff) ? "off" : "possible",
    servers: await reportServers(),
  };
}

export function areReportsNeverSent({ usage, crashes, servers }) {
  return usage === "never" && crashes === "never" && servers.result !== "found";
}
