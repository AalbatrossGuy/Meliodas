import { ParkedSignIn } from "moz-src:///browser/components/meliodasparking/ParkedSignIn.sys.mjs";
import { ParkedTabs } from "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs";
import { ParkingEngine } from "moz-src:///browser/components/meliodassync/ParkingEngine.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { parkingText } from "moz-src:///browser/components/meliodasparking/ParkingBars.sys.mjs";
import { restoreFrames } from "moz-src:///browser/components/meliodasparking/TabCapture.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  ContextualIdentityService:
    "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const LOAD_TIMEOUT_MS = 90000;

export function containerNameOf(tab) {
  return tab.userContextId
    ? lazy.ContextualIdentityService.getUserContextLabel(tab.userContextId)
    : "";
}

function containerNamed(name) {
  const identity = lazy.ContextualIdentityService.getPublicIdentities().find(
    ({ userContextId }) =>
      lazy.ContextualIdentityService.getUserContextLabel(userContextId) === name
  );
  return name && identity ? identity.userContextId : 0;
}

function inContainer(state, userContextId) {
  const moved = JSON.stringify([state.entries, state.storage]).replaceAll(
    /\^userContextId=\d+(&?)/g,
    (match, more) => {
      if (userContextId) {
        return `^userContextId=${userContextId}${more}`;
      }
      return more ? "^" : "";
    }
  );
  const [entries, storage] = JSON.parse(moved);
  return { ...state, entries, storage };
}

function isWebEntry(entry) {
  return /^https?:/.test(entry?.url ?? "");
}

function onlyWebPages(state) {
  const entries = Array.isArray(state?.entries) ? state.entries : [];
  const current = entries[state.index - 1];
  if (!isWebEntry(current)) {
    throw new Error("parking-missing");
  }
  const kept = entries.filter(isWebEntry);
  return { ...state, entries: kept, index: kept.indexOf(current) + 1 };
}

function tabRestored(tab) {
  const { promise, resolve } = Promise.withResolvers();
  const timer = lazy.setTimeout(() => resolve(false), LOAD_TIMEOUT_MS);
  const onRestored = () => resolve(true);
  const onClosed = () => resolve(false);
  tab.addEventListener("SSTabRestored", onRestored, { once: true });
  tab.addEventListener("TabClose", onClosed, { once: true });
  return promise.finally(() => {
    lazy.clearTimeout(timer);
    tab.removeEventListener("SSTabRestored", onRestored);
    tab.removeEventListener("TabClose", onClosed);
  });
}

async function wantsParkedSignIn(win, site) {
  const { prompt } = Services;
  const flags =
    prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING +
    prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_IS_STRING;
  const answer = await prompt.asyncConfirmEx(
    win.browsingContext,
    prompt.MODAL_TYPE_INTERNAL_WINDOW,
    parkingText("parking-sign-in-choice-title", { site }),
    parkingText("parking-sign-in-choice-text", { site }),
    flags,
    parkingText("parking-use-parked-sign-in"),
    parkingText("parking-keep-this-sign-in"),
    null,
    null,
    false
  );
  return answer.get("buttonNumClicked") === 0;
}

async function signInToUse(win, parked, userContextId) {
  if (parked.signInExpiresAt <= Date.now()) {
    return null;
  }
  if (ParkedSignIn.hasCookies(parked.address, userContextId)) {
    const isSameDevice = parked.deviceId === SyncSettings.deviceId;
    if (isSameDevice || !(await wantsParkedSignIn(win, parked.site))) {
      return null;
    }
  }
  return ParkingEngine.fetchSignIn(parked.id);
}

async function rebuild(tab, { state, frames }) {
  const browser = tab.linkedBrowser;
  const restored = tabRestored(tab);
  lazy.SessionStore.setTabState(tab, state);
  if (!(await restored)) {
    return "failed";
  }
  const { documentURI } = browser;
  if (!documentURI?.schemeIs("http") && !documentURI?.schemeIs("https")) {
    return "failed";
  }
  return restoreFrames(browser, { state, frames });
}

export async function openParkedTab(win, id) {
  const parked = ParkedTabs.get(id);
  const contents = parked && (await ParkingEngine.fetchContents(id));
  if (!contents) {
    throw new Error("parking-missing");
  }
  const webState = onlyWebPages(contents.state);
  const userContextId = containerNamed(parked.containerName);
  const signIn = await signInToUse(win, parked, userContextId);
  const tab = win.gBrowser.addTrustedTab("about:blank", {
    skipLoad: true,
    userContextId,
  });
  win.gBrowser.selectedTab = tab;
  const state =
    userContextId === contents.userContextId
      ? webState
      : inContainer(webState, userContextId);
  const isSignInComplete =
    !signIn || (await ParkedSignIn.apply(tab.linkedBrowser, signIn));
  const result = await rebuild(tab, { ...contents, state });
  return { result, isSignInComplete };
}
