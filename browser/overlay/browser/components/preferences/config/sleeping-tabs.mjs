import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

const SLEEP_PREF = "meliodas.tabs.sleep";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

Preferences.add({ id: SLEEP_PREF, type: "bool" });
Preferences.addSetting({ id: "meliodasSleepingTabs", pref: SLEEP_PREF });

export const SLEEPING_TAB_ITEMS = [
  {
    id: "meliodasSleepingTabs",
    l10nId: "look-sleeping-tabs",
    control: "moz-toggle",
  },
];
