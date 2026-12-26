import {
  iconAddress,
  navigationEntries,
  SETTINGS_PAGES,
} from "chrome://browser/content/meliodaslook/settingsNavigation.mjs";
import { KEYBIND_GROUP_IDS } from "chrome://browser/content/meliodaslook/keybindGroupIds.mjs";
import { followNewNames } from "chrome://browser/content/preferences/config/settings-names.mjs";

const CONFIG = "chrome://browser/content/preferences/config";
const NEW_BUTTON = "moz-page-nav-button";
const SEARCH_LINK = "#find=";

function page(id, modules, groupIds) {
  const [l10nId, icon] = SETTINGS_PAGES[id];
  return {
    l10nId,
    iconSrc: iconAddress(icon),
    module: modules.map(name => `${CONFIG}/${name}.mjs`),
    groupIds,
  };
}

const PAGES = {
  appearance: page(
    "appearance",
    ["appearance", "colors", "accessibility"],
    [
      "appearance",
      "colors",
      "extensionLook",
      "browserIconEntry",
      "windowDensity",
      "fonts",
      "zoom",
      "contrast",
      "motionAndLink",
    ]
  ),
  tabLayout: page(
    "tabLayout",
    ["tabs-browsing"],
    ["browserLayout"]
  ),
  home: page(
    "home",
    ["home-startup", "new-tab"],
    ["homepage", "newTabGreeting", "newTabDate", "newTabFavourites", "home"]
  ),
  keybinds: page("keybinds", ["keybinds"], KEYBIND_GROUP_IDS),
  tabsBrowsing: page(
    "tabsBrowsing",
    ["tabs-browsing", "accessibility", "languages"],
    [
      "tabs",
      "pageNavigation",
      "keyboardAndScrolling",
      "media",
      "browserLanguage",
      "websiteLanguage",
      "translations",
      "spellCheck",
    ]
  ),
  search: page(
    "search",
    ["search"],
    [
      "defaultEngine",
      "searchShortcuts",
      "searchSuggestions",
      "firefoxSuggest",
      "searchTuning",
    ]
  ),
  downloads: page(
    "downloads",
    ["downloads", "forms", "paperwork"],
    [
      "downloads",
      "downloadChecks",
      "homeShelf",
      "photoLocation",
      "meliodasForms",
      "paperwork",
      "applications",
    ]
  ),
  privacy: page(
    "privacy",
    ["privacy"],
    [
      "securityPrivacyStatus",
      "securityPrivacyWarnings",
      "etpStatus",
      "builtInTools",
      "leakGuard",
      "siteFixes",
      "cookiesAndSiteData",
      "history",
      "nonTechnicalPrivacy",
      "handover",
      "dnsOverHttps",
      "connectionLink",
    ]
  ),
  permissionsData: page(
    "permissionsData",
    ["permissions-data"],
    ["notificationsEntry", "permissions"]
  ),
  passwordsAutofill: page(
    "passwordsAutofill",
    ["own-passwords"],
    ["passwordManager", "ownPasswords", "builtInPasswords", "builtInForms", "primaryPassword"]
  ),
  transparency: page(
    "transparency",
    ["transparency"],
    ["transparencyAnswer", "transparencyFacts", "transparencyLog"]
  ),
  sync: page(
    "sync",
    ["account-sync", "accounts"],
    ["meliodasSync", "accounts", "importBrowserData", "profiles", "backup"]
  ),
  system: page(
    "system",
    ["home-startup", "tabs-browsing", "editor"],
    [
      "startupHome",
      "defaultBrowserHome",
      "performance",
      "meliodasEditor",
    ]
  ),
  about: page(
    "about",
    ["about-meliodas", "about-firefox"],
    [
      "aboutHero",
      "updates",
      "aboutDetails",
      "aboutLinks",
      "aboutParts",
      "aboutMaker",
    ]
  ),
};

const NEW_PARENTS = {
  translations: "tabsBrowsing",
};

const MOVED_PAGES = {
  accessibility: "appearance",
  ai: "system",
  languages: "tabsBrowsing",
};

const MOVED_SECTIONS = {
  "appearance-layout": "tabLayout",
  "tabsBrowsing-layout": "tabLayout",
  "tabsBrowsing-performance": "system",
};

const WITHOUT_PAGE = [
  "moreFromMozilla",
  "manageMemories",
  "personalizeSmartWindow",
  ...Object.keys(MOVED_PAGES),
];

export const REMOVED_GROUPS = [
  "dataCollection",
  "recommendations",
  "relatedSettings",
  "referrals",
  "defaultBrowserSync",
  "account",
  "accountDisabled",
  "sync",
  "ipprotection",
  "addressBarNavigation",
  "keyboardShortcuts",
];

function openExtensions() {
  window.location.assign("about:addons");
}

function buildNavigation() {
  const navigation = document.getElementById("categories");
  const oldButtons = navigation.querySelectorAll(
    `${NEW_BUTTON}:not([slot], [hidden], .hidden-category), #nav-separator`
  );
  oldButtons[0].before(...navigationEntries({ extensions: openExtensions }));
  oldButtons.forEach(button => button.remove());
}

function takeSearchFromLink() {
  const { hash } = window.location;
  if (!hash.startsWith(SEARCH_LINK)) {
    return;
  }
  const query = decodeURIComponent(hash.slice(SEARCH_LINK.length));
  history.replaceState(null, "", "#appearance");
  const showResults = () => {
    const { searchInput } = window.gSearchResultsPane;
    searchInput.value = query;
    window.gSearchResultsPane.searchFunction({ target: searchInput });
  };
  document.addEventListener("Initialized", showResults, { once: true });
}

export const SettingsPages = {
  ids: Object.keys(PAGES),

  arrange(upstreamPanes) {
    window.MozXULElement.insertFTLIfNeeded("browser/meliodasSettings.ftl");
    followNewNames();
    buildNavigation();
    takeSearchFromLink();
    const others = Object.entries(upstreamPanes)
      .filter(([id]) => !(id in PAGES) && !WITHOUT_PAGE.includes(id))
      .map(([id, pane]) => [
        id,
        id in NEW_PARENTS ? { ...pane, parent: NEW_PARENTS[id] } : pane,
      ]);
    return { ...PAGES, ...Object.fromEntries(others) };
  },

  currentPlace({ category, subcategory }) {
    const moved =
      MOVED_SECTIONS[`${category}-${subcategory}`] ?? MOVED_PAGES[category];
    return { category: moved ?? category, subcategory };
  },
};
