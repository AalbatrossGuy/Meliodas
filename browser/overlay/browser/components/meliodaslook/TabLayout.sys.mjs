import { LayoutMotion } from "moz-src:///browser/components/meliodaslook/LayoutMotion.sys.mjs";

const LAYOUT_PREF = "meliodas.tabs.layout";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const DEFAULT_LAYOUT = "row";
const CLASSIC_LAYOUT = "classic";
const STRIP_LAYOUTS = new Set([
  DEFAULT_LAYOUT,
  "in-tab",
  "growing",
  "two-lines",
  CLASSIC_LAYOUT,
]);
const PAGE_BUTTONS = "#page-action-buttons :is([role='button'], toolbarbutton)";

export function tabLayout() {
  if (Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false)) {
    return "side";
  }
  const chosen = Services.prefs.getStringPref(LAYOUT_PREF, DEFAULT_LAYOUT);
  return chosen === "list" || STRIP_LAYOUTS.has(chosen)
    ? chosen
    : DEFAULT_LAYOUT;
}

export class TabLayout {
  #root;
  #motion;
  #addressField;
  #pageButtons;

  constructor(window) {
    this.#root = window.document.documentElement;
    this.#motion = new LayoutMotion(window);
    this.#addressField = window.gURLBar.inputField;
    this.#pageButtons = window.document.querySelectorAll(PAGE_BUTTONS);
    for (const pref of [LAYOUT_PREF, VERTICAL_TABS_PREF]) {
      Services.prefs.addObserver(pref, this);
    }
    window.addEventListener("unload", () => this.#stop(), { once: true });
    this.#apply(tabLayout());
  }

  observe(_subject, _topic, pref) {
    const layout = tabLayout();
    if (pref === LAYOUT_PREF) {
      this.#motion.play(() => this.#apply(layout));
    } else {
      this.#apply(layout);
      this.#motion.turnTabs();
    }
  }

  #apply(layout) {
    this.#root.setAttribute("meliodas-tabs", layout);
    this.#root.toggleAttribute("meliodas-tab-strip", STRIP_LAYOUTS.has(layout));
    const isClassic = layout === CLASSIC_LAYOUT;
    this.#addressField.tabIndex = isClassic ? 0 : -1;
    for (const button of this.#pageButtons) {
      button.setAttribute("keyNav", String(isClassic));
    }
  }

  #stop() {
    for (const pref of [LAYOUT_PREF, VERTICAL_TABS_PREF]) {
      Services.prefs.removeObserver(pref, this);
    }
  }
}
