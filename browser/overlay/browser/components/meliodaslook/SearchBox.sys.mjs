import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

export class SearchBox {
  #window;

  constructor(window) {
    this.#window = window;
    window.gURLBar.addEventListener("keydown", this, { capture: true });
    window.addEventListener("mousedown", this, { capture: true });
  }

  handleEvent(event) {
    if (tabLayout() === "classic") {
      return;
    }
    if (event.type === "mousedown") {
      this.#onMouseDown(event);
    } else if (event.key === "Escape") {
      this.#onEscape(event);
    }
  }

  #onEscape(event) {
    const { gURLBar } = this.#window;
    event.preventDefault();
    event.stopPropagation();
    if (gURLBar.hasAttribute("usertyping") && gURLBar.value) {
      gURLBar.search("");
      return;
    }
    gURLBar.handleRevert();
    this.#close();
  }

  #onMouseDown(event) {
    const { target } = event;
    const { gURLBar } = this.#window;
    const isInsidePopup = target.closest?.("panel, menupopup, panel-list");
    if (!gURLBar.focused || gURLBar.contains(target) || isInsidePopup) {
      return;
    }
    if (this.#isOpenOutsidePage && target.closest?.("#meliodas-site-open")) {
      event.preventDefault();
      event.stopPropagation();
    } else {
      this.#close();
    }
  }

  get #isOpenOutsidePage() {
    const { gURLBar } = this.#window;
    return (
      gURLBar.hasAttribute("focused") &&
      !gURLBar.hasAttribute("meliodas-in-page")
    );
  }

  #close() {
    const { gURLBar, gBrowser } = this.#window;
    gURLBar.view.close();
    gBrowser.selectedBrowser.focus();
  }
}
