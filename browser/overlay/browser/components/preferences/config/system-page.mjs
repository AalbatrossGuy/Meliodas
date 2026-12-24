import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

Preferences.addSetting({
  id: "smartFeaturesOpen",
  onUserClick: event => {
    event.preventDefault();
    window.gotoPref("paneAi");
  },
});

SettingGroupManager.registerGroups({
  smartFeatures: {
    l10nId: "settings-smart-features",
    headingLevel: 2,
    items: [
      {
        id: "smartFeaturesOpen",
        l10nId: "settings-smart-features-open",
        control: "moz-box-button",
      },
    ],
  },
});
