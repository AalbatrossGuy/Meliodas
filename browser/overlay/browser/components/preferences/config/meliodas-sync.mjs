import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const SYNC_PAGE = "about:meliodas-sync";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

Preferences.addSetting({
  id: "meliodasSyncOpen",
  onUserClick: () =>
    window.browsingContext.topChromeWindow.openTrustedLinkIn(SYNC_PAGE, "tab"),
});

SettingGroupManager.registerGroups({
  meliodasSync: {
    l10nId: "look-sync",
    headingLevel: 2,
    items: [
      {
        id: "meliodasSyncOpen",
        l10nId: "look-sync-open",
        control: "moz-box-button",
      },
    ],
  },
});
