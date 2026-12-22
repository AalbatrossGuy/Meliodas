const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  SearchBox: "moz-src:///browser/components/meliodaslook/SearchBox.sys.mjs",
  setUpSidebar:
    "moz-src:///browser/components/meliodaslook/SidebarSetup.sys.mjs",
  SiteChip: "moz-src:///browser/components/meliodaslook/SiteChip.sys.mjs",
  SidebarHiding:
    "moz-src:///browser/components/meliodaslook/SidebarHiding.sys.mjs",
  TabCycling: "moz-src:///browser/components/meliodaslook/TabCycling.sys.mjs",
  TabList: "moz-src:///browser/components/meliodaslook/TabList.sys.mjs",
  TabsButton: "moz-src:///browser/components/meliodaslook/TabsButton.sys.mjs",
  ToolAttention:
    "moz-src:///browser/components/meliodaslook/ToolAttention.sys.mjs",
  ToolbarArrangement:
    "moz-src:///browser/components/meliodaslook/ToolbarArrangement.sys.mjs",
});

const HTML = "http://www.w3.org/1999/xhtml";

function addTabButtons(window, tabList) {
  const { document } = window;
  const showList = button => tabList.toggle(button);
  const listButton = new lazy.TabsButton(window, {
    id: "meliodas-tabs",
    l10nId: "look-tab-count",
    icon: "tabs",
    onClick: showList,
  });
  document.getElementById("urlbar-container").append(listButton.element);
  const overflowButton = new lazy.TabsButton(window, {
    id: "meliodas-more-tabs",
    l10nId: "look-tab-number",
    icon: "chevron-down",
    onClick: showList,
  });
  document.getElementById("new-tab-button").before(overflowButton.element);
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

let isToolbarArranged = false;

function arrangeToolbar() {
  if (!isToolbarArranged) {
    isToolbarArranged = true;
    lazy.ToolbarArrangement.init();
  }
}

export const MeliodasLook = {
  setUpWindow(window) {
    if (!window.toolbar.visible) {
      return;
    }
    arrangeToolbar();
    new lazy.SiteChip(window);
    new lazy.SearchBox(window);
    const tabList = new lazy.TabList(window);
    new lazy.TabCycling(window, tabList);
    addTabButtons(window, tabList);
    addNewTabButton(window);
    lazy.setUpSidebar(window);
    new lazy.SidebarHiding(window);
    new lazy.ToolAttention(window);
  },
};
