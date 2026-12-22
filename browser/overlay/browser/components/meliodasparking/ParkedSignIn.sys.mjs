import { isSensitiveHost } from "moz-src:///browser/components/meliodasparking/SensitiveSites.sys.mjs";
import { withinBudget } from "moz-src:///browser/components/meliodasparking/StorageBudget.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ACTOR_NAME = "ParkedPage";
const MAX_STORAGE_LENGTH = 250000;
const LOAD_TIMEOUT_MS = 30000;
const { STATE_IS_NETWORK, STATE_STOP } = Ci.nsIWebProgressListener;

function siteCookies(uri, userContextId) {
  const site = Services.eTLD.getSchemelessSite(uri);
  const partitionKey = `(${uri.scheme},${site})`;
  return [{ userContextId }, { userContextId, partitionKey }]
    .flatMap(attributes => Services.cookies.getCookiesFromHost(site, attributes))
    .filter(({ host }) => !isSensitiveHost(host));
}

function belongsTo(site, { host }) {
  const plainHost = String(host ?? "").replace(/^\./, "");
  return plainHost === site || plainHost.endsWith(`.${site}`);
}

function addCookie(cookie, userContextId) {
  const { result } = Services.cookies.add(
    cookie.host,
    cookie.path,
    cookie.name,
    cookie.value,
    cookie.isSecure,
    cookie.isHttpOnly,
    cookie.isSession,
    cookie.expiry,
    { userContextId, partitionKey: cookie.partitionKey },
    cookie.sameSite,
    cookie.schemeMap,
    cookie.isPartitioned
  );
  return result === Ci.nsICookieValidation.eOK;
}

function pageLoaded(browser) {
  const { promise, resolve, reject } = Promise.withResolvers();
  const timer = lazy.setTimeout(
    () => reject(new Error("sign-in-load-timeout")),
    LOAD_TIMEOUT_MS
  );
  const listener = {
    QueryInterface: ChromeUtils.generateQI([
      "nsIWebProgressListener",
      "nsISupportsWeakReference",
    ]),
    onStateChange(progress, request, flags) {
      const isFinished = flags & STATE_STOP && flags & STATE_IS_NETWORK;
      if (progress.isTopLevel && isFinished) {
        resolve();
      }
    },
  };
  browser.addProgressListener(listener, Ci.nsIWebProgress.NOTIFY_STATE_NETWORK);
  return promise.finally(() => {
    lazy.clearTimeout(timer);
    browser.removeProgressListener(listener);
  });
}

async function fillLocalStorage(browser, address, entries) {
  const { browsingContext } = browser;
  browsingContext.allowJavascript = false;
  const loaded = pageLoaded(browser);
  browser.loadURI(Services.io.newURI(address), {
    triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({
      userContextId: browsingContext.originAttributes.userContextId,
    }),
  });
  try {
    await loaded;
    const page = browser.browsingContext.currentWindowGlobal;
    if (page.documentURI.prePath === Services.io.newURI(address).prePath) {
      await page.getActor(ACTOR_NAME).sendQuery("ParkedPage:FillSite", entries);
    }
  } finally {
    browser.browsingContext.allowJavascript = true;
  }
}

export const ParkedSignIn = {
  isOffered(browser) {
    return !isSensitiveHost(browser.currentURI.host);
  },

  hasCookies(address, userContextId) {
    return siteCookies(Services.io.newURI(address), userContextId).length > 0;
  },

  async read(browser) {
    const { currentURI, browsingContext } = browser;
    const { userContextId } = browsingContext.originAttributes;
    const entries = await browsingContext.currentWindowGlobal
      .getActor(ACTOR_NAME)
      .sendQuery("ParkedPage:ReadSite");
    const cookies = siteCookies(currentURI, userContextId).map(cookie => ({
      host: cookie.host,
      path: cookie.path,
      name: cookie.name,
      value: cookie.value,
      isSecure: cookie.isSecure,
      isHttpOnly: cookie.isHttpOnly,
      isSession: cookie.isSession,
      expiry: Math.min(cookie.expiry, Number.MAX_SAFE_INTEGER),
      sameSite: cookie.sameSite,
      schemeMap: cookie.schemeMap,
      isPartitioned: cookie.isPartitioned,
      partitionKey: cookie.originAttributes.partitionKey,
    }));
    return {
      address: currentURI.specIgnoringRef,
      cookies,
      localStorage: withinBudget(entries, MAX_STORAGE_LENGTH).kept,
    };
  },

  async apply(browser, { address, cookies, localStorage }) {
    const { userContextId } = browser.browsingContext.originAttributes;
    for (const cookie of siteCookies(
      Services.io.newURI(address),
      userContextId
    )) {
      Services.cookies.remove(
        cookie.host,
        cookie.name,
        cookie.path,
        cookie.originAttributes
      );
    }
    const site = Services.eTLD.getSchemelessSite(Services.io.newURI(address));
    const own = cookies.filter(cookie => belongsTo(site, cookie));
    const refused = own.filter(cookie => !addCookie(cookie, userContextId));
    if (Object.keys(localStorage).length) {
      await fillLocalStorage(browser, address, localStorage);
    }
    return !refused.length && own.length === cookies.length;
  },
};
