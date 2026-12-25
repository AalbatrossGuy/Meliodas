import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

const SMALLEST_ANCHOR_PX = 8;
const TOOLBARS = "#navigator-toolbox";
const ADDRESS = "#urlbar-container";
const SIDEBAR_INSET_PX = 10;

function isShown(element) {
  return (
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    element.getBoundingClientRect().width >= SMALLEST_ANCHOR_PX
  );
}

export class PanelAnchors {
  #document;

  constructor(window) {
    this.#document = window.document;
    window.addEventListener("popupshowing", ({ target }) => this.#place(target), {
      capture: true,
    });
  }

  #place(panel) {
    const anchor = panel.localName === "panel" && panel.anchorNode;
    if (!anchor?.closest?.(TOOLBARS)) {
      return;
    }
    if (isShown(anchor)) {
      this.#keepBesideSidebar(panel, anchor);
      return;
    }
    const [id, position] = anchor.closest(ADDRESS)
      ? ["meliodas-site", "bottomleft topleft"]
      : ["PanelUI-menu-button", "bottomright topright"];
    const visible = this.#document.getElementById(id);
    if (isShown(visible)) {
      panel.moveToAnchor(visible, position, 0, 0, false);
    }
  }

  #keepBesideSidebar(panel, anchor) {
    const isAddress = anchor.closest(ADDRESS);
    if (tabLayout() !== "side" || isAddress || panel.id === "tab-preview-panel") {
      return;
    }
    const { RTL_UI, innerHeight, innerWidth } = anchor.documentGlobal;
    const { left, right, top } = anchor.getBoundingClientRect();
    const depth = RTL_UI ? innerWidth - right : left;
    const isAtBottom = top > innerHeight / 2;
    const position = isAtBottom ? "topleft bottomleft" : "bottomleft topleft";
    panel.moveToAnchor(anchor, position, SIDEBAR_INSET_PX - depth, 0, false);
  }
}
