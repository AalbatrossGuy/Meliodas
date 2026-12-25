import {
  FROM_BAR,
  SearchPlaces,
} from "moz-src:///browser/components/meliodaslook/SearchPlaces.sys.mjs";
import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  ContentSearch: "resource:///actors/ContentSearchParent.sys.mjs",
});

const SEARCH_SHOWN_PREF = "browser.newtabpage.activity-stream.showSearch";
const NEW_TAB_SHOWN_PREF = "browser.newtabpage.enabled";
const PAGES_WITH_A_BOX = /^about:(home|newtab|privatebrowsing)([#?]|$)/;
const PRIVATE_PAGE = "about:privatebrowsing";

function newTabHasBox() {
  return [SEARCH_SHOWN_PREF, NEW_TAB_SHOWN_PREF].every(name =>
    Services.prefs.getBoolPref(name, true)
  );
}

export function isOnPageWithBox({ gBrowser, BROWSER_NEW_TAB_URL }) {
  const { spec } = gBrowser.currentURI;
  if (spec.startsWith(PRIVATE_PAGE)) {
    return true;
  }
  const isOpening =
    spec === "about:blank" &&
    gBrowser.selectedTab.isEmpty &&
    PAGES_WITH_A_BOX.test(BROWSER_NEW_TAB_URL);
  return newTabHasBox() && (isOpening || PAGES_WITH_A_BOX.test(spec));
}

export function openNewTabPage({ gBrowser }) {
  const page = gBrowser.selectedBrowser.browsingContext?.currentWindowGlobal;
  return PAGES_WITH_A_BOX.test(page?.documentURI?.spec) ? page : null;
}

function isGoingHome({ gBrowser }) {
  const { openingHomePage = "" } = gBrowser.selectedBrowser;
  return newTabHasBox() && PAGES_WITH_A_BOX.test(openingHomePage);
}

export function isFocusHidden({ gURLBar }) {
  return gURLBar.focused && !gURLBar.hasAttribute("focused");
}

export class NewTabFocus {
  #window;
  #isHiding = false;

  constructor(window) {
    this.#window = window;
    const { inputField } = window.gURLBar;
    for (const type of ["beforefocus", "beforeselect"]) {
      inputField.addEventListener(type, this);
    }
    inputField.addEventListener("input", this, { capture: true });
    inputField.addEventListener("blur", this);
    window.gBrowser.tabContainer.addEventListener("TabSelect", this);
    window.addEventListener("activate", this);
  }

  handleEvent(event) {
    if (event.type === "input") {
      this.#reveal();
    } else if (event.type === "blur") {
      this.#onBlur();
    } else if (event.type === "activate") {
      this.#onReturn();
    } else if (event.type === "TabSelect") {
      this.#revealOnOtherPages();
    } else if (this.#shouldStayInPage()) {
      event.preventDefault();
      this.#stayInPage();
    }
  }

  #onBlur() {
    const { gURLBar } = this.#window;
    if (gURLBar.focused && this.#canWaitInPage()) {
      this.#hideFocus();
      return;
    }
    gURLBar.removeHiddenFocus();
    if (gURLBar.focused && tabLayout() !== "classic") {
      this.#closeUntilReturn();
    }
  }

  #closeUntilReturn() {
    const { gBrowser, gURLBar } = this.#window;
    gURLBar.removeAttribute("focused");
    if (gURLBar.hasAttribute("usertyping")) {
      Services.tm.dispatchToMainThread(() => this.#keepClosedWhileAway());
    } else {
      gBrowser.selectedBrowser.focus();
    }
  }

  #keepClosedWhileAway() {
    if (Services.focus.activeWindow !== this.#window) {
      this.#window.gURLBar.removeAttribute("focused");
    }
  }

  #onReturn() {
    const { gURLBar } = this.#window;
    if (!gURLBar.focused || tabLayout() === "classic") {
      return;
    }
    if (this.#canWaitInPage()) {
      this.#hideFocus();
    }
    this.#showCursorInPage();
  }

  #hideFocus() {
    this.#window.gURLBar.setHiddenFocus();
    this.#showCursor(false);
  }

  #showCursor(isShown) {
    const { editor } = this.#window.gURLBar.inputField;
    editor?.selectionController.setCaretEnabled(isShown);
  }

  #canWaitInPage() {
    const { gBrowser, gURLBar } = this.#window;
    return (
      tabLayout() !== "classic" &&
      !gURLBar.value &&
      isOnPageWithBox(this.#window) &&
      !SearchPlaces.isScrolledAway(gBrowser.selectedBrowser)
    );
  }

  #stayInPage() {
    if (isFocusHidden(this.#window)) {
      return;
    }
    this.#isHiding = true;
    this.#hideFocus();
    this.#isHiding = false;
    this.#showCursorInPage();
  }

  #showCursorInPage() {
    const { selectedBrowser } = this.#window.gBrowser;
    const page = openNewTabPage(this.#window);
    if (page) {
      lazy.ContentSearch._onMessagePageShown({
        browser: selectedBrowser,
        actor: page.getActor("ContentSearch"),
      });
    }
  }

  #shouldStayInPage() {
    const { gURLBar } = this.#window;
    const isInUse = gURLBar.focused && !isFocusHidden(this.#window);
    const isFromBar = gURLBar.hasAttribute(FROM_BAR);
    const canStay =
      !this.#isHiding && !isInUse && !isFromBar && tabLayout() !== "classic";
    return canStay && (isGoingHome(this.#window) || this.#canWaitInPage());
  }

  #reveal() {
    if (isFocusHidden(this.#window)) {
      this.#window.gURLBar.removeHiddenFocus();
      this.#showCursor(true);
    }
  }

  #revealOnOtherPages() {
    if (!isOnPageWithBox(this.#window)) {
      this.#reveal();
    }
  }
}
