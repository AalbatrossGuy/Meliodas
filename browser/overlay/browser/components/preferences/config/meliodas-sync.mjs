import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { SyncScheduler } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncScheduler.sys.mjs"
);

const { SyncSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs"
);

const SYNC_PAGE = "about:meliodas-sync";
const CONNECTION_PREF = "meliodas.sync.connectionMinutes";
const CONNECTION_CHOICES = [5, 15, 30, 60];

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

Preferences.add({ id: CONNECTION_PREF, type: "int" });
Preferences.addSetting({
  id: "meliodasSyncConnection",
  pref: CONNECTION_PREF,
  visible: () => SyncScheduler.isInUse && SyncSettings.isServerUsed,
});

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
      {
        id: "meliodasSyncConnection",
        l10nId: "look-sync-connection",
        control: "moz-select",
        options: CONNECTION_CHOICES.map(minutes => ({
          value: minutes,
          l10nId: "look-sync-connection-minutes",
          l10nArgs: { minutes },
        })),
      },
    ],
  },
});
