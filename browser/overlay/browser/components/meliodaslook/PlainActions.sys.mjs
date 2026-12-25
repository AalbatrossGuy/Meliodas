const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  ShortcutUtils: "resource://gre/modules/ShortcutUtils.sys.mjs",
});

const IS_MAC = Services.appinfo.OS === "Darwin";
const LIGHT_OR_DARK_PREF =
  "layout.css.prefers-color-scheme.content-override";
const DARK = 0;
const LIGHT = 1;
const SHORTCUTS = {
  screenshot: "key_screenshot",
  clear: IS_MAC ? "key_sanitize_mac" : "key_sanitize",
  downloads: "key_openDownloads",
  bookmarks: "manBookmarkKb",
  extensions: "key_openAddons",
  settings: "key_preferencesCmdMac",
  private: "key_privatebrowsing",
  print: "printKb",
};
const KEPT = [
  "screenshot",
  "clear",
  "downloads",
  "bookmarks",
  "logins",
  "extensions",
  "settings",
  "private",
  "print",
  "translate",
];

const topWindow = () => lazy.BrowserWindowTracker.getTopWindow();
const isDark = () =>
  topWindow().matchMedia("(prefers-color-scheme: dark)").matches;

const OWN_ACTIONS = {
  history: {
    icon: "chrome://browser/skin/history.svg",
    onPick: (_context, { browserWindow }) =>
      browserWindow.PlacesCommandHook.showPlacesOrganizer("History"),
  },
  theme: {
    icon: "chrome://browser/content/meliodaslook/icons/settings-appearance.svg",
    onPick: () =>
      Services.prefs.setIntPref(LIGHT_OR_DARK_PREF, isDark() ? LIGHT : DARK),
  },
};

function shortcutText(name) {
  const key = topWindow()?.document.getElementById(SHORTCUTS[name]);
  const text = key ? lazy.ShortcutUtils.prettifyShortcut(key) : "";
  return IS_MAC ? text.replace("Backspace", "⌫") : text;
}

function plain(name, action) {
  return {
    ...action,
    l10nCommands: [`actions-words-${name}`],
    get label() {
      return name === "theme" && isDark()
        ? "actions-theme-light"
        : `actions-${name}`;
    },
    get shortcut() {
      return shortcutText(name);
    },
  };
}

export const PlainActions = {
  choose(everyAction) {
    const actions = { ...OWN_ACTIONS };
    for (const name of KEPT) {
      actions[name] = everyAction[name];
    }
    return Object.fromEntries(
      Object.entries(actions).map(([name, action]) => [
        name,
        plain(name, action),
      ])
    );
  },
};
