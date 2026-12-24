const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  HiddenBrowserManager: "resource://gre/modules/HiddenFrame.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ACTOR = "ShelfPreview";
const EMPTY_PDF = [
  "%PDF-1.4",
  "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj",
  "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj",
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>endobj",
  "trailer<</Size 4/Root 1 0 R>>",
  "%%EOF",
].join("\n");
const PAGE_ADDRESS = `data:application/pdf;base64,${btoa(EMPTY_PDF)}`;
const READY_ATTEMPTS = 100;
const READY_INTERVAL_MS = 50;
const IDLE_MS = 20 * 1000;
const PREVIEW_LIMIT_MS = 15 * 1000;

let isRegistered = false;

function registerActor() {
  if (!isRegistered) {
    isRegistered = true;
    ChromeUtils.registerWindowActor(ACTOR, {
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodasshelf/PreviewChild.sys.mjs",
      },
      matches: ["data:application/pdf*", "resource://pdf.js/*"],
      safeForUntrustedWebProcess: true,
    });
  }
}

function pause(delayMs) {
  return new Promise(resolve => lazy.setTimeout(resolve, delayMs));
}

async function readyActor(browser) {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt++) {
    try {
      const page = browser.browsingContext.currentWindowGlobal;
      const actor = page.getActor(ACTOR);
      if (await actor.sendQuery("ShelfPreview:IsReady")) {
        return actor;
      }
    } catch {}
    await pause(READY_INTERVAL_MS);
  }
  throw new Error("The preview page did not open");
}

export const PreviewPage = {
  actor: null,
  close: null,
  closeTimer: 0,

  open() {
    registerActor();
    const { promise, resolve, reject } = Promise.withResolvers();
    lazy.HiddenBrowserManager.withHiddenBrowser(async browser => {
      const closed = Promise.withResolvers();
      this.close = closed.resolve;
      browser.fixupAndLoadURIString(PAGE_ADDRESS, {
        triggeringPrincipal:
          Services.scriptSecurityManager.getSystemPrincipal(),
      });
      resolve(await readyActor(browser));
      await closed.promise;
    }).catch(reject);
    return promise;
  },

  closeLater() {
    lazy.clearTimeout(this.closeTimer);
    this.closeTimer = lazy.setTimeout(() => this.closeNow(), IDLE_MS);
  },

  closeNow() {
    this.close?.();
    this.actor = null;
    this.close = null;
  },

  async draw(kind, bytes, width) {
    this.closeLater();
    this.actor ??= this.open();
    try {
      const actor = await this.actor;
      const drawn = await Promise.race([
        actor.sendQuery("ShelfPreview:Draw", { kind, bytes, width }),
        pause(PREVIEW_LIMIT_MS).then(() => {
          throw new Error("The preview took too long");
        }),
      ]);
      this.closeLater();
      return drawn && new Blob([drawn], { type: "image/webp" });
    } catch (error) {
      this.closeNow();
      throw error;
    }
  },
};
