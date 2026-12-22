import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasDownloads.ftl");

Preferences.addAll([{ id: "meliodas.downloads.verify", type: "bool" }]);

Preferences.addSetting({
  id: "downloadChecks",
  pref: "meliodas.downloads.verify",
});

SettingGroupManager.registerGroups({
  downloadChecks: {
    l10nId: "download-checks-group",
    headingLevel: 2,
    items: [
      {
        id: "downloadChecks",
        l10nId: "download-checks-toggle",
        control: "moz-toggle",
      },
    ],
  },
});
