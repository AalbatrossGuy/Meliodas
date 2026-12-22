const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  HiddenFrame: "resource://gre/modules/HiddenFrame.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const THROWAWAY_CONTAINER = 2_000_000_000;
const LONGEST_LOAD_MS = 20_000;
const SETTLE_MS = 1500;
const CHECK_INTERVAL_MS = 250;
const BLOCKS_DOWNLOADS = 0x10000;
const WEB_PAGE = /^https?:/;
const ERROR_PAGE = /^about:(?:neterror|certerror|httpsonlyerror|blocked)/;
const VIEW_SIZE = { width: "1200px", height: "900px" };

function wait(milliseconds) {
  const { promise, resolve } = Promise.withResolvers();
  lazy.setTimeout(resolve, milliseconds);
  return promise;
}

async function createBrowser(document) {
  const browser = document.createXULElement("browser");
  const attributes = {
    type: "content",
    remote: "true",
    remoteType: "web",
    maychangeremoteness: "true",
    disableglobalhistory: "true",
    messagemanagergroup: "browsers",
    usercontextid: THROWAWAY_CONTAINER,
  };
  for (const [name, value] of Object.entries(attributes)) {
    browser.setAttribute(name, value);
  }
  Object.assign(browser.style, VIEW_SIZE);
  const { promise, resolve } = Promise.withResolvers();
  browser.addEventListener("XULFrameLoaderCreated", resolve, { once: true });
  document.documentElement.append(browser);
  await promise;
  browser.browsingContext.sandboxFlags = BLOCKS_DOWNLOADS;
  return browser;
}

function pageAddress({ browsingContext }) {
  return browsingContext?.currentWindowGlobal?.documentURI?.spec ?? "";
}

function hasFinished(browser) {
  const address = pageAddress(browser);
  return (
    ERROR_PAGE.test(address) ||
    (WEB_PAGE.test(address) &&
      !browser.browsingContext.webProgress.isLoadingDocument)
  );
}

async function load(browser, address) {
  browser.loadURI(Services.io.newURI(address), {
    triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({
      userContextId: THROWAWAY_CONTAINER,
    }),
  });
  const giveUpAt = Date.now() + LONGEST_LOAD_MS;
  while (!hasFinished(browser) && Date.now() < giveUpAt) {
    await wait(CHECK_INTERVAL_MS);
  }
  await wait(SETTLE_MS);
}

function forgetVisit() {
  const { promise, resolve } = Promise.withResolvers();
  Services.clearData.deleteDataFromOriginAttributesPattern(
    { userContextId: THROWAWAY_CONTAINER },
    { onDataDeleted: resolve }
  );
  return promise;
}

export async function readLivePage(address) {
  const frame = new lazy.HiddenFrame();
  try {
    const { document } = await frame.get();
    const browser = await createBrowser(document);
    await load(browser, address);
    if (!WEB_PAGE.test(pageAddress(browser))) {
      return null;
    }
    return await browser.browsingContext.currentWindowGlobal
      .getActor("PageCapture")
      .sendQuery("PageCapture:ReadText");
  } finally {
    frame.destroy();
    await forgetVisit();
  }
}
