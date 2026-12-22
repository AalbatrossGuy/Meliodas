import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const TOGGLES = [
  {
    id: "formsDraftNet",
    pref: "meliodas.forms.draftNet",
    l10nId: "forms-setting-draft-net",
  },
  {
    id: "formsKeepDrafts",
    pref: "meliodas.forms.keepDrafts",
    l10nId: "forms-setting-keep-drafts",
    needs: "formsDraftNet",
  },
  {
    id: "formsWhyWontSend",
    pref: "meliodas.forms.whyWontSend",
    l10nId: "forms-setting-why-wont-send",
  },
  {
    id: "formsCutOffWarning",
    pref: "meliodas.forms.cutOffWarning",
    l10nId: "forms-setting-cut-off",
  },
  {
    id: "formsPasteAnyway",
    pref: "meliodas.forms.pasteAnyway",
    l10nId: "forms-setting-paste-anyway",
  },
];

window.MozXULElement.insertFTLIfNeeded("browser/meliodasForms.ftl");

Preferences.addAll(TOGGLES.map(({ pref }) => ({ id: pref, type: "bool" })));

for (const { id, pref, needs } of TOGGLES) {
  const dependency = needs
    ? { deps: [needs], disabled: deps => !deps[needs].value }
    : {};
  Preferences.addSetting({ id, pref, ...dependency });
}

SettingGroupManager.registerGroups({
  meliodasForms: {
    l10nId: "forms-group",
    headingLevel: 2,
    items: TOGGLES.map(({ id, l10nId }) => ({
      id,
      l10nId,
      control: "moz-toggle",
    })),
  },
});
