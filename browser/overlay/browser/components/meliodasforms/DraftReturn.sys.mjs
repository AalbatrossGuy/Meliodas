import { DraftStore } from "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
});

const ACTOR_NAME = "MeliodasForms";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const { STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;

function isSamePage({ documentPrincipal, documentURI }, draft) {
  return (
    documentPrincipal.isContentPrincipal &&
    documentPrincipal.originNoSuffix === draft.origin &&
    documentPrincipal.originSuffix === draft.originSuffix &&
    documentURI.filePath === draft.path
  );
}

export const DraftReturn = {
  drafts: [],
  ready: Promise.resolve(),

  get hasDrafts() {
    return this.drafts.length > 0;
  },

  init() {
    if (DraftStore.isBackFromRestart) {
      this.ready = this.start().catch(console.error);
    }
  },

  async start() {
    await DraftStore.load();
    this.drafts = [...DraftStore.drafts.values()];
    if (!this.hasDrafts) {
      return;
    }
    Services.obs.addObserver(win => this.watch(win), WINDOW_READY_TOPIC);
    lazy.BrowserWindowTracker.orderedWindows.forEach(win => this.watch(win));
  },

  watch({ gBrowser }) {
    if (!gBrowser) {
      return;
    }
    gBrowser.addTabsProgressListener(this);
    gBrowser.browsers.forEach(browser => this.offer(browser));
  },

  onStateChange(browser, webProgress, _request, flags) {
    if (webProgress.isTopLevel && flags & STATE_STOP && flags & STATE_IS_NETWORK) {
      this.offer(browser);
    }
  },

  offer({ browsingContext }) {
    const page = browsingContext?.currentWindowGlobal;
    if (!page || page.isInitialDocument) {
      return;
    }
    const written = this.drafts.filter(draft => isSamePage(page, draft));
    if (!written.length) {
      return;
    }
    this.drafts = this.drafts.filter(draft => !written.includes(draft));
    const actor = page.getActor(ACTOR_NAME);
    written.forEach(({ field }) =>
      actor.sendAsyncMessage("MeliodasForms:Find", { field })
    );
  },
};
