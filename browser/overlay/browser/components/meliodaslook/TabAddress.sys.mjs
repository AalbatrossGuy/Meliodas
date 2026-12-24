import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

const TAB_BUTTONS =
  ".tab-close-button, .tab-audio-button, .tab-icon-overlay, .tab-note-icon";
const SHAKY_CLICK_PX = 12;

function isPlainPress({ button, ctrlKey, shiftKey, altKey, metaKey }) {
  return !button && !ctrlKey && !shiftKey && !altKey && !metaKey;
}

export class TabAddress {
  #tabContainer;
  #pressedTab = null;
  #pressedAt = null;
  #openSearchBox;

  constructor({ gBrowser }, openSearchBox) {
    this.#openSearchBox = openSearchBox;
    this.#tabContainer = gBrowser.tabContainer;
    this.#tabContainer.addEventListener("mousedown", this, { capture: true });
    this.#tabContainer.addEventListener("click", this);
    this.#tabContainer.addEventListener("dragend", this);
  }

  handleEvent(event) {
    const tab = event.target.closest?.(".tabbrowser-tab");
    if (event.type === "mousedown") {
      const canOpen = isPlainPress(event) && tab?.selected && !tab.multiselected;
      this.#pressedTab = canOpen ? tab : null;
      this.#pressedAt = { x: event.screenX, y: event.screenY };
      return;
    }
    if (event.type === "dragend" && !this.#wasShakyClick(event)) {
      this.#pressedTab = null;
      return;
    }
    const isOnButton = event.target.closest?.(TAB_BUTTONS);
    if (tab && tab === this.#pressedTab && !isOnButton) {
      this.#open();
    }
    this.#pressedTab = null;
  }

  #wasShakyClick({ screenX, screenY }) {
    const { x, y } = this.#pressedAt ?? { x: Infinity, y: Infinity };
    return Math.hypot(screenX - x, screenY - y) <= SHAKY_CLICK_PX;
  }

  #open() {
    if (tabLayout() === "in-tab") {
      this.#tabContainer.previewPanel?.deactivate(null, { force: true });
      this.#openSearchBox();
    }
  }
}
