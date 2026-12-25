import { takeOverSidebarButton } from "moz-src:///browser/components/meliodaslook/SidebarButton.sys.mjs";
import {
  moveOldChoice,
  SIDEBAR_PREFS,
  sidebarChoices,
} from "moz-src:///browser/components/meliodaslook/SidebarChoices.sys.mjs";
import { keepPanelsInsideWindow } from "moz-src:///browser/components/meliodaslook/SidebarPanels.sys.mjs";
import { SidebarPeek } from "moz-src:///browser/components/meliodaslook/SidebarPeek.sys.mjs";
import { SidebarPointer } from "moz-src:///browser/components/meliodaslook/SidebarPointer.sys.mjs";
import { SidebarSlide } from "moz-src:///browser/components/meliodaslook/SidebarSlide.sys.mjs";
import { dragWidthOverPage } from "moz-src:///browser/components/meliodaslook/SidebarWidth.sys.mjs";

const REMEMBERED = "meliodas-sidebar-open";
const RESTORED = "SSWindowRestored";

moveOldChoice();

export class SidebarHiding {
  #window;
  #slide;
  #peek;
  #pointer;
  #shows;

  constructor(window) {
    this.#window = window;
    this.#slide = new SidebarSlide(window, () => this.#announce());
    this.#peek = new SidebarPeek(window, () => this.#toggle());
    this.#pointer = new SidebarPointer(window, this.#slide);
    takeOverSidebarButton(window, this.#slide, () => this.#toggle());
    keepPanelsInsideWindow(window, this.#slide);
    dragWidthOverPage(window, this.#slide);
    window.addEventListener(RESTORED, () => this.#bringBack());
    for (const pref of SIDEBAR_PREFS) {
      Services.prefs.addObserver(pref, this);
    }
    window.addEventListener("unload", () => this.#stop(), { once: true });
    this.#follow();
  }

  observe() {
    this.#follow();
  }

  get #root() {
    return this.#window.document.documentElement;
  }

  #follow() {
    const choices = sidebarChoices();
    const { shows } = choices;
    const wasShown = this.#shows;
    this.#shows = shows;
    this.#pointer.isOn = shows === "hidden";
    this.#markChoices(choices);
    if (shows === "always") {
      this.#slide.stopUsing();
    } else if (wasShown === "always") {
      this.#slide.rest(true);
      this.#slide.move(false);
    } else {
      this.#slide.rest(shows === wasShown && this.#slide.isOpen);
    }
  }

  #markChoices({ shows, opens, button }) {
    this.#mark("meliodas-sidebar-shows", shows === "always" ? null : shows);
    this.#mark("meliodas-sidebar-opens", opens);
    this.#mark("meliodas-peek-button", button);
  }

  #mark(name, value) {
    if (value) {
      this.#root.setAttribute(name, value);
    } else {
      this.#root.removeAttribute(name);
    }
  }

  #announce() {
    const { isOpen } = this.#slide;
    this.#peek.show(isOpen);
    this.#window.SidebarController.updateToolbarButton();
  }

  async #toggleUntilNextPress() {
    if (!this.#slide.isUsed) {
      this.#markChoices({ ...sidebarChoices("peek"), shows: "peek" });
      this.#slide.rest(true);
    }
    const willOpen = !this.#slide.isOpen;
    if (!willOpen) {
      this.#returnFocus();
    }
    await this.#slide.move(willOpen);
    if (this.#shows === "always" && this.#slide.isOpen) {
      this.#follow();
    }
  }

  #toggle() {
    if (this.#shows === "always") {
      this.#toggleUntilNextPress().catch(console.error);
      return;
    }
    const willOpen = !this.#slide.isOpen;
    if (!willOpen) {
      this.#returnFocus();
    }
    this.#slide.move(willOpen);
    if (this.#shows === "peek") {
      this.#remember(willOpen);
    } else if (willOpen) {
      this.#window.gBrowser.selectedTab.focus();
    }
  }

  #remember(isOpen) {
    this.#window.SessionStore.setCustomWindowValue(
      this.#window,
      REMEMBERED,
      String(isOpen)
    );
  }

  #bringBack() {
    const remembered = this.#window.SessionStore.getCustomWindowValue(
      this.#window,
      REMEMBERED
    );
    if (this.#shows === "peek" && remembered === "true") {
      this.#slide.rest(true);
    }
  }

  #returnFocus() {
    if (this.#pointer.holdsFocus) {
      this.#window.gBrowser.selectedBrowser.focus();
    }
  }

  #stop() {
    for (const pref of SIDEBAR_PREFS) {
      Services.prefs.removeObserver(pref, this);
    }
  }
}
