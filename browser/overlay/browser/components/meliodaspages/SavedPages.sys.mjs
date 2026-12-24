import { GonePages } from "moz-src:///browser/components/meliodaspages/GonePages.sys.mjs";
import {
  addressKey,
  cleanAddress,
  isWebAddress,
  siteOf,
} from "moz-src:///browser/components/meliodaspages/PageAddress.sys.mjs";
import {
  PageBars,
  openSavedPages,
  pageText,
} from "moz-src:///browser/components/meliodaspages/PageBars.sys.mjs";
import { pageSnapshot } from "moz-src:///browser/components/meliodaspages/PageSnapshot.sys.mjs";
import {
  isPictureName,
  PageStore,
} from "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PanelMultiView:
    "moz-src:///browser/components/customizableui/PanelMultiView.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const ACTOR_NAME = "PageCapture";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const FORGET_SITE_TOPIC = "meliodas-forget-site";
const MENU_ITEM_ID = "appMenu-meliodas-save-page-button";
const CONTEXT_ITEM_ID = "context-meliodas-save-page";

const MAX_PICTURES = 40;
const MAX_PICTURE_BYTES = 400 * 1024;
const MAX_ARTICLE_LENGTH = 500 * 1000;
const MAX_BODY_LENGTH = 250 * 1000;
const MAX_NAME_LENGTH = 500;
const MAX_VIEW_SIDE = 100000;

function textOf(value, maxLength) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function sideOf(value) {
  const side = Number.isFinite(value) ? value : 1;
  return Math.min(Math.max(side, 1), MAX_VIEW_SIDE);
}

function isPicture(picture) {
  return (
    isPictureName(picture?.name) &&
    picture.bytes instanceof Uint8Array &&
    picture.bytes.length <= MAX_PICTURE_BYTES
  );
}

function checkedCapture(capture) {
  const pictures = Array.isArray(capture?.pictures) ? capture.pictures : [];
  return {
    title: textOf(capture?.title, MAX_NAME_LENGTH),
    byline: textOf(capture?.byline, MAX_NAME_LENGTH),
    article: textOf(capture?.article, MAX_ARTICLE_LENGTH),
    body: textOf(capture?.body, MAX_BODY_LENGTH),
    pictures: pictures.filter(isPicture).slice(0, MAX_PICTURES),
    width: sideOf(capture?.width),
    height: sideOf(capture?.height),
  };
}

function canSave(browser) {
  return (
    isWebAddress(browser.currentURI) &&
    !lazy.PrivateBrowsingUtils.isBrowserPrivate(browser)
  );
}

function knownKeys({ browsingContext, documentURI }) {
  const requested = browsingContext.activeSessionHistoryEntry?.originalURI;
  const addresses = [documentURI, requested].filter(
    uri => uri && isWebAddress(uri)
  );
  return [...new Set(addresses.map(addressKey))];
}

export const SavedPages = {
  savingPages: new WeakSet(),
  hasCheckedEarlierPages: false,

  init() {
    ChromeUtils.registerWindowActor(ACTOR_NAME, {
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodaspages/PageCaptureChild.sys.mjs",
      },
      matches: ["http://*/*", "https://*/*"],
      safeForUntrustedWebProcess: true,
    });
    GonePages.init();
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    Services.obs.addObserver(this, FORGET_SITE_TOPIC);
  },

  observe(subject, topic, message) {
    if (topic === FORGET_SITE_TOPIC) {
      PageStore.removeSite(message).catch(console.error);
      return;
    }
    this.encryptEarlierPagesWhenIdle();
    GonePages.watch(subject);
    this.addContextItem(subject);
    this.hideMenuItemWhenPrivate(subject);
  },

  encryptEarlierPagesWhenIdle() {
    if (!this.hasCheckedEarlierPages) {
      this.hasCheckedEarlierPages = true;
      ChromeUtils.idleDispatch(() =>
        PageStore.encryptEarlierPages().catch(console.error)
      );
    }
  },

  hideMenuItemWhenPrivate(win) {
    const item = lazy.PanelMultiView.getViewNode(win.document, MENU_ITEM_ID);
    if (item) {
      item.hidden = lazy.PrivateBrowsingUtils.isWindowPrivate(win);
    }
  },

  addContextItem(win) {
    const { document } = win;
    const item = document.createXULElement("menuitem");
    item.id = CONTEXT_ITEM_ID;
    item.setAttribute("label", pageText("pages-save"));
    item.addEventListener("command", () => this.saveCurrent(win));
    document.getElementById("context-savepage").before(item);
    const menu = document.getElementById("contentAreaContextMenu");
    menu.addEventListener("popupshowing", event => {
      if (event.target === menu) {
        const isPageMenu = !document.getElementById("context-savepage").hidden;
        item.hidden = !isPageMenu || !canSave(win.gBrowser.selectedBrowser);
      }
    });
  },

  open(win) {
    openSavedPages(win);
  },

  saveCurrent(win) {
    return this.save(win.gBrowser.selectedBrowser);
  },

  async save(browser) {
    if (!canSave(browser)) {
      await PageBars.showProblem(browser, "pages-not-a-page");
      return;
    }
    const page = browser.browsingContext.currentWindowGlobal;
    if (this.savingPages.has(page)) {
      return;
    }
    this.savingPages.add(page);
    try {
      const id = await this.capture(page);
      await PageBars.showSaved(browser, id);
    } catch (error) {
      console.error("Saving the page failed", error);
      await PageBars.showProblem(browser, "pages-save-failed");
    } finally {
      this.savingPages.delete(page);
    }
  },

  async capture(page) {
    const { documentURI } = page;
    const { pictures, width, height, ...content } = checkedCapture(
      await page.getActor(ACTOR_NAME).sendQuery("PageCapture:Read")
    );
    const strips = await pageSnapshot(page, { width, height });
    const address = cleanAddress(documentURI);
    return PageStore.add(
      {
        ...content,
        address,
        title: content.title || address,
        site: siteOf(documentURI),
        addressKeys: knownKeys(page),
        savedAt: Date.now(),
      },
      [...pictures, ...strips]
    );
  },
};
