const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AddonManager: "resource://gre/modules/AddonManager.sys.mjs",
});

const CHOICE_PREF = "layout.css.prefers-color-scheme.content-override";
const FOLLOW_SYSTEM = 2;
const USES_DARK_PREF = "ui.systemUsesDarkTheme";
const ACTIVE_THEME_PREF = "extensions.activeThemeID";
const OWN_LOOK = "default-theme@mozilla.org";
const USES_DARK_BY_CHOICE = new Map([
  [0, 1],
  [1, 0],
]);

function followChoice() {
  const choice = Services.prefs.getIntPref(CHOICE_PREF, FOLLOW_SYSTEM);
  const usesDark = USES_DARK_BY_CHOICE.get(choice);
  if (usesDark === undefined) {
    Services.prefs.clearUserPref(USES_DARK_PREF);
  } else {
    Services.prefs.setIntPref(USES_DARK_PREF, usesDark);
  }
}

async function leaveOldTheme() {
  if (Services.prefs.getStringPref(ACTIVE_THEME_PREF, OWN_LOOK) !== OWN_LOOK) {
    const ownLook = await lazy.AddonManager.getAddonByID(OWN_LOOK);
    await ownLook.enable();
  }
}

export const WindowColors = {
  init() {
    Services.prefs.addObserver(CHOICE_PREF, followChoice);
    followChoice();
    leaveOldTheme().catch(console.error);
  },
};
