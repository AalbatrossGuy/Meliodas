const HOST = /^[a-z0-9._-]{1,253}$/i;
const REQUEST_PREFIX = /^(https?|wss?):\/\/[^\s/]+\/\S*$/;
const SCRIPT_ARGUMENTS = /^[^\r\n]{1,1000}$/;
const REQUEST_SCHEMES = ["http", "https", "ws", "wss"];

export const EVERYTHING = "*";

export const FINGERPRINTING_PARTS = {
  canvas: ["CanvasRandomization", "EfficientCanvasRandomization"],
  fonts: ["FontVisibilityLangPack"],
  math: ["JSMathFdlibm"],
  screen: ["ScreenAvailToResolution"],
  processor: ["NavigatorHWConcurrencyTiered"],
  touch: ["MaxTouchPointsCollapse"],
  keyboard: ["IMEStyle"],
};

const HIDING_FILTERS = { generic: "ghide", specific: "shide" };

const VALUE_CHECKS = {
  request: value =>
    value.length <= 2000 && REQUEST_PREFIX.test(value) && URL.canParse(value),
  hiding: value => Object.hasOwn(HIDING_FILTERS, value),
  script: value => SCRIPT_ARGUMENTS.test(value),
  fingerprinting: value => Object.hasOwn(FINGERPRINTING_PARTS, value),
  cookies: () => false,
  leak: value => HOST.test(value),
  hawk: () => false,
};

export const FIX_KINDS = Object.keys(VALUE_CHECKS);

export function siteOf(fix) {
  return new URL(fix.origin).hostname;
}

export function fixKey({ origin, kind, value }) {
  return [origin, kind, value].join(" ");
}

function isSiteOrigin(origin) {
  const url = URL.parse(origin);
  return (
    Boolean(url) &&
    /^https?:$/.test(url.protocol) &&
    url.origin === origin &&
    HOST.test(url.hostname)
  );
}

export function isValidFix(fix) {
  return (
    [fix?.origin, fix?.kind, fix?.value].every(
      field => typeof field === "string"
    ) &&
    isSiteOrigin(fix.origin) &&
    FIX_KINDS.includes(fix.kind) &&
    (fix.value === EVERYTHING || VALUE_CHECKS[fix.kind](fix.value))
  );
}

function requestRules(site, value) {
  const prefixes =
    value === EVERYTHING
      ? REQUEST_SCHEMES.map(scheme => `${scheme}://`)
      : [value];
  return prefixes.map(prefix => `${site} ${prefix} * allow`);
}

function hidingFilters(site, value) {
  const options =
    value === EVERYTHING
      ? Object.values(HIDING_FILTERS)
      : [HIDING_FILTERS[value]];
  return options.map(option => `@@||${site}^$${option}`);
}

function scriptFilter(site, value) {
  return `${site}#@#+js(${value === EVERYTHING ? "" : value})`;
}

export function hawkChanges(fixes) {
  const changes = { rules: [], filters: [], trusted: [] };
  for (const fix of fixes) {
    const site = siteOf(fix);
    if (fix.kind === "request") {
      changes.rules.push(...requestRules(site, fix.value));
    } else if (fix.kind === "hiding") {
      changes.filters.push(...hidingFilters(site, fix.value));
    } else if (fix.kind === "script") {
      changes.filters.push(scriptFilter(site, fix.value));
    } else if (fix.kind === "hawk") {
      changes.trusted.push(`${fix.origin}/`);
    }
  }
  return changes;
}
