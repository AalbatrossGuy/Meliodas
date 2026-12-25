import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { BuiltInTools } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs"
);

const settingId = tool => `builtInTool${tool.name}`;

for (const tool of BuiltInTools.all) {
  Preferences.addSetting({
    id: settingId(tool),
    visible: () => Boolean(WebExtensionPolicy.getByID(tool.extensionId)),
    getControlConfig: config => ({
      ...config,
      l10nArgs: {
        name: tool.name,
        realName: tool.realName,
        credit: tool.credit,
        version: WebExtensionPolicy.getByID(tool.extensionId)?.version ?? "",
      },
    }),
    onUserClick: () =>
      BuiltInTools.openSettings(
        tool,
        window.browsingContext.topChromeWindow
      ),
  });
}

function lookSwitch({ lookPref, ownName, realName }) {
  const id = `ownLook-${lookPref}`;
  Preferences.addAll([{ id: lookPref, type: "bool" }]);
  Preferences.addSetting({ id, pref: lookPref });
  return {
    id,
    l10nId: "built-in-tools-look-item",
    l10nArgs: { ownName, realName },
    control: "moz-toggle",
  };
}

SettingGroupManager.registerGroups({
  extensionLook: {
    l10nId: "built-in-tools-look-group",
    headingLevel: 2,
    items: BuiltInTools.all.map(lookSwitch),
  },
  builtInTools: {
    l10nId: "built-in-tools-group",
    headingLevel: 2,
    items: [
      {
        id: "builtInToolsList",
        control: "moz-box-group",
        items: BuiltInTools.all.map(tool => ({
          id: settingId(tool),
          l10nId: "built-in-tools-item",
          l10nArgs: { name: "", realName: "", credit: "", version: "" },
          control: "moz-box-button",
          iconSrc: tool.icon,
        })),
      },
    ],
  },
});

Preferences.addSetting({ id: "builtInToolsList" });
