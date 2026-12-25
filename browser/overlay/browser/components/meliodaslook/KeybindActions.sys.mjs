import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { ADDED_ROWS } from "moz-src:///browser/components/meliodaslook/MainMenuRows.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  SavedPages: "moz-src:///browser/components/meliodaspages/SavedPages.sys.mjs",
  TabParking: "moz-src:///browser/components/meliodasparking/TabParking.sys.mjs",
});

const VERTICAL_TABS_PREF = "sidebar.verticalTabs";

function menuAction(id) {
  return ADDED_ROWS.find(row => row.id === id).run;
}

function moveTabs() {
  const isVertical = Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false);
  Services.prefs.setBoolPref(VERTICAL_TABS_PREF, !isVertical);
}

const ACTIONS = {
  key_meliodasMoveTabs: moveTabs,
  key_meliodasParkTab: window => lazy.TabParking.parkCurrent(window),
  key_meliodasParkedTabs: window => lazy.TabParking.showList(window),
  key_meliodasSavePage: window => lazy.SavedPages.saveCurrent(window),
  key_meliodasSavedPages: window => lazy.SavedPages.open(window),
  key_meliodasDashboard: menuAction("appMenu-meliodas-dashboard-button"),
  key_meliodasPasswords: menuAction("appMenu-meliodas-boar-button"),
  key_meliodasSync: menuAction("appMenu-meliodas-sync-button"),
};

if (AppConstants.platform !== "macosx") {
  ACTIONS.key_meliodasSettings = window => window.openPreferences();
}

export function addKeybindActions(window) {
  const { document } = window;
  const keyset = document.createXULElement("keyset");
  keyset.id = "meliodasKeyset";
  for (const [id, run] of Object.entries(ACTIONS)) {
    const key = document.createXULElement("key");
    key.id = id;
    key.addEventListener("command", () => run(window));
    keyset.append(key);
  }
  document.getElementById("mainKeyset").after(keyset);
}
