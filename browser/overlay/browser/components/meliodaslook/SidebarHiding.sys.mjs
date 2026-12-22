const HIDING_PREF = "meliodas.sidebar.autoHide";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const SHOWN = "meliodas-sidebar-shown";
const EDGE_WIDTH = 10;
const LEAVE_MARGIN = 24;

function isHidingOn() {
  return (
    Services.prefs.getBoolPref(HIDING_PREF, false) &&
    Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false)
  );
}

export class SidebarHiding {
  #window;

  constructor(window) {
    this.#window = window;
    for (const type of ["mousemove", "focusin", "keydown"]) {
      window.addEventListener(type, this, { capture: true, passive: true });
    }
    window.document.documentElement.addEventListener("mouseleave", this);
  }

  handleEvent(event) {
    if (!isHidingOn()) {
      return;
    }
    if (event.type === "mousemove") {
      this.#onPointer(event.clientX);
    } else if (event.type === "mouseleave") {
      this.#show(event.clientX <= 0 || this.#isInUse());
    } else {
      this.#show(this.#isInUse());
    }
  }

  get #root() {
    return this.#window.document.documentElement;
  }

  #onPointer(x) {
    const isShown = this.#root.hasAttribute(SHOWN);
    const { width } = this.#window.document
      .getElementById("sidebar-container")
      .getBoundingClientRect();
    const limit = isShown ? width + LEAVE_MARGIN : EDGE_WIDTH;
    this.#show(x <= limit || (isShown && this.#isInUse()));
  }

  #isInUse() {
    const { document } = this.#window;
    const sidebar = document.getElementById("sidebar-container");
    const toolbox = document.getElementById("navigator-toolbox");
    const focused = document.activeElement;
    return (
      sidebar.contains(focused) ||
      (toolbox.contains(focused) && !this.#window.gURLBar.contains(focused)) ||
      Boolean(toolbox.querySelector("[open], [aria-expanded='true']"))
    );
  }

  #show(isShown) {
    this.#root.toggleAttribute(SHOWN, isShown);
  }
}
