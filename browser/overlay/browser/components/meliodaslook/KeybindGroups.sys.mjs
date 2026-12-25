import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { NewTabSettings } from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

const IS_MAC = AppConstants.platform === "macosx";
const TAB_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];

const fixed = (id, ...shortcuts) => ({ id, shortcuts });
const press = (modifiers, main) => ({ modifiers, ...main });
const tabKey = { keycode: "VK_TAB" };
const pageUp = { keycode: "VK_PAGE_UP" };
const pageDown = { keycode: "VK_PAGE_DOWN" };
const onMac = shortcut => (IS_MAC ? [shortcut] : []);

export const KEYBIND_GROUPS = {
  tabs: [
    "key_newNavigatorTab",
    "key_close",
    "key_restoreLastClosedTabOrWindowOrSession",
    "key_undoCloseTab",
    fixed(
      "next-tab",
      press("control", tabKey),
      ...onMac(press("accel,alt", { keycode: "VK_RIGHT" })),
      press("control", pageDown)
    ),
    fixed(
      "previous-tab",
      press("control,shift", tabKey),
      ...onMac(press("accel,alt", { keycode: "VK_LEFT" })),
      press("control", pageUp)
    ),
    fixed("tab-forward", press("control,shift", pageDown)),
    fixed("tab-backward", press("control,shift", pageUp)),
    ...TAB_NUMBERS.map(number => `key_selectTab${number}`),
    "key_selectLastTab",
    "key_searchTabs",
    "key_duplicateTab",
    "key_copyTabURL",
    "key_toggleMute",
    "key_meliodasParkTab",
    "key_meliodasParkedTabs",
    "key_addTabSplitView",
    "key_separateTabSplitView",
    "toggleSidebarKb",
    "key_meliodasMoveTabs",
    "viewOpenTabsSidebarKb",
  ],
  windows: [
    "key_newNavigator",
    "key_privatebrowsing",
    "key_closeWindow",
    "key_undoCloseWindow",
    "key_enterFullScreen",
    "key_enterFullScreen_old",
    "key_enterFullScreen_compat",
    "key_minimizeWindow",
    "key_hideThisAppCmdMac",
    "key_hideOtherAppsCmdMac",
    "key_quitApplication",
  ],
  navigation: [
    "goBackKb",
    "goBackKb2",
    "goForwardKb",
    "goForwardKb2",
    "key_reload",
    "key_reload2",
    "key_reload_skip_cache",
    "key_reload_skip_cache2",
    "key_stop",
    "key_stop_mac",
    "goHome",
    fixed("next-area", { keycode: "VK_F6" }),
    fixed("previous-area", press("shift", { keycode: "VK_F6" })),
  ],
  search: [
    "focusURLBar",
    "focusURLBar2",
    "key_openAddressBar",
    "key_search",
    "key_search2",
    "key_find",
    "key_findAgain",
    "key_findAgain2",
    "key_findPrevious",
    "key_findPrevious2",
    "key_findSelection",
    fixed("quick-find", { key: "/" }),
  ],
  page: [
    "key_fullZoomEnlarge",
    "key_fullZoomReduce",
    "key_fullZoomReset",
    "key_toggleReaderMode",
    "key_togglePictureInPicture",
    "key_screenshot",
    "key_savePage",
    "key_meliodasSavePage",
    "printKb",
    "key_viewInfo",
    fixed("text-cursor", { keycode: "VK_F7" }),
  ],
  library: [
    "addBookmarkAsKb",
    "bookmarkAllTabsKb",
    "manBookmarkKb",
    "viewBookmarksSidebarKb",
    "viewBookmarksToolbarKb",
    "showAllHistoryKb",
    "key_gotoHistory",
    "key_sanitize",
    "key_sanitize_mac",
    "key_meliodasSavedPages",
    {
      id: "favourites",
      shortcuts: [
        press(IS_MAC ? "alt" : "accel,alt", { key: "1–9" }),
      ],
      isUsed: () => NewTabSettings.design === "keys",
    },
  ],
  tools: [
    "key_preferencesCmdMac",
    "key_meliodasSettings",
    "key_openDownloads",
    "key_openAddons",
    "openFileKb",
    "key_meliodasPasswords",
    "key_meliodasDashboard",
    "key_meliodasSync",
    "key_meliodasEditor",
    "key_aboutProcesses",
  ],
  editing: [
    "key_undo",
    "key_redo",
    "key_cut",
    "key_copy",
    "key_paste",
    "key_delete",
    "key_selectAll",
    "key_switchTextDirection",
  ],
  developer: [
    "key_toggleToolbox",
    "key_toggleToolboxF12",
    "key_inspector",
    "key_inspectorMac",
    "key_webconsole",
    "key_jsdebugger",
    "key_netmonitor",
    "key_styleeditor",
    "key_performance",
    "key_storage",
    "key_accessibility",
    "key_responsiveDesignMode",
    "key_browserConsole",
    "key_browserToolbox",
    "key_viewSource",
    "key_viewSourceSafari",
  ],
};

export const UNUSED_KEYS = [
  "key_dom",
  "key_quickRestart",
  "key_showAllTabs",
  "viewGenaiChatSidebarKb",
];

export const FIXED_KEYS = ["key_delete"];

export const MIRRORED_KEYS = {
  key_enterFullScreen: ["key_exitFullScreen"],
  key_enterFullScreen_old: ["key_exitFullScreen_old"],
  key_enterFullScreen_compat: ["key_exitFullScreen_compat"],
};

export const OTHER_KEYS = {
  key_fullZoomEnlarge: ["key_fullZoomEnlarge2", "key_fullZoomEnlarge3"],
  key_fullZoomReduce: ["key_fullZoomReduce2", "key_fullZoomReduce3"],
  key_fullZoomReset: ["key_fullZoomReset2"],
  key_togglePictureInPicture: ["key_togglePictureInPicture2"],
};
