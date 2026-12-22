import { EditorProblem } from "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs";
import { SendToEditor } from "moz-src:///browser/components/meliodaseditor/SendToEditor.sys.mjs";
import { SiteCode } from "moz-src:///browser/components/meliodaseditor/SiteCode.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
});

const ADDRESS = "about:meliodas-editor";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const SHORTCUT = {
  id: "key_meliodasEditor",
  key: "M",
  modifiers: lazy.AppConstants.platform === "macosx" ? "accel,shift" : "accel,alt",
};
const PREVIEW_ACTOR = "EditorPreview";
const PAGE_CODE_ACTOR = "PageCode";

function isEditor(tab) {
  const address = tab.linkedPanel
    ? tab.linkedBrowser.currentURI.spec
    : lazy.SessionStore.getLazyTabValue(tab, "url");
  return address === ADDRESS;
}

function isWebTab(tab) {
  const { currentURI } = tab.linkedBrowser;
  return currentURI.schemeIs("http") || currentURI.schemeIs("https");
}

function canSplit(tab) {
  return isWebTab(tab) && !tab.splitview && !tab.pinned;
}

function placeBeside(gBrowser, page, editor) {
  gBrowser.addTabSplitView([page, editor], { insertBefore: page });
}

function editorIn(win) {
  return win.gBrowser.tabs.find(isEditor);
}

function isPrivateWindow(win) {
  return lazy.PrivateBrowsingUtils.isWindowPrivate(win);
}

function openEditorFor(win) {
  const windows = isPrivateWindow(win)
    ? [win]
    : [win, ...lazy.BrowserWindowTracker.getOrderedWindows({ private: false })];
  return windows.map(editorIn).find(Boolean);
}

export const MeliodasEditor = {
  address: ADDRESS,
  openPage: null,
  waitingTexts: [],
  workspace: null,

  init() {
    this.registerActors();
    SendToEditor.init();
    SiteCode.init().catch(console.error);
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
  },

  observe(win) {
    this.addShortcut(win);
    SendToEditor.addMenuItems(win);
  },

  registerActors() {
    ChromeUtils.registerWindowActor(PREVIEW_ACTOR, {
      allFrames: true,
      parent: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/EditorPreviewParent.sys.mjs",
      },
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/EditorPreviewChild.sys.mjs",
        events: {
          DOMWindowCreated: {},
          error: { capture: true },
          unhandledrejection: { capture: true },
          securitypolicyviolation: { capture: true },
        },
      },
      matches: ["http://*.localhost/*"],
      messageManagerGroups: ["meliodas-previews"],
      safeForUntrustedWebProcess: true,
    });
    ChromeUtils.registerWindowActor(PAGE_CODE_ACTOR, {
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/PageCodeChild.sys.mjs",
      },
      matches: ["http://*/*", "https://*/*"],
      safeForUntrustedWebProcess: true,
    });
  },

  addShortcut(win) {
    const { document } = win;
    const keyset = document.createXULElement("keyset");
    const key = document.createXULElement("key");
    for (const [name, value] of Object.entries(SHORTCUT)) {
      key.setAttribute(name, value);
    }
    key.addEventListener("command", () => this.show(win));
    keyset.append(key);
    document.getElementById("mainKeyset").after(keyset);
  },

  openText(win, text) {
    const editor = openEditorFor(win);
    const page = editor?.linkedPanel && editor.linkedBrowser.contentWindow;
    this.waitingTexts.push({ text, isPrivate: isPrivateWindow(win) });
    page?.dispatchEvent(new page.CustomEvent("EditorTextWaiting"));
    this.show(win);
  },

  takeTexts(page) {
    const isPrivate = lazy.PrivateBrowsingUtils.isContentWindowPrivate(page);
    const isMine = waiting => waiting.isPrivate === isPrivate;
    const texts = this.waitingTexts.filter(isMine).map(({ text }) => text);
    this.waitingTexts = this.waitingTexts.filter(
      waiting => !isMine(waiting)
    );
    return texts;
  },

  pageBeside(win) {
    const editor = editorIn(win);
    const beside = editor.splitview?.tabs.find(tab => tab !== editor);
    if (beside && isWebTab(beside)) {
      return beside;
    }
    const [latest] = win.gBrowser.tabs
      .filter(isWebTab)
      .sort((first, second) => second.lastAccessed - first.lastAccessed);
    return latest ?? null;
  },

  claim(page) {
    if (lazy.PrivateBrowsingUtils.isContentWindowPrivate(page)) {
      return true;
    }
    const current = this.openPage?.get();
    if (current && !current.closed && current !== page) {
      return false;
    }
    this.openPage = Cu.getWeakReference(page);
    page.addEventListener(
      "pagehide",
      () => {
        this.openPage = null;
        this.workspace = null;
      },
      { once: true }
    );
    return true;
  },

  show(win) {
    const openEditor = openEditorFor(win);
    if (openEditor) {
      const owner = openEditor.documentGlobal;
      owner.focus();
      owner.gBrowser.selectedTab = openEditor;
      return;
    }
    const { gBrowser } = win;
    const page = gBrowser.selectedTab;
    const editor = gBrowser.addTrustedTab(ADDRESS);
    if (canSplit(page)) {
      placeBeside(gBrowser, page, editor);
    }
    gBrowser.selectedTab = editor;
  },

  goToOpenPage() {
    const page = this.openPage?.get();
    const win = page?.browsingContext.topChromeWindow;
    if (win) {
      win.focus();
      win.gBrowser.selectedTab = win.gBrowser.getTabForBrowser(
        page.browsingContext.embedderElement
      );
    }
  },

  isSplit(win) {
    return Boolean(editorIn(win)?.splitview);
  },

  toggleSplit(win) {
    const { gBrowser } = win;
    const editor = editorIn(win);
    if (editor.splitview) {
      editor.splitview.unsplitTabs();
      gBrowser.selectedTab = editor;
      return;
    }
    const [page] = gBrowser.tabs
      .filter(canSplit)
      .sort((first, second) => second.lastAccessed - first.lastAccessed);
    if (!page) {
      throw new EditorProblem("no-page");
    }
    placeBeside(gBrowser, page, editor);
    gBrowser.selectedTab = editor;
  },
};
