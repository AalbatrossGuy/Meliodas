import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

const LAYOUT_PREF = "meliodas.tabs.layout";
const GLASS_PREF = "meliodas.sidebar.glass";
const AUTO_HIDE_PREF = "meliodas.sidebar.autoHide";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const PICTURES = "chrome://browser/content/meliodaslook/icons";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

Preferences.addAll([
  { id: LAYOUT_PREF, type: "string" },
  { id: GLASS_PREF, type: "bool" },
  { id: AUTO_HIDE_PREF, type: "bool" },
]);

const usesVerticalTabs = () => Services.prefs.getBoolPref(VERTICAL_TABS_PREF);

function followTabOrientation(emitChange) {
  Services.prefs.addObserver(VERTICAL_TABS_PREF, emitChange);
  const stop = () =>
    Services.prefs.removeObserver(VERTICAL_TABS_PREF, emitChange);
  window.addEventListener("unload", stop, { once: true });
  return stop;
}

Preferences.addSetting({
  id: "meliodasTabLayout",
  pref: LAYOUT_PREF,
  setup: followTabOrientation,
  visible: () => !usesVerticalTabs(),
});

Preferences.addSetting({
  id: "meliodasSidebarGlass",
  pref: GLASS_PREF,
  setup: followTabOrientation,
  visible: () => usesVerticalTabs() && AppConstants.platform !== "linux",
});

Preferences.addSetting({
  id: "meliodasSidebarAutoHide",
  pref: AUTO_HIDE_PREF,
  setup: followTabOrientation,
  visible: usesVerticalTabs,
});

const layoutOption = (value, l10nId) => ({
  value,
  l10nId,
  controlAttrs: {
    class: "setting-chooser-item",
    imagesrc: `${PICTURES}/tab-layout-${value}.svg`,
  },
});

export const TAB_LAYOUT_ITEMS = [
  {
    id: "meliodasTabLayout",
    l10nId: "look-tab-layout",
    control: "moz-visual-picker",
    options: [
      layoutOption("row", "look-tab-layout-row"),
      layoutOption("list", "look-tab-layout-list"),
      layoutOption("in-tab", "look-tab-layout-in-tab"),
      layoutOption("growing", "look-tab-layout-growing"),
      layoutOption("two-lines", "look-tab-layout-two-lines"),
    ],
  },
  {
    id: "meliodasSidebarGlass",
    l10nId: "look-sidebar-glass",
    control: "moz-toggle",
  },
  {
    id: "meliodasSidebarAutoHide",
    l10nId: "look-sidebar-auto-hide",
    control: "moz-toggle",
  },
];
