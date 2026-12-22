const PREF_ROOT = "meliodas.editor.";
const ALLOWED_SITES_PREF = `${PREF_ROOT}scriptAllowedSites`;

export const FONT_SIZES = [11, 12, 13, 14, 16, 18, 20, 24];
export const TAB_SIZES = [2, 4, 8];

const DEFAULTS = {
  fontSize: 13,
  tabSize: 2,
  wrapsLines: false,
  usesVimKeys: false,
  tidiesOnSave: false,
  showsFolders: true,
};

function allowedSites() {
  return JSON.parse(Services.prefs.getStringPref(ALLOWED_SITES_PREF, "[]"));
}

export const EditorSettings = {
  isScriptAllowedOn(site) {
    return allowedSites().includes(site);
  },

  allowScriptOn(site) {
    Services.prefs.setStringPref(
      ALLOWED_SITES_PREF,
      JSON.stringify([...new Set([...allowedSites(), site])])
    );
  },

  all() {
    return Object.fromEntries(
      Object.entries(DEFAULTS).map(([name, fallback]) => [
        name,
        typeof fallback === "boolean"
          ? Services.prefs.getBoolPref(PREF_ROOT + name, fallback)
          : Services.prefs.getIntPref(PREF_ROOT + name, fallback),
      ])
    );
  },

  set(name, value) {
    if (typeof DEFAULTS[name] === "boolean") {
      Services.prefs.setBoolPref(PREF_ROOT + name, value);
    } else {
      Services.prefs.setIntPref(PREF_ROOT + name, value);
    }
  },
};
