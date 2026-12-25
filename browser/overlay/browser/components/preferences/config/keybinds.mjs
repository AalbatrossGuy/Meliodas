import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";
import {
  KEYBIND_GROUP_NAMES,
  keybindGroupId,
  TOOLBAR_GROUP,
} from "chrome://browser/content/meliodaslook/keybindGroupIds.mjs";
import "chrome://browser/content/meliodaslook/keybindLists.mjs";
import "chrome://browser/content/meliodaslook/keybindToolbar.mjs";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasKeybinds.ftl");

function groupConfig(name) {
  const id = `keybindList-${name}`;
  Preferences.addSetting({ id });
  return {
    l10nId: `keybind-group-${name}`,
    headingLevel: 2,
    items: [
      { id, control: "keybind-list", controlAttrs: { group: name } },
    ],
  };
}

Preferences.addSetting({ id: TOOLBAR_GROUP });

SettingGroupManager.registerGroups({
  [TOOLBAR_GROUP]: {
    card: "never",
    items: [{ id: TOOLBAR_GROUP, control: "keybind-toolbar" }],
  },
  ...Object.fromEntries(
    KEYBIND_GROUP_NAMES.map(name => [keybindGroupId(name), groupConfig(name)])
  ),
});
