import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

window.MozXULElement.insertFTLIfNeeded("browser/meliodasSettings.ftl");

Preferences.addAll([{ id: "spellchecker.dictionary", type: "string" }]);

Preferences.addSetting({
  id: "spellingDictionary",
  pref: "spellchecker.dictionary",
  get: dictionaries => dictionaries.split(",")[0],
});

function installedDictionaries() {
  const codes = Cc["@mozilla.org/spellchecker/engine;1"]
    .getService(Ci.mozISpellCheckingEngine)
    .getDictionaryList();
  const names = Services.intl.getLocaleDisplayNames(undefined, codes);
  return codes
    .map((value, index) => ({ value, name: names[index] }))
    .sort((first, second) => first.name.localeCompare(second.name));
}

export const spellingDictionary = {
  id: "spellingDictionary",
  l10nId: "settings-spelling-dictionary",
  control: "moz-select",
  options: installedDictionaries().map(({ value, name }) => ({
    value,
    controlAttrs: { label: name },
  })),
};
