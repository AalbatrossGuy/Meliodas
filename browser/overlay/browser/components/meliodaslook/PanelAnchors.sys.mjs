const SMALLEST_ANCHOR_PX = 8;
const TOOLBARS = "#navigator-toolbox";
const ADDRESS = "#urlbar-container";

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
    if (!anchor?.closest?.(TOOLBARS) || isShown(anchor)) {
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
}
