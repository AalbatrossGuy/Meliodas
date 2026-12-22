import { FileUtils } from "resource://gre/modules/FileUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  HiddenBrowserManager: "resource://gre/modules/HiddenFrame.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ATTEMPTS = 40;
const ATTEMPT_INTERVAL_MS = 250;

function pause() {
  return new Promise(resolve => lazy.setTimeout(resolve, ATTEMPT_INTERVAL_MS));
}

async function readOnce(browser, uri) {
  const page = browser.browsingContext?.currentWindowGlobal;
  if (!page?.documentURI.equals(uri)) {
    return null;
  }
  try {
    return await page.getActor("Paperwork").sendQuery("Paperwork:PdfText");
  } catch {
    return null;
  }
}

export function pdfText(path) {
  const uri = Services.io.newFileURI(new FileUtils.File(path));
  return lazy.HiddenBrowserManager.withHiddenBrowser(async browser => {
    browser.fixupAndLoadURIString(uri.spec, {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      await pause();
      const text = await readOnce(browser, uri);
      if (text !== null) {
        return text;
      }
    }
    return "";
  });
}
