import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const TOGGLES = [
  {
    id: "leakGuardBlockScrambled",
    pref: "meliodas.leakGuard.blockScrambled",
    l10nId: "leak-guard-block-scrambled",
  },
  {
    id: "leakGuardBlockReadable",
    pref: "meliodas.leakGuard.blockReadable",
    l10nId: "leak-guard-block-readable",
  },
];

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLeakGuard.ftl");

Preferences.addAll(TOGGLES.map(({ pref }) => ({ id: pref, type: "bool" })));

for (const { id, pref } of TOGGLES) {
  Preferences.addSetting({ id, pref });
}

SettingGroupManager.registerGroups({
  leakGuard: {
    l10nId: "leak-guard-group",
    headingLevel: 2,
    items: TOGGLES.map(({ id, l10nId }) => ({
      id,
      l10nId,
      control: "moz-toggle",
    })),
  },
});
