const ICONS = "chrome://browser/content/meliodaslook/icons";
const NAVIGATION_BUTTON = "moz-page-nav-button";

export const SETTINGS_PAGES = {
  appearance: ["settings-page-look", "settings-appearance"],
  tabLayout: ["settings-page-tab-layout", "settings-tabs"],
  home: ["settings-page-home", "settings-home"],
  keybinds: ["settings-page-keybinds", "settings-keybinds"],
  extensions: ["settings-page-extensions", "settings-extensions"],
  tabsBrowsing: ["settings-page-browsing", "settings-languages"],
  search: ["settings-page-search", "settings-search"],
  downloads: ["settings-page-files", "settings-downloads"],
  privacy: ["settings-page-privacy", "settings-privacy"],
  permissionsData: ["settings-page-permissions", "settings-permissions"],
  passwordsAutofill: ["settings-page-passwords", "settings-passwords"],
  transparency: ["settings-page-transparency", "settings-transparency"],
  sync: ["settings-page-accounts", "settings-sync"],
  system: ["settings-page-system", "settings-system"],
  about: ["settings-page-about", "settings-about"],
};

const HEADINGS = [
  ["settings-heading-yours", ["appearance", "tabLayout", "home", "keybinds", "extensions"]],
  ["settings-heading-everyday", ["tabsBrowsing", "search", "downloads"]],
  ["settings-heading-safety", ["privacy", "permissionsData", "passwordsAutofill", "transparency"]],
  ["settings-heading-computer", ["sync", "system", "about"]],
];

export function iconAddress(name) {
  return `${ICONS}/${name}.svg`;
}

export function viewName(id) {
  return `pane${id[0].toUpperCase()}${id.slice(1)}`;
}

function navigationHeading(l10nId) {
  const heading = document.createElement("h2");
  heading.className = "meliodas-settings-heading";
  document.l10n.setAttributes(heading, l10nId);
  return heading;
}

function navigationButton(id, openPage) {
  const [l10nId, icon] = SETTINGS_PAGES[id];
  const button = document.createElement(NAVIGATION_BUTTON);
  button.id = `category-${id}`;
  button.setAttribute("view", viewName(id));
  button.setAttribute("iconsrc", iconAddress(icon));
  document.l10n.setAttributes(button, `${l10nId}-link`);
  if (openPage[id]) {
    button.addEventListener("change-view", event => {
      event.stopPropagation();
      openPage[id]();
    });
  }
  return button;
}

export function navigationEntries(openPage) {
  return HEADINGS.flatMap(([heading, ids]) => [
    navigationHeading(heading),
    ...ids.map(id => navigationButton(id, openPage)),
  ]);
}
