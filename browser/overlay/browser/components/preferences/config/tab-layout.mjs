import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

const LAYOUT_PREF = "meliodas.tabs.layout";
const GLASS_PREF = "meliodas.sidebar.glass";
const SHOWS_PREF = "meliodas.sidebar.shows";
const OPENS_PREF = "meliodas.sidebar.opens";
const PEEK_BUTTON_PREF = "meliodas.sidebar.peekButton";
const ADDRESS_PREF = "meliodas.address.opens";
const PEEK_BUTTONS = ["strip", "edge", "round", "grip", "corner", "icons"];
const PEEK_OPTIONS =
  "#meliodasSidebarOpens moz-radio, #meliodasPeekButton moz-visual-picker-item";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const PICTURES = "chrome://browser/content/meliodaslook/icons";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

Preferences.addAll([
  { id: LAYOUT_PREF, type: "string" },
  { id: GLASS_PREF, type: "bool" },
  { id: SHOWS_PREF, type: "string" },
  { id: OPENS_PREF, type: "string" },
  { id: PEEK_BUTTON_PREF, type: "string" },
  { id: ADDRESS_PREF, type: "string" },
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
  id: "meliodasAddressOpens",
  pref: ADDRESS_PREF,
  deps: ["meliodasTabLayout"],
  setup: followTabOrientation,
  visible: ({ meliodasTabLayout }) =>
    !usesVerticalTabs() && meliodasTabLayout.value === "row",
});

Preferences.addSetting({
  id: "meliodasSidebarShows",
  pref: SHOWS_PREF,
  setup: followTabOrientation,
  visible: usesVerticalTabs,
});

const turnPeekOn = () => Services.prefs.setStringPref(SHOWS_PREF, "peek");

document.addEventListener("click", ({ target }) => {
  if (target.closest(PEEK_OPTIONS)) {
    turnPeekOn();
  }
});

for (const [id, pref] of [
  ["meliodasSidebarOpens", OPENS_PREF],
  ["meliodasPeekButton", PEEK_BUTTON_PREF],
]) {
  Preferences.addSetting({
    id,
    pref,
    setup: followTabOrientation,
    visible: usesVerticalTabs,
    onUserChange: turnPeekOn,
  });
}

const pictureOption = (value, l10nId, picture) => ({
  value,
  l10nId,
  controlAttrs: {
    class: "setting-chooser-item",
    imagesrc: `${PICTURES}/${picture}.svg`,
  },
});

const layoutOption = (value, l10nId) =>
  pictureOption(value, l10nId, `tab-layout-${value}`);

const radioGroup = (id, l10nId, values) => ({
  id,
  l10nId,
  control: "moz-radio-group",
  options: values.map(value => ({ value, l10nId: `${l10nId}-${value}` })),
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
      layoutOption("classic", "look-tab-layout-classic"),
    ],
  },
  radioGroup("meliodasAddressOpens", "look-address-opens", ["popup", "field"]),
  {
    id: "meliodasSidebarGlass",
    l10nId: "look-sidebar-glass",
    control: "moz-toggle",
  },
  radioGroup("meliodasSidebarShows", "look-sidebar-shows", [
    "always",
    "peek",
    "hidden",
  ]),
  radioGroup("meliodasSidebarOpens", "look-sidebar-opens", ["beside", "over"]),
  {
    id: "meliodasPeekButton",
    l10nId: "look-peek-button",
    control: "moz-visual-picker",
    options: PEEK_BUTTONS.map(value =>
      pictureOption(value, `look-peek-button-${value}`, `peek-${value}`)
    ),
  },
];
