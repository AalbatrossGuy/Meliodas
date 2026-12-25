const BAR_PARTS = ["sidebar-container", "navigator-toolbox"];
const OPEN_SEARCH_BOX = ":is([focused], [open], [meliodas-closing])";
const OPEN_TOOL = "[open], [aria-expanded='true']";
const SHOWN_STATES = ["showing", "open"];
const PASSING_POPUPS = "tooltip, #tab-preview-panel";

export class SidebarUse {
  isPressed = false;
  #window;
  #popups = new Set();

  constructor(window) {
    this.#window = window;
    window.addEventListener("popupshown", ({ composedTarget: popup }) => {
      if (popup.matches?.("panel, menupopup") && !popup.matches(PASSING_POPUPS)) {
        this.#popups.add(popup);
      }
    });
    window.addEventListener("popuphidden", ({ composedTarget: popup }) =>
      this.#popups.delete(popup)
    );
  }

  get isInUse() {
    const { document, gURLBar } = this.#window;
    const { activeElement } = document;
    return (
      this.isPressed ||
      gURLBar.matches(OPEN_SEARCH_BOX) ||
      this.#hasPopup() ||
      (this.holds(activeElement) && activeElement.matches(":focus-visible")) ||
      Boolean(
        document.getElementById("navigator-toolbox").querySelector(OPEN_TOOL)
      )
    );
  }

  holds(element) {
    const { document, gURLBar } = this.#window;
    return (
      !gURLBar.contains(element) &&
      BAR_PARTS.some(id => document.getElementById(id).contains(element))
    );
  }

  #hasPopup() {
    return [...this.#popups].some(
      ({ isConnected, state }) => isConnected && SHOWN_STATES.includes(state)
    );
  }
}
