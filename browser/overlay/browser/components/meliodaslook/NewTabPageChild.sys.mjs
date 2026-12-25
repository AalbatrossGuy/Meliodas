import { NewTabPage } from "moz-src:///browser/components/meliodaslook/NewTabPage.sys.mjs";
import { NewTabSettings } from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";
import { PrivateTabPage } from "moz-src:///browser/components/meliodaslook/PrivateTabPage.sys.mjs";
import { SearchBoxCaret } from "moz-src:///browser/components/meliodaslook/SearchBoxCaret.sys.mjs";
import { SearchBoxKeys } from "moz-src:///browser/components/meliodaslook/SearchBoxKeys.sys.mjs";

const PRIVATE_PAGE = "about:privatebrowsing";
const SEARCH_BOX = "content-search-handoff-ui";
const FADING_BOX = ".search-inner-wrapper";
const COVERED = "meliodas-covered";

export class NewTabPageChild extends JSWindowActorChild {
  page = null;
  isMeasuring = false;
  isCovered = false;

  handleEvent({ type, persisted }) {
    if (type === "DOMContentLoaded") {
      this.build();
    } else if (type === "pageshow" && persisted) {
      this.cover(false);
    }
    this.measureSoon();
  }

  build() {
    if (this.document.documentURI.startsWith(PRIVATE_PAGE)) {
      this.page = new PrivateTabPage(this.document);
      this.page.show(NewTabSettings.page);
    } else {
      this.buildNewTab();
    }
    const { MutationObserver, ResizeObserver, document } = this.contentWindow;
    this.keys = new SearchBoxKeys(document);
    this.cursor = new SearchBoxCaret(this.contentWindow);
    this.serveBox();
    this.sendQuery("NewTab:ReadKeybind")
      .then(keybind => keybind && this.keys.show(keybind))
      .catch(console.error);
    this.sizes = new ResizeObserver(() => this.measureSoon());
    this.sizes.observe(document.body);
    this.parts = new MutationObserver(() => {
      this.serveBox();
      this.measureSoon();
    });
    this.parts.observe(document.body, { childList: true, subtree: true });
  }

  buildNewTab() {
    this.page = new NewTabPage(this.document, (name, details) =>
      this.sendQuery(`NewTab:${name}`, details)
    );
    this.page.show(NewTabSettings.page);
    this.sendQuery("NewTab:Read")
      .then(page => this.page.show(page))
      .catch(console.error);
  }

  serveBox() {
    const box = this.document.querySelector(SEARCH_BOX);
    this.keys.place(box);
    this.cursor.follow(box);
  }

  measureSoon() {
    if (this.isMeasuring) {
      return;
    }
    this.isMeasuring = true;
    this.contentWindow.requestAnimationFrame(() => {
      this.isMeasuring = false;
      if (this.isBoxMoving()) {
        this.measureSoon();
      } else if (!this.isCovered) {
        this.sendAsyncMessage("NewTab:SearchPlace", this.searchPlace());
      }
    });
  }

  isBoxMoving() {
    const box = this.document?.querySelector(SEARCH_BOX);
    return Boolean(box?.closest(FADING_BOX)?.getAnimations().length);
  }

  cover(isCovered) {
    this.isCovered = isCovered;
    this.document.body.toggleAttribute(COVERED, isCovered);
    if (!isCovered) {
      this.measureSoon();
    }
  }

  searchPlace() {
    const box = this.document?.querySelector(SEARCH_BOX);
    if (!box) {
      return null;
    }
    const { left, top, width, height } = box.getBoundingClientRect();
    return { left, top, width, height };
  }

  receiveMessage({ name, data }) {
    if (name === "NewTab:Cover") {
      this.cover(data);
    } else if (name === "NewTab:Keybind") {
      this.keys?.show(data);
    } else {
      this.page?.show(data);
    }
  }
}
