const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const LOAD_TIMEOUT_MS = 20 * 1000;
const {
  STATE_START,
  STATE_STOP,
  STATE_IS_NETWORK,
  NOTIFY_STATE_NETWORK,
} = Ci.nsIWebProgressListener;
const { LOAD_FLAGS_BYPASS_CACHE, LOAD_FLAGS_BYPASS_PROXY } =
  Ci.nsIWebNavigation;

export function siteOrigin(uri) {
  if (!uri.schemeIs("https") && !uri.schemeIs("http")) {
    return null;
  }
  const port = uri.port === -1 ? "" : `:${uri.port}`;
  return `${uri.scheme}://${Services.eTLD.getSchemelessSite(uri)}${port}`;
}

export function hasRegistrableDomain(uri) {
  try {
    return Boolean(Services.eTLD.getBaseDomain(uri));
  } catch {
    return false;
  }
}

export function isFormResult(browser) {
  const history = browser.browsingContext.sessionHistory;
  return Boolean(history?.getEntryAtIndex(history.index)?.hasPostData);
}

export function reloadWithoutCache(browser) {
  const { promise, resolve } = Promise.withResolvers();
  let started = false;
  const listener = {
    QueryInterface: ChromeUtils.generateQI([
      "nsIWebProgressListener",
      "nsISupportsWeakReference",
    ]),
    onStateChange(progress, _request, flags) {
      if (!progress.isTopLevel || !(flags & STATE_IS_NETWORK)) {
        return;
      }
      started ||= Boolean(flags & STATE_START);
      if (started && flags & STATE_STOP) {
        resolve();
      }
    },
  };
  const timer = lazy.setTimeout(resolve, LOAD_TIMEOUT_MS);
  browser.addProgressListener(listener, NOTIFY_STATE_NETWORK);
  browser.reloadWithFlags(LOAD_FLAGS_BYPASS_CACHE | LOAD_FLAGS_BYPASS_PROXY);
  return promise.finally(() => {
    lazy.clearTimeout(timer);
    browser.removeProgressListener?.(listener);
  });
}
