import { isOnPageWithBox } from "moz-src:///browser/components/meliodaslook/NewTabFocus.sys.mjs";
import { SearchMotionPlayer } from "moz-src:///browser/components/meliodaslook/SearchMotionPlayer.sys.mjs";
import { SearchPageFade } from "moz-src:///browser/components/meliodaslook/SearchPageFade.sys.mjs";
import {
  FROM_BAR,
  PLACE_CHANGED,
  SearchPlaces,
} from "moz-src:///browser/components/meliodaslook/SearchPlaces.sys.mjs";
import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

const OPEN_STATES = ["focused", "open"];
const CLOSING = "meliodas-closing";
const PICKED = "suppress-focus-border";
const OPENS_PREF = "meliodas.address.opens";
const SPACE_FOR_RESULTS_PX = 440;
const SAME_MOMENT_MS = 50;
const NARROWEST_FOR_FIELD_PX = 561;
const POPUP = "meliodas-in-popup";
const IN_PAGE = "meliodas-in-page";
const IN_FIELD = "meliodas-in-field";
const PLACES = [POPUP, IN_PAGE, IN_FIELD];

function popupFrame(shownPart) {
  const hiddenPart = 1 - shownPart;
  return {
    opacity: shownPart,
    transform: `translateY(${-8 * hiddenPart}px) scale(${1 - 0.02 * hiddenPart})`,
  };
}

function growingFrame(shownPart) {
  return { "--meliodas-address-growth": shownPart };
}

function opensInField({ innerWidth }) {
  return (
    tabLayout() === "row" &&
    innerWidth >= NARROWEST_FOR_FIELD_PX &&
    Services.prefs.getStringPref(OPENS_PREF, "popup") === "field"
  );
}

export class SearchBoxMotion {
  #window;
  #urlbar;
  #player;
  #pageFade;
  #motions;
  #place = POPUP;
  #isOpen = false;
  #isPicked = false;
  #isByKeyboard = false;
  #showsResults = false;
  #resultsClosedAt = -Infinity;

  constructor(window) {
    this.#window = window;
    this.#urlbar = window.document.getElementById("urlbar");
    this.#player = new SearchMotionPlayer(window);
    this.#pageFade = new SearchPageFade(window);
    const bar = this.#urlbar.parentElement;
    this.#motions = {
      [POPUP]: { element: this.#urlbar, frame: popupFrame },
      [IN_PAGE]: { element: this.#urlbar, frame: growingFrame },
      [IN_FIELD]: { element: bar, frame: growingFrame },
    };
    new window.MutationObserver(() => this.#follow()).observe(this.#urlbar, {
      attributeFilter: OPEN_STATES,
    });
    for (const type of ["keydown", "mousedown"]) {
      window.addEventListener(type, this, { capture: true });
    }
    window.gBrowser.tabpanels.addEventListener(PLACE_CHANGED, this);
    window.gBrowser.tabContainer.addEventListener("TabSelect", this);
  }

  handleEvent(event) {
    if (event.type === "TabSelect") {
      this.#fadePage();
    } else if (event.type === PLACE_CHANGED) {
      this.#onPlaceChanged();
    } else if (!event.repeat) {
      this.#isByKeyboard = event.type === "keydown";
      this.#returnAfterPick();
    }
  }

  #onPlaceChanged() {
    if (!this.#isOpen) {
      return;
    }
    if (this.#place === IN_PAGE) {
      this.#show(this.#findPagePlace() ? IN_PAGE : POPUP);
    }
    this.#fadePage();
  }

  #returnAfterPick() {
    if (this.#isPicked) {
      this.#isPicked = false;
      this.#follow();
    }
  }

  #follow() {
    if (tabLayout() === "classic") {
      this.#isOpen = false;
      this.#clear();
      this.#fadePage();
      return;
    }
    this.#followResults();
    const isFocused = this.#urlbar.hasAttribute("focused");
    const isOpen = this.#showsResults || (isFocused && !this.#isPicked);
    if (isOpen !== this.#isOpen) {
      this.#isOpen = isOpen;
      this.#move();
    } else if (!this.#player.isMoving) {
      this.#settle();
    }
  }

  #followResults() {
    const showsResults = this.#urlbar.hasAttribute("open");
    const isFocused = this.#urlbar.hasAttribute("focused");
    if (this.#showsResults && !showsResults) {
      this.#resultsClosedAt = this.#window.document.timeline.currentTime;
      this.#isPicked = isFocused && this.#urlbar.hasAttribute(PICKED);
    } else if (showsResults || !isFocused) {
      this.#isPicked = false;
    }
    this.#showsResults = showsResults;
  }

  #move() {
    if (this.#isOpen) {
      this.#open();
    } else {
      this.#close();
    }
    this.#fadePage();
  }

  #open() {
    this.#urlbar.removeAttribute(CLOSING);
    this.#show(this.#choosePlace());
    if (this.#isByKeyboard) {
      this.#settle();
    } else {
      this.#play(1);
    }
  }

  #close() {
    const { currentTime } = this.#window.document.timeline;
    const hadResults = currentTime - this.#resultsClosedAt < SAME_MOMENT_MS;
    this.#urlbar.removeAttribute(FROM_BAR);
    this.#urlbar.setAttribute(CLOSING, hadResults ? "with-results" : "");
    this.#play(0);
  }

  #play(target) {
    this.#player.play(this.#motions[this.#place], target, () => this.#settle());
  }

  #settle() {
    if (this.#isOpen) {
      this.#player.stop();
      this.#keepTabInView();
    } else if (!this.#urlbar.hasAttribute("focused")) {
      this.#clear();
    }
  }

  #keepTabInView() {
    if (this.#place === IN_FIELD) {
      const { selectedTab, tabContainer } = this.#window.gBrowser;
      tabContainer.arrowScrollbox.ensureElementIsVisible(selectedTab);
    }
  }

  #clear() {
    this.#player.stop();
    for (const name of [CLOSING, FROM_BAR, ...PLACES]) {
      this.#urlbar.removeAttribute(name);
    }
  }

  #choosePlace() {
    if (!this.#urlbar.hasAttribute(FROM_BAR) && this.#findPagePlace()) {
      return IN_PAGE;
    }
    return opensInField(this.#window) ? IN_FIELD : POPUP;
  }

  #findPagePlace() {
    return isOnPageWithBox(this.#window)
      ? SearchPlaces.onScreen(this.#window.gBrowser.selectedBrowser)
      : null;
  }

  #show(place) {
    this.#place = place;
    for (const name of PLACES) {
      this.#urlbar.toggleAttribute(name, name === place);
    }
    if (place === IN_PAGE) {
      this.#putInPage(this.#findPagePlace());
    }
  }

  #putInPage({ left, top, width }) {
    const { gBrowser, innerHeight } = this.#window;
    const { top: pageTop } = gBrowser.selectedBrowser.getBoundingClientRect();
    const lowest = Math.max(pageTop, innerHeight - SPACE_FOR_RESULTS_PX);
    const { style } = this.#urlbar;
    style.setProperty("--box-top", `${Math.min(top, lowest)}px`);
    style.setProperty("--box-left", `${left}px`);
    style.setProperty("--box-width", `${width}px`);
  }

  #fadePage() {
    this.#pageFade.follow(this.#isOpen && this.#place === POPUP);
  }
}
