import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";
import "chrome://browser/content/meliodastransparency/elements.mjs";

const PARTS = {
  transparencyAnswer: ["transparency-answer"],
  transparencyFacts: ["transparency-facts"],
  transparencyLog: ["transparency-log", "transparency-log-group"],
};

window.MozXULElement.insertFTLIfNeeded("browser/meliodasAudit.ftl");
window.MozXULElement.insertFTLIfNeeded("browser/meliodasTransparency.ftl");

for (const [id, [control, l10nId]] of Object.entries(PARTS)) {
  Preferences.addSetting({ id });
  SettingGroupManager.registerGroups({
    [id]: {
      ...(l10nId && { l10nId, headingLevel: 2 }),
      items: [{ id, control }],
    },
  });
}
