const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AccountLedger:
    "moz-src:///browser/components/meliodasaccounts/AccountLedger.sys.mjs",
  SyncScheduler:
    "moz-src:///browser/components/meliodassync/SyncScheduler.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const SYNC_STATUS_TOPIC = "meliodas-sync:status";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const CALM_SYNC_STATES = new Set(["idle", "syncing"]);
const FORM_CHECK_DELAY_MS = 600;

export class ToolAttention {
  #window;
  #formCheck = null;

  constructor(window) {
    this.#window = window;
    window.gBrowser.addProgressListener(this);
    Services.obs.addObserver(this, SYNC_STATUS_TOPIC);
    window.addEventListener("unload", () => this.#stop(), { once: true });
    this.observe();
  }

  observe() {
    const { state, errors } = lazy.SyncScheduler.status;
    const needsAttention = !CALM_SYNC_STATES.has(state) || errors.length > 0;
    this.#window.document.documentElement.toggleAttribute(
      "meliodas-sync-attention",
      needsAttention
    );
  }

  onLocationChange(progress) {
    if (progress.isTopLevel) {
      this.#showPasswords(false);
      this.#checkForSignInForm();
    }
  }

  onStateChange(progress, _request, flags) {
    const { STATE_STOP, STATE_IS_WINDOW } = Ci.nsIWebProgressListener;
    if (progress.isTopLevel && flags & STATE_STOP && flags & STATE_IS_WINDOW) {
      this.#checkForSignInForm();
    }
  }

  #stop() {
    Services.obs.removeObserver(this, SYNC_STATUS_TOPIC);
    lazy.clearTimeout(this.#formCheck);
  }

  #showPasswords(isShown) {
    this.#window.document.documentElement.toggleAttribute(
      "meliodas-sign-in-page",
      isShown
    );
  }

  #checkForSignInForm() {
    lazy.clearTimeout(this.#formCheck);
    if (Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false)) {
      return;
    }
    this.#formCheck = lazy.setTimeout(
      () => this.#lookForSignInForm(),
      FORM_CHECK_DELAY_MS
    );
  }

  async #lookForSignInForm() {
    const { selectedBrowser } = this.#window.gBrowser;
    const page = selectedBrowser.browsingContext?.currentWindowGlobal;
    if (!page?.documentURI?.scheme.startsWith("http")) {
      return;
    }
    try {
      lazy.AccountLedger.watchForms();
      const isShown = await page.getActor("SignIn").sendQuery("SignIn:IsFormShown");
      if (selectedBrowser === this.#window.gBrowser.selectedBrowser) {
        this.#showPasswords(isShown);
      }
    } catch (error) {
      if (!["AbortError", "InvalidStateError", "NotSupportedError"].includes(error.name)) {
        console.error("Meliodas look: sign-in form check failed", error.name);
      }
    }
  }
}
