import { PaperworkStore } from "moz-src:///browser/components/meliodaspaperwork/PaperworkStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  closeOffer:
    "moz-src:///browser/components/meliodaspaperwork/PaperworkBar.sys.mjs",
  DownloadedPapers:
    "moz-src:///browser/components/meliodaspaperwork/DownloadedPapers.sys.mjs",
  pageToPdf: "moz-src:///browser/components/meliodaspaperwork/PagePdf.sys.mjs",
  PaperlessClient:
    "moz-src:///browser/components/meliodaspaperwork/PaperlessClient.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  showOffer:
    "moz-src:///browser/components/meliodaspaperwork/PaperworkBar.sys.mjs",
  showResult:
    "moz-src:///browser/components/meliodaspaperwork/PaperworkBar.sys.mjs",
});

const ENABLED_PREF = "meliodas.paperwork.enabled";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const FORM_URL = "chrome://browser/content/meliodaspaperwork/filing.html";
const CONNECT_URL = "chrome://browser/content/meliodaspaperwork/connect.html";
const DIALOG_FEATURES = "resizable=no";
const SETTLE_MS = 1500;
const ACTOR_OPTIONS = {
  parent: {
    esModuleURI:
      "moz-src:///browser/components/meliodaspaperwork/PaperworkParent.sys.mjs",
  },
  child: {
    esModuleURI:
      "moz-src:///browser/components/meliodaspaperwork/PaperworkChild.sys.mjs",
  },
  matches: ["http://*/*", "https://*/*", "file:///*"],
  safeForUntrustedWebProcess: true,
};
const { STATE_STOP, STATE_IS_NETWORK, LOCATION_CHANGE_SAME_DOCUMENT } =
  Ci.nsIWebProgressListener;

function isWebPage(browser) {
  const { currentURI } = browser;
  return currentURI.schemeIs("https") || currentURI.schemeIs("http");
}

function siteOf(uri) {
  return Services.eTLD.getSchemelessSite(uri);
}

