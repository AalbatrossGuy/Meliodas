import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const NEW_NAMES = {
  "appearance-group2": "settings-name-light-or-dark",
  "appearance-window-density-group": "settings-name-toolbar-size",
  "preferences-contrast-control-group": "settings-name-colors",
  "preferences-contrast-control-radio-group": "settings-name-own-colors",
  "motion-and-link-group": "settings-name-links-and-motion",
  "keyboard-and-scrolling-group": "settings-name-keyboard",
  "browsing-use-full-keyboard-navigation": "settings-name-tab-key",
  "browsing-media-control": "settings-name-media-keys",
  "browsing-use-autoscroll": "settings-name-middle-button",
  "page-navigation-group": "settings-name-reading",
  "browsing-use-cursor-navigation": "settings-name-text-cursor",
  "browsing-search-on-start-typing": "settings-name-find-as-you-type",
  "settings-media-group": "settings-name-video",
  "browsing-picture-in-picture-toggle-enabled-2": "settings-name-floating-video",
  "browsing-picture-in-picture-enable-when-switching-tabs":
    "settings-name-float-on-switch",
  "play-drm-content": "settings-name-protected-video",
  "ctrl-tab-recently-used-order": "settings-name-recent-tabs-first",
  "browser-containers-enabled-2": "settings-name-container-tabs",
  "search-one-click-header-3": "settings-name-other-engines",
  "search-suggestions-header-2": "settings-name-suggestions",
  "addressbar-navigation-group": "settings-name-results-list",
  "download-checks-group": "settings-name-download-checks",
  "preferences-etp-status-header": "settings-name-tracker-blocking",
  "dns-over-https-group2": "settings-name-private-lookup",
  "preferences-connection-link-section": "settings-name-connections",
  "non-technical-privacy-heading": "settings-name-requests",
  "handover-group": "settings-name-new-owners",
  "permissions-localhost2": "settings-name-apps-here",
  "permissions-local-network2": "settings-name-network-devices",
  "permissions-block-popups2": "settings-name-pop-ups",
  "accounts-group": "settings-name-your-accounts",
  "update-application-heading": "updates-group",
};

const REMOVED_ITEMS = new Set([
  "alwaysCheckDefault",
  "addressBarNavigationLink",
  "keyboardCustomkeysLink",
  "keyboardLinksBoxGroup",
  "linkPreviewEnabled",
  "spellCheckPromo",
  "topSitesSuggestion",
  "xrSettingsButton",
]);

const FORMER_PAGE_NAMES = {
  fonts: "preferences-accessibility-header.heading",
  browserLanguage: "preferences-languages-header3.heading",
  appearance: "preferences-appearance-header.heading",
};

function addSearchName(config, name) {
  const attributes = config.controlAttrs ?? {};
  const names = [attributes["search-l10n-ids"], name].filter(Boolean);
  config.controlAttrs = { ...attributes, "search-l10n-ids": names.join(",") };
}

function rename(config, firstItem) {
  const newName = NEW_NAMES[config.l10nId];
  if (newName) {
    addSearchName(firstItem ?? config, `${config.l10nId}.label`);
    config.l10nId = newName;
  }
}

function renameItems(config) {
  for (const item of [...(config.items ?? []), ...(config.options ?? [])]) {
    rename(item);
    renameItems(item);
  }
}

function removeItems(config) {
  if (config.items) {
    config.items = config.items.filter(({ id }) => !REMOVED_ITEMS.has(id));
    config.items.forEach(removeItems);
  }
}

function simplifyGroup(groupId) {
  const group = SettingGroupManager.get(groupId);
  removeItems(group);
  const [firstItem] = group.items ?? [];
  renameItems(group);
  rename(group, firstItem);
  if (firstItem && groupId in FORMER_PAGE_NAMES) {
    addSearchName(firstItem, FORMER_PAGE_NAMES[groupId]);
  }
}

export function followNewNames() {
  for (const groupId of SettingGroupManager._data.keys()) {
    simplifyGroup(groupId);
  }
  SettingGroupManager.onRegister(simplifyGroup);
}
