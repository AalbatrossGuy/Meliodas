import { isSensitiveHost } from "moz-src:///browser/components/meliodasparking/SensitiveSites.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  TabStateFlusher:
    "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs",
});

const ACTOR_NAME = "ParkedPage";
const FIRST_ERROR_STATUS = 400;
export const TAB_TOO_LARGE = "tab-too-large";
const MAX_CONTENTS_BYTES = 700000;
const KEPT_STATE = ["entries", "index", "scroll", "formdata", "muted"];
const LOSS_ORDER = [
  "call",
  "upload",
  "live",
  "unsaved",
  "files",
  "secrets",
  "guarded",
  "form-result",
  "site-data",
];

function isWebPage({ documentURI }) {
  return documentURI?.schemeIs("http") || documentURI?.schemeIs("https");
}

function framePath(context) {
  const { parent } = context;
  return parent
    ? [...framePath(parent), parent.children.indexOf(context)]
    : [];
}

function withoutFiles(formData) {
  if (!formData) {
    return formData;
  }
  const { id, xpath, children } = formData;
  const keepOthers = fields =>
    fields &&
    Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value?.type !== "file")
    );
  return {
    ...formData,
    ...(id && { id: keepOthers(id) }),
    ...(xpath && { xpath: keepOthers(xpath) }),
    ...(children && { children: children.map(withoutFiles) }),
  };
}

function framesOf(browser) {
  return browser.browsingContext
    .getAllBrowsingContextsInSubtree()
    .filter(
      ({ currentWindowGlobal }) =>
        currentWindowGlobal && isWebPage(currentWindowGlobal)
    );
}

async function readFrame(context) {
  const page = context.currentWindowGlobal;
  const { sessionStorage, extras, losses } = await page
    .getActor(ACTOR_NAME)
    .sendQuery("ParkedPage:Read");
  return {
    path: framePath(context),
    origin: page.documentStoragePrincipal.origin,
    address: page.documentURI.specIgnoringRef,
    sessionStorage: isSensitiveHost(page.documentURI.host)
      ? {}
      : sessionStorage,
    extras,
    losses: page.hasActivePeerConnections() ? [...losses, "call"] : losses,
  };
}

async function readFrames(browser) {
  const [top, ...inner] = framesOf(browser);
  const settled = await Promise.allSettled(inner.map(readFrame));
  return [
    await readFrame(top),
    ...settled
      .filter(({ status }) => status === "fulfilled")
      .map(({ value }) => value),
  ];
}

export async function tabLosses(browser) {
  const { permitUnload } = await browser.asyncPermitUnload("dontUnload");
  const { activeSessionHistoryEntry } = browser.browsingContext;
  return [
    ...(permitUnload ? [] : ["unsaved"]),
    ...(activeSessionHistoryEntry?.postData ? ["form-result"] : []),
  ];
}

function byteLength(contents) {
  return new TextEncoder().encode(JSON.stringify(contents)).length;
}

function withinSize(contents) {
  if (byteLength(contents) <= MAX_CONTENTS_BYTES) {
    return { contents, losses: [] };
  }
  const { state } = contents;
  const current = state.entries[state.index - 1];
  const smaller = {
    ...contents,
    state: { ...state, storage: {}, entries: [current], index: 1 },
  };
  if (byteLength(smaller) > MAX_CONTENTS_BYTES) {
    throw new Error(TAB_TOO_LARGE);
  }
  return { contents: smaller, losses: ["site-data"] };
}

export async function captureTab(tab) {
  const browser = tab.linkedBrowser;
  await lazy.TabStateFlusher.flush(browser);
  const fullState = JSON.parse(lazy.SessionStore.getTabState(tab));
  const [frames, losses] = await Promise.all([
    readFrames(browser),
    tabLosses(browser),
  ]);
  const state = Object.fromEntries(
    KEPT_STATE.filter(name => name in fullState).map(name => [
      name,
      fullState[name],
    ])
  );
  state.formdata = withoutFiles(state.formdata);
  state.storage = Object.fromEntries(
    frames
      .filter(({ sessionStorage }) => Object.keys(sessionStorage).length)
      .map(({ origin, sessionStorage }) => [origin, sessionStorage])
  );
  const fitted = withinSize({
    state,
    userContextId: tab.userContextId || 0,
    frames: frames.map(({ path, address, extras }) => ({
      path,
      address,
      extras,
    })),
  });
  const found = new Set([
    ...losses,
    ...fitted.losses,
    ...frames.flatMap(frame => frame.losses),
  ]);
  return {
    contents: fitted.contents,
    losses: LOSS_ORDER.filter(name => found.has(name)),
  };
}

function savedFields({ id = {}, xpath = {} } = {}) {
  return [
    ...Object.entries(id).map(([name, value]) => ({ id: name, value })),
    ...Object.entries(xpath).map(([path, value]) => ({ xpath: path, value })),
  ];
}

function formDataAt(formData, path) {
  return path.reduce((data, index) => data?.children?.[index], formData);
}

export async function restoreFrames(browser, { state, frames }) {
  const contexts = framesOf(browser);
  const restoring = frames.map(({ path, address, extras }) => {
    const context = contexts.find(
      candidate => framePath(candidate).join() === path.join()
    );
    const page = context?.currentWindowGlobal;
    if (page?.documentURI.specIgnoringRef !== address) {
      return null;
    }
    const fields = savedFields(formDataAt(state.formdata, path));
    return page
      .getActor(ACTOR_NAME)
      .sendQuery("ParkedPage:Restore", { ...extras, fields });
  });
  const [top, ...inner] = await Promise.all(restoring);
  if (!top) {
    return "other-page";
  }
  if (top.status >= FIRST_ERROR_STATUS) {
    return "failed";
  }
  const isComplete = [top, ...inner].every(answer => answer?.isComplete);
  return isComplete ? "restored" : "incomplete";
}