function shopFromSite(site) {
  const [name] = site.split(".");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function titleFor({ shop, number, kind }) {
  return [shop || "Unknown shop", kind, number].filter(Boolean).join(" ");
}

async function openedPdf(browser) {
  const bytes = await browser.browsingContext.currentWindowGlobal
    .getActor("Paperwork")
    .sendQuery("Paperwork:PdfBytes");
  return { bytes };
}

function boxOf(browser) {
  return browser.documentGlobal.gBrowser.getNotificationBox(browser);
}

export const Paperwork = {
  isWatching: false,
  timers: new WeakMap(),
  papers: null,
  declined: new Set(),

  init() {
    Services.prefs.getDefaultBranch("").setBoolPref(ENABLED_PREF, true);
    Services.prefs.addObserver(ENABLED_PREF, () => this.update());
    ChromeUtils.registerWindowActor("Paperwork", ACTOR_OPTIONS);
    PaperworkStore.init()
      .then(() => this.update())
      .catch(console.error);
  },

  update() {
    const shouldWatch =
      Services.prefs.getBoolPref(ENABLED_PREF) &&
      Boolean(PaperworkStore.connection);
    if (shouldWatch === this.isWatching) {
      return;
    }
    this.isWatching = shouldWatch;
    const windows = lazy.BrowserWindowTracker.orderedWindows;
    if (shouldWatch) {
      Services.obs.addObserver(this, WINDOW_READY_TOPIC);
      windows.forEach(win => this.watch(win));
      this.papers = new lazy.DownloadedPapers(paper => this.offerPaper(paper));
      this.papers.start().catch(console.error);
    } else {
      Services.obs.removeObserver(this, WINDOW_READY_TOPIC);
      windows.forEach(win => win.gBrowser.removeTabsProgressListener(this));
      this.papers.stop();
    }
  },

  observe(win) {
    this.watch(win);
  },

  watch(win) {
    if (!lazy.PrivateBrowsingUtils.isWindowPrivate(win)) {
      win.gBrowser.addTabsProgressListener(this);
    }
  },

  onStateChange(browser, progress, _request, flags) {
    if (
      progress.isTopLevel &&
      flags & STATE_STOP &&
      flags & STATE_IS_NETWORK
    ) {
      this.checkLater(browser);
    }
  },

  onLocationChange(browser, progress, _request, _uri, flags) {
    if (progress.isTopLevel && flags & LOCATION_CHANGE_SAME_DOCUMENT) {
      this.checkLater(browser);
    }
  },

  checkLater(browser) {
    lazy.clearTimeout(this.timers.get(browser));
    this.timers.set(
      browser,
      lazy.setTimeout(
        () => this.checkPage(browser).catch(console.error),
        SETTLE_MS
      )
    );
  },

  async checkPage(browser) {
    if (!this.isWatching || !browser.isConnected || !isWebPage(browser)) {
      return;
    }
    const site = siteOf(browser.currentURI);
    const page = browser.browsingContext.currentWindowGlobal;
    if (PaperworkStore.isSilenced(site)) {
      return;
    }
    const details = await page
      .getActor("Paperwork")
      .sendQuery("Paperwork:Assess")
      .catch(() => null);
    if (browser.browsingContext?.currentWindowGlobal !== page) {
      return;
    }
    if (!details) {
      lazy.closeOffer(boxOf(browser));
      return;
    }
    const paper = this.pagePaper(browser, details);
    const key = `${site}\n${paper.fields.number || browser.currentURI.filePath}`;
    if (this.declined.has(key) || PaperworkStore.wasFiled(paper.fields)) {
      return;
    }
    await lazy.showOffer(boxOf(browser), {
      kind: paper.fields.kind,
      onSave: () => this.openForm(browser, paper),
      onDecline: () => this.declined.add(key),
      onNever: () => PaperworkStore.silence(site),
    });
  },

  pagePaper(browser, { fields, isPdf, ...details }) {
    const shop = fields.shop || shopFromSite(siteOf(browser.currentURI));
    return {
      ...details,
      fields: { ...fields, shop },
      readPdf: () =>
        isPdf ? openedPdf(browser) : lazy.pageToPdf(browser, fields.number),
    };
  },

  async offerPaper({ path, address, fields, ...details }) {
    const win = lazy.BrowserWindowTracker.getTopWindow({ private: false });
    if (!win) {
      return;
    }
    const uri = URL.parse(address)?.URI;
    const shop = uri?.asciiHost ? shopFromSite(siteOf(uri)) : "";
    const paper = {
      ...details,
      fields: { ...fields, shop },
      readPdf: async () => ({ bytes: await IOUtils.read(path) }),
    };
    if (PaperworkStore.wasFiled(paper.fields)) {
      return;
    }
    await lazy.showOffer(win.gNotificationBox, {
      kind: fields.kind,
      onSave: () => this.openForm(win.gBrowser.selectedBrowser, paper),
    });
  },

  async saveCurrentPage(win) {
    await PaperworkStore.init();
    const browser = win.gBrowser.selectedBrowser;
    if (!PaperworkStore.connection) {
      win.gBrowser
        .getTabDialogBox(browser)
        .open(CONNECT_URL, { features: DIALOG_FEATURES });
      return;
    }
    if (!isWebPage(browser)) {
      await lazy.showResult(boxOf(browser), "paperwork-not-a-page");
      return;
    }
    const details = await browser.browsingContext.currentWindowGlobal
      .getActor("Paperwork")
      .sendQuery("Paperwork:Read");
    this.openForm(browser, this.pagePaper(browser, details));
  },

  openForm(browser, paper) {
    const win = browser.documentGlobal;
    const reading = paper.readPdf();
    reading.catch(() => {});
    win.gBrowser.getTabDialogBox(browser).open(
      FORM_URL,
      { features: DIALOG_FEATURES },
      {
        fields: paper.fields,
        hasCardNumber: paper.hasCardNumber,
        pdfAddress: paper.pdfAddress,
        wasFiled: fields => PaperworkStore.wasFiled(fields),
        openPdf: () => win.openWebLinkIn(paper.pdfAddress, "tab"),
        isIncomplete: reading.then(({ isIncomplete }) => Boolean(isIncomplete)),
        file: async fields => {
          const { bytes } = await reading;
          const result = await this.file(bytes, fields);
          if (!lazy.PrivateBrowsingUtils.isWindowPrivate(win)) {
            await PaperworkStore.rememberFiled(fields);
          }
          await lazy.showResult(boxOf(browser), `paperwork-${result}`);
        },
        saveToDisk: async fields =>
          this.saveToDisk(win, (await reading).bytes, titleFor(fields)),
      }
    );
  },

  file(bytes, fields) {
    const client = new lazy.PaperlessClient(PaperworkStore.connection);
    return client.upload({ bytes, title: titleFor(fields), fields });
  },

  async saveToDisk(win, bytes, title) {
    const picker = Cc["@mozilla.org/filepicker;1"].createInstance(
      Ci.nsIFilePicker
    );
    picker.init(win.browsingContext, "", Ci.nsIFilePicker.modeSave);
    picker.defaultString = `${title.replace(/[/\\:]/g, "-")}.pdf`;
    picker.defaultExtension = "pdf";
    const answer = await new Promise(resolve => picker.open(resolve));
    if (answer === Ci.nsIFilePicker.returnCancel) {
      return false;
    }
    await IOUtils.write(picker.file.path, bytes);
    return true;
  },
};
