COVERED_PARTS = """
const root = document.documentElement;
const LIST_ITEMS = "tab:not([pinned]), #tabs-newtab-button";
const boxOf = element => element.getBoundingClientRect();
const field = boxOf(document.getElementById("urlbar-container"));
const list = boxOf(document.getElementById("tabbrowser-arrowscrollbox"));
const parts = [
  ...gBrowser.visibleTabs,
  ...document.querySelectorAll(
    `#navigator-toolbox :is(toolbarbutton, .meliodas-tool),
     #tabs-newtab-button, #vertical-tabs-newtab-button,
     #meliodas-site-open, #meliodas-peek`
  ),
];
const isReached = part => {
  const box = boxOf(part);
  const isAddress = part.id === "meliodas-site-open";
  const right = isAddress ? Math.min(box.right, field.right) : box.right;
  const [across, down] = [(box.left + right) / 2, (box.top + box.bottom) / 2];
  const isScrolledAway = part.matches(LIST_ITEMS) &&
    (down < list.top || down > list.bottom);
  if (!box.width || across < 0 || isScrolledAway) {
    return true;
  }
  return part.contains(document.elementFromPoint(across, down));
};
const isUsable = part =>
  part.checkVisibility({ visibilityProperty: true, opacityProperty: true });
const usable = parts.filter(isUsable);
return {
  count: usable.length,
  covered: usable.filter(part => !isReached(part)).map(part => part.id),
};
"""

DRAG_AREAS = """
const pattern = /-moz-window-dragging: ([a-z-]+)/;
const areas = { drag: [], "no-drag": [] };
const add = (element, pseudo = "") => {
  const kind = InspectorUtils.getMatchingCSSRules(element, pseudo)
    .map(rule => rule.style?.cssText.match(pattern)?.[1])
    .filter(Boolean).at(-1);
  const drawn = pseudo
    ? InspectorUtils.getChildrenForNode(element, true, false).find(child =>
        child.nodeName === `_moz_generated_content_${pseudo.slice(2)}`)
    : element;
  if (!areas[kind] || !drawn?.checkVisibility({ visibilityProperty: true })) {
    return;
  }
  const { left, top, right, bottom } = drawn.getBoundingClientRect();
  const isFoldedAway = element.closest("toolbar[inactive]");
  if (right > left && bottom > top && !isFoldedAway) {
    const name = `${element.id || element.className}${pseudo}`;
    areas[kind].push({ name, left, top, right, bottom });
  }
};
for (const element of document.querySelectorAll("*")) {
  ["", "::before", "::after"].forEach(pseudo => add(element, pseudo));
}
const isOver = (one, other) =>
  one.left < other.right - 1 && other.left < one.right - 1 &&
  one.top < other.bottom - 1 && other.top < one.bottom - 1;
return {
  lowest: Math.max(...areas.drag.map(({ bottom }) => bottom)),
  controls: areas["no-drag"]
    .filter(control => areas.drag.some(area => isOver(area, control)))
    .map(({ name }) => name),
};
"""

SITE_ICON_OFFSET = """
const middle = element => {
  const { left, width } = element.getBoundingClientRect();
  return left + width / 2;
};
const icons = ["trust-icon", "meliodas-site-icon"]
  .map(id => document.getElementById(id))
  .filter(icon => icon.checkVisibility({ visibilityProperty: true }));
const field = document.getElementById("urlbar-container");
return icons.map(icon => middle(icon) - middle(field));
"""
