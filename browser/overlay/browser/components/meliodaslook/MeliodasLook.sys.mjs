const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  addKeybindActions:
    "moz-src:///browser/components/meliodaslook/KeybindActions.sys.mjs",
  followAddressKeybind:
    "moz-src:///browser/components/meliodaslook/AddressKeybind.sys.mjs",
  hidePreviewsInTheWay:
    "moz-src:///browser/components/meliodaslook/TabPreviews.sys.mjs",
  followNewTabKeys:
    "moz-src:///browser/components/meliodaslook/NewTabSetup.sys.mjs",
  NewTabFocus:
    "moz-src:///browser/components/meliodaslook/NewTabFocus.sys.mjs",
  PanelAnchors:
    "moz-src:///browser/components/meliodaslook/PanelAnchors.sys.mjs",
  registerNewTabPage:
    "moz-src:///browser/components/meliodaslook/NewTabSetup.sys.mjs",
  SearchBox: "moz-src:///browser/components/meliodaslook/SearchBox.sys.mjs",
  SearchBoxMotion:
    "moz-src:///browser/components/meliodaslook/SearchBoxMotion.sys.mjs",
  setUpSidebar:
    "moz-src:///browser/components/meliodaslook/SidebarSetup.sys.mjs",
  SiteChip: "moz-src:///browser/components/meliodaslook/SiteChip.sys.mjs",
  SidebarHiding:
    "moz-src:///browser/components/meliodaslook/SidebarHiding.sys.mjs",
  TabCycling: "moz-src:///browser/components/meliodaslook/TabCycling.sys.mjs",
  TabLayout: "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs",
  tabLayout: "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs",
  TabList: "moz-src:///browser/components/meliodaslook/TabList.sys.mjs",
  TabsButton: "moz-src:///browser/components/meliodaslook/TabsButton.sys.mjs",
  ToolAttention:
    "moz-src:///browser/components/meliodaslook/ToolAttention.sys.mjs",
  ToolbarArrangement:
    "moz-src:///browser/components/meliodaslook/ToolbarArrangement.sys.mjs",
  ToolWidths: "moz-src:///browser/components/meliodaslook/ToolWidths.sys.mjs",
  UpdateChip: "moz-src:///browser/components/meliodaslook/UpdateChip.sys.mjs",
  WindowColors:
    "moz-src:///browser/components/meliodaslook/WindowColors.sys.mjs",
});

const HTML = "http://www.w3.org/1999/xhtml";
const ORIENTATION_TOPIC = "tabstrip-orientation-change";
const OWN_BUTTONS = "#meliodas-site-open, .meliodas-tool";

function addTabButtons(window, tabList) {
  const { document } = window;
  const showList = button => tabList.toggle(button);
  const notePress = () => tabList.notePress();
  const listButton = new lazy.TabsButton(window, {
    id: "meliodas-tabs",
    l10nId: "look-tab-count",
    icon: "tabs",
    onClick: showList,
  });
  listButton.element.addEventListener("mousedown", notePress);
  document.getElementById("urlbar-container").append(listButton.element);
  const overflowButton = new lazy.TabsButton(window, {
    id: "meliodas-more-tabs",
    l10nId: "look-tab-number",
    icon: "chevron-down",
    onClick: showList,
  });
  overflowButton.element.addEventListener("mousedown", notePress);
  keepAfterTabs(window, overflowButton.element);
}

function keepAfterTabs(window, button) {
  const { tabContainer } = window.gBrowser;
  const place = () => {
    if (lazy.tabLayout() !== "side") {
      tabContainer.after(button);
    }
  };
  Services.obs.addObserver(place, ORIENTATION_TOPIC);
  window.addEventListener(
    "unload",
    () => Services.obs.removeObserver(place, ORIENTATION_TOPIC),
    { once: true }
  );
  place();
}

function addNewTabButton(window) {
  const { document } = window;
  const button = document.createElementNS(HTML, "button");
  button.id = "meliodas-new-tab";
  button.className = "meliodas-tool";
  const icon = document.createElementNS(HTML, "img");
  icon.src = "chrome://browser/content/meliodaslook/icons/plus.svg";
  icon.alt = "";
  button.append(icon);
  document.l10n.setAttributes(button, "look-open-new-tab");
  button.addEventListener("click", () =>
    document.getElementById("cmd_newNavigatorTab").doCommand()
  );
  document.getElementById("PanelUI-button").before(button);
}

function groupOwnButtons({ document }) {
  for (const button of document.querySelectorAll(OWN_BUTTONS)) {
    button.tabIndex = -1;
  }
}

let isToolbarArranged = false;

function arrangeToolbar() {
  if (!isToolbarArranged) {
    isToolbarArranged = true;
    lazy.ToolbarArrangement.init();
    lazy.WindowColors.init();
    lazy.registerNewTabPage();
  }
}

export const MeliodasLook = {
  setUpWindow(window) {
    if (!window.toolbar.visible) {
      return;
    }
    arrangeToolbar();
    lazy.addKeybindActions(window);
    lazy.followAddressKeybind(window);
    new lazy.TabLayout(window);
    new lazy.SiteChip(window);
    new lazy.NewTabFocus(window);
    new lazy.SearchBox(window);
    new lazy.SearchBoxMotion(window);
    const tabList = new lazy.TabList(window);
    new lazy.TabCycling(window, tabList);
    addTabButtons(window, tabList);
    addNewTabButton(window);
    new lazy.UpdateChip(window);
    groupOwnButtons(window);
    lazy.setUpSidebar(window);
    new lazy.SidebarHiding(window);
    new lazy.ToolAttention(window);
    new lazy.ToolWidths(window);
    new lazy.PanelAnchors(window);
    lazy.hidePreviewsInTheWay(window);
    lazy.followNewTabKeys(window);
  },
};
