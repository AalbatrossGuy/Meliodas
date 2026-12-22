export const PRIMARY_GROUPS = [
  ["appMenu-new-window-button2", "appMenu-new-private-window-button2"],
  [
    "appMenu-bookmarks-button",
    "appMenu-history-button",
    "appMenu-downloads-button",
    "appMenu-meliodas-boar-button",
  ],
  [
    "appMenu-find-button2",
    "appMenu-meliodas-dashboard-button",
    "appMenu-settings-button",
  ],
];

export const LEADING_MORE_ROWS = [
  "appMenu-new-tab-button2",
  "appMenu-meliodas-reload-button",
  "appMenu-meliodas-bookmark-button",
  "appMenu-meliodas-sync-button",
  "appMenu-meliodas-sidebar-button",
];

export const SHORTCUT_KEYS = {
  "appMenu-bookmarks-button": "manBookmarkKb",
  "appMenu-history-button": "showAllHistoryKb",
};

export const ADDED_ROWS = [
  {
    id: "appMenu-meliodas-boar-button",
    l10nId: "menu-passwords",
    run: (window, boar) => boar.triggerAction(window),
  },
  {
    id: "appMenu-meliodas-dashboard-button",
    l10nId: "menu-dashboard",
    run: window => window.openTrustedLinkIn("about:protections", "tab"),
  },
  {
    id: "appMenu-meliodas-reload-button",
    l10nId: "menu-reload",
    key: "key_reload",
    run: window => window.BrowserCommands.reload(),
  },
  {
    id: "appMenu-meliodas-bookmark-button",
    l10nId: "menu-bookmark-page",
    key: "addBookmarkAsKb",
    run: window =>
      window.document.getElementById("Browser:AddBookmarkAs").doCommand(),
  },
  {
    id: "appMenu-meliodas-sync-button",
    l10nId: "menu-sync",
    run: window => window.openTrustedLinkIn("about:meliodas-sync", "tab"),
  },
  {
    id: "appMenu-meliodas-sidebar-button",
    l10nId: "menu-sidebar",
    run: window => window.SidebarController.handleToolbarButtonClick(),
  },
];
