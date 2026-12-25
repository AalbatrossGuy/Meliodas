const TOOLBARS = "#navigator-toolbox";
const PANEL_INSET_PX = 8;

export function keepPanelsInsideWindow(window, slide) {
  const { document } = window;
  const place = ({ target: panel }) => {
    const anchor = panel.localName === "panel" && panel.anchorNode;
    if (!slide.isClosed || !anchor?.closest?.(TOOLBARS)) {
      return;
    }
    const { top, left, right } = anchor.getBoundingClientRect();
    const isInside = right > 0 && left < window.innerWidth;
    if (isInside && anchor.checkVisibility({ visibilityProperty: true })) {
      return;
    }
    const isAtBottom = top > window.innerHeight / 2;
    const [corner, down] = isAtBottom
      ? ["bottomleft bottomleft", -PANEL_INSET_PX]
      : ["topleft topleft", PANEL_INSET_PX];
    const page = document.getElementById("tabbrowser-tabbox");
    panel.moveToAnchor(page, corner, PANEL_INSET_PX, down, false);
  };
  window.addEventListener("popupshowing", place, { capture: true });
}
