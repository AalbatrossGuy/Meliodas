import { Accounts } from "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const COOKIE_TOPIC = "cookie-changed";
const SETTLE_MS = 1500;
const GIVE_UP_MS = 10 * 1000;
const STEP_LIFETIME_MS = 10 * 60 * 1000;
const { COOKIE_ADDED, COOKIE_CHANGED } = Ci.nsICookieNotification;

async function frameShowsForm({ currentWindowGlobal }) {
  try {
    return await currentWindowGlobal
      .getActor("SignIn")
      .sendQuery("SignIn:IsFormShown");
  } catch {
    return false;
  }
}

async function isFormShown(tab) {
  const frames = tab.getAllBrowsingContextsInSubtree();
  return (await Promise.all(frames.map(frameShowsForm))).some(Boolean);
}

function documentId(tab) {
  return tab.currentWindowGlobal?.innerWindowId;
}

export const SignInAttempts = {
  pending: new Map(),
  steps: new WeakMap(),

  submitted(tab, site, { method, accountName }) {
    const previous = this.previousStep(tab, site);
    const step = {
      site,
      method: method === "code" ? (previous?.method ?? method) : method,
      accountName: accountName || (previous?.accountName ?? ""),
      isForAccount: method !== "code" || Boolean(previous?.isForAccount),
      submittedAt: Date.now(),
    };
    this.steps.set(tab, step);
    if (method && step.isForAccount) {
      this.start(tab, site, step);
    }
  },

  previousStep(tab, site) {
    const step = this.steps.get(tab);
    const isFresh =
      step?.site === site && Date.now() - step.submittedAt < STEP_LIFETIME_MS;
    return isFresh ? step : null;
  },

  start(tab, site, { method, accountName }) {
    this.finish(tab);
    this.pending.set(tab, {
      site,
      method,
      accountName,
      documentId: documentId(tab),
      startedAt: Date.now(),
      hasCookie: false,
    });
    if (this.pending.size === 1) {
      Services.obs.addObserver(this, COOKIE_TOPIC);
    }
    this.checkLater(tab, GIVE_UP_MS);
  },

  passkeyConfirmed(site) {
    const tab = lazy.BrowserWindowTracker.orderedWindows
      .flatMap(win => win.gBrowser?.browsers ?? [])
      .map(({ browsingContext }) => browsingContext)
      .find(context => {
        const principal = context?.currentWindowGlobal?.documentPrincipal;
        return principal?.privateBrowsingId === 0 && principal.baseDomain === site;
      });
    if (tab) {
      this.start(tab, site, {
        method: "passkey",
        accountName: this.previousStep(tab, site)?.accountName ?? "",
      });
    }
  },

  finish(tab) {
    const attempt = this.pending.get(tab);
    if (!attempt) {
      return;
    }
    lazy.clearTimeout(attempt.timer);
    this.pending.delete(tab);
    if (!this.pending.size) {
      Services.obs.removeObserver(this, COOKIE_TOPIC);
    }
  },

  observe(subject) {
    const { action, cookie, baseDomain } = subject.QueryInterface(
      Ci.nsICookieNotification
    );
    if (
      ![COOKIE_ADDED, COOKIE_CHANGED].includes(action) ||
      !cookie?.isHttpOnly
    ) {
      return;
    }
    for (const [tab, attempt] of this.pending) {
      if (attempt.site === baseDomain) {
        attempt.hasCookie = true;
        this.checkLater(tab, SETTLE_MS);
      }
    }
  },

  checkLater(tab, delayMs) {
    const attempt = this.pending.get(tab);
    lazy.clearTimeout(attempt.timer);
    attempt.timer = lazy.setTimeout(
      () => this.check(tab, attempt).catch(console.error),
      delayMs
    );
  },

  async check(tab, attempt) {
    const showsForm = !tab.isDiscarded && (await isFormShown(tab));
    if (this.pending.get(tab) !== attempt) {
      return;
    }
    const isSameDocument = documentId(tab) === attempt.documentId;
    const isTimeUp = Date.now() - attempt.startedAt >= GIVE_UP_MS;
    if (showsForm && isSameDocument && !isTimeUp) {
      this.checkLater(tab, SETTLE_MS);
      return;
    }
    this.finish(tab);
    if (!showsForm && this.hasSucceeded(attempt, isSameDocument)) {
      this.steps.delete(tab);
      await Accounts.recordSignIn(attempt);
    }
  },

  hasSucceeded({ method, hasCookie }, isSameDocument) {
    return hasCookie || (method !== "passkey" && isSameDocument);
  },

  clear() {
    for (const tab of this.pending.keys()) {
      this.finish(tab);
    }
  },
};
