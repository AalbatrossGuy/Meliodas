
const { BuiltInTools } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs"
);
const { FirefoxProtections } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasfixer/FirefoxProtections.sys.mjs"
);

const { ExtensionParent } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionParent.sys.mjs"
);

export const HAWK = BuiltInTools.get("uBlock0@raymondhill.net");
const JUST_LEFT_MS = 5000;

const win = () => window.browsingContext.topChromeWindow;

let remembered = null;

function isWebPage(tab) {
  const uri = tab?.linkedBrowser?.currentURI;
  return Boolean(uri?.schemeIs("https") || uri?.schemeIs("http"));
}

function justLeftTab() {
  const ownBrowser = window.docShell.chromeEventHandler;
  const [latest] = win()
    .gBrowser.tabs.filter(tab => tab.linkedBrowser !== ownBrowser)
    .sort((first, second) => second.lastAccessed - first.lastAccessed);
  const isJustLeft = latest && Date.now() - latest.lastAccessed < JUST_LEFT_MS;
  return isJustLeft ? latest : null;
}

function sourceTab() {
  const justLeft = justLeftTab();
  if (isWebPage(justLeft)) {
    remembered = Cu.getWeakReference(justLeft);
  }
  const tab = remembered?.get();
  return tab?.isConnected && isWebPage(tab) ? tab : null;
}

function hawkBadge(tab) {
  const extension = WebExtensionPolicy.getByID(HAWK.extensionId)?.extension;
  if (!extension) {
    return "";
  }
  const { action } = ExtensionParent.apiManager.global.browserActionFor(extension);
  return action.getProperty(tab, "badgeText") ?? "";
}

function domainCounts(browser) {
  let log = {};
  try {
    log = JSON.parse(browser.getContentBlockingLog());
  } catch {}
  return {
    blocked: FirefoxProtections.blockedOrigins(browser).length,
    all: Object.keys(log).filter(origin => URL.canParse(origin)).length,
  };
}

function connectionOf(browser) {
  const { state } = browser.securityUI;
  const { STATE_IS_SECURE, STATE_IS_BROKEN } = Ci.nsIWebProgressListener;
  if (state & STATE_IS_SECURE) {
    return "secure";
  }
  if (state & STATE_IS_BROKEN) {
    return "partly";
  }
  return browser.currentURI.schemeIs("https") ? "untrusted" : "insecure";
}

export function readSourcePage() {
  const tab = sourceTab();
  if (!tab) {
    return null;
  }
  const browser = tab.linkedBrowser;
  return {
    host: browser.currentURI.displayHost,
    hawkCount: hawkBadge(tab),
    domains: domainCounts(browser),
    connection: connectionOf(browser),
  };
}
