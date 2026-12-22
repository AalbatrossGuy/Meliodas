const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BuiltInTools:
    "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs",
  ReaderMode: "moz-src:///toolkit/components/reader/ReaderMode.sys.mjs",
});

const HIDDEN_CHARACTERS_OR_PICTURES =
  /[\p{Cc}\p{Cf}\p{Co}\p{Default_Ignorable_Code_Point}]|(?![©®™])\p{Extended_Pictographic}/gu;
const LOOKS_LIKE_AN_ADDRESS =
  /[^\s.][.\u00b7\u2027\u2219\u22c5\u3002\u30fb]\p{L}{2,}/u;

const NEW_TAB_PAGES = new Set([
  "about:newtab",
  "about:home",
  "about:privatebrowsing",
  "about:welcome",
]);

function webAddressName(uri) {
  const host = uri.displayHost.replace(/^www\./, "");
  return uri.port === -1 ? host : `${host}:${uri.port}`;
}

function extensionName(uri) {
  const policy = WebExtensionPolicy.getByHostname(uri.host);
  return lazy.BuiltInTools.get(policy?.id)?.name ?? policy?.name;
}

function originalAddress(uri) {
  const readerAddress = lazy.ReaderMode.getOriginalUrl(uri.spec);
  if (readerAddress) {
    return Services.io.newURI(readerAddress);
  }
  return uri.schemeIs("view-source") ? Services.io.newURI(uri.pathQueryRef) : uri;
}

function isOwnPage(browser) {
  return (
    browser.currentURI.schemeIs("chrome") ||
    browser.contentPrincipal.isSystemPrincipal ||
    browser.contentPrincipal.schemeIs("about")
  );
}

export function siteName(browser) {
  const uri = browser.currentURI;
  const isBlank = uri.specIgnoringRef === "about:blank";
  const writer = browser.contentPrincipal;
  if (isBlank && writer.isContentPrincipal && !writer.schemeIs("about")) {
    return { text: webAddressName(writer.URI), icon: "page" };
  }
  if (isBlank || NEW_TAB_PAGES.has(uri.specIgnoringRef)) {
    return { l10nId: "look-new-tab", icon: "search" };
  }
  if (uri.schemeIs("file")) {
    return { l10nId: "look-local-file", icon: "page" };
  }
  if (uri.schemeIs("moz-extension")) {
    const name = extensionName(uri) ?? uri.host;
    return { l10nId: "look-extension-page", l10nArgs: { name }, icon: "page" };
  }
  if (uri.schemeIs("blob") && writer.isContentPrincipal) {
    return { text: webAddressName(writer.URI), icon: "page" };
  }
  const address = originalAddress(uri);
  if (address.schemeIs("https") || address.schemeIs("http")) {
    return { text: webAddressName(address), icon: "" };
  }
  if (isOwnPage(browser)) {
    return { text: browser.contentTitle || uri.spec, icon: "page" };
  }
  return { text: `${uri.scheme}:`, icon: "page" };
}

export function safeTitle(title) {
  const plain = title
    .normalize("NFKC")
    .replace(HIDDEN_CHARACTERS_OR_PICTURES, "")
    .trim();
  return LOOKS_LIKE_AN_ADDRESS.test(plain) ? "" : plain;
}

export function isConnectionSecure(browser) {
  const { STATE_IS_SECURE } = Ci.nsIWebProgressListener;
  return Boolean(browser.securityUI?.state & STATE_IS_SECURE);
}
