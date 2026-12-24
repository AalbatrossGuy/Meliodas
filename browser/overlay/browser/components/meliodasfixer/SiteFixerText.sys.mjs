import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";
import { noticeText } from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import { EVERYTHING } from "moz-src:///browser/components/meliodasfixer/SiteFix.sys.mjs";

const RESOURCES = [
  "browser/meliodasSiteFixer.ftl",
  "browser/meliodasLeakGuard.ftl",
];
const HAWK_ID = "uBlock0@raymondhill.net";

let localization = null;

function hawkName() {
  return BuiltInTools.get(HAWK_ID).name;
}

export function siteFixerText(id, details = {}) {
  localization ??= new Localization(RESOURCES, true);
  return localization.formatValueSync(id, {
    hawk: hawkName(),
    ...details,
  });
}

export function siteFixerNotice(id, details) {
  return noticeText(RESOURCES[0], id, { hawk: hawkName(), ...details });
}

function requestName(value) {
  const { host, pathname } = new URL(value);
  return pathname === "/" ? host : host + pathname;
}

export function describeFix({ kind, value, listName }) {
  if (kind === "request" && value !== EVERYTHING) {
    return siteFixerText("site-fix-request", {
      request: requestName(value),
      hasList: String(Boolean(listName)),
      list: listName ?? "",
    });
  }
  const variant = value === EVERYTHING ? "all" : value;
  switch (kind) {
    case "script":
      return variant === "all"
        ? siteFixerText("site-fix-all-scripts")
        : siteFixerText("site-fix-script", { script: value.split(",")[0] });
    case "request":
      return siteFixerText("site-fix-all-requests");
    case "leak":
      return variant === "all"
        ? siteFixerText("leak-guard-all-fixes")
        : siteFixerText("leak-guard-fix", { company: value });
    case "hiding":
      return siteFixerText("site-fix-hiding", { variant });
    case "fingerprinting":
      return siteFixerText("site-fix-fingerprinting", { variant });
    default:
      return siteFixerText(`site-fix-${kind}`);
  }
}
