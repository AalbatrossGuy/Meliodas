const lazy = {};
ChromeUtils.defineLazyGetter(lazy, "queryStripper", () =>
  Cc["@mozilla.org/url-query-string-stripper;1"].getService(
    Ci.nsIURLQueryStringStripper
  )
);

const TRACKING_PARTS =
  /^(?:utm_\w+|fbclid|gclid|dclid|msclkid|yclid|igshid|mc_[ce]id|_hsenc|_hsmi)$/i;

export function isWebAddress(uri) {
  return uri.schemeIs("https") || uri.schemeIs("http");
}

export function siteOf(uri) {
  return Services.eTLD.getSchemelessSite(uri);
}

export function cleanAddress(uri) {
  const stripped = lazy.queryStripper.stripForCopyOrShare(uri) ?? uri;
  const address = new URL(stripped.specIgnoringRef);
  const tracking = [...address.searchParams.keys()].filter(name =>
    TRACKING_PARTS.test(name)
  );
  tracking.forEach(name => address.searchParams.delete(name));
  return address.href;
}

export function addressKey(uri) {
  const { host, pathname, search } = new URL(cleanAddress(uri));
  return host + pathname.replace(/\/+$/, "") + search;
}

export function isFrontPage(uri) {
  return uri.filePath === "/";
}

export function isPublicHost(uri) {
  try {
    return Boolean(Services.eTLD.getKnownPublicSuffix(uri));
  } catch {
    return false;
  }
}
