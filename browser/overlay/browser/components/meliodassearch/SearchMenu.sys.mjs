import { searchText } from "moz-src:///browser/components/meliodassearch/SearchText.sys.mjs";
import { SiteRules } from "moz-src:///browser/components/meliodassearch/SiteRules.sys.mjs";

const MENU_ID = "context-meliodas-search";
const LEVELS = ["raised", "lowered", "hidden", "normal"];
const LEVEL_LABELS = {
  raised: "search-menu-raise",
  lowered: "search-menu-lower",
  hidden: "search-menu-hide",
  normal: "search-menu-reset",
};

function createMenu(document, chooseLevel) {
  const menu = document.createXULElement("menu");
  menu.id = MENU_ID;
  const popup = document.createXULElement("menupopup");
  for (const level of LEVELS) {
    const item = document.createXULElement("menuitem");
    item.setAttribute("type", "radio");
    item.setAttribute("label", searchText(LEVEL_LABELS[level]));
    item.addEventListener("command", () => chooseLevel(level));
    popup.append(item);
  }
  menu.append(popup);
  return menu;
}

function linkedSite({ onLink, linkURI }) {
  return onLink && /^https?$/.test(linkURI?.scheme)
    ? Services.eTLD.getSchemelessSite(linkURI)
    : "";
}

export function attachSearchMenu(win, isSearchPage) {
  const { document } = win;
  const contextMenu = document.getElementById("contentAreaContextMenu");
  let site = "";
  const menu = createMenu(document, level => SiteRules.set(site, level));
  document.getElementById("context-sep-open").before(menu);
  contextMenu.addEventListener("popupshowing", event => {
    if (event.target !== contextMenu) {
      return;
    }
    site = isSearchPage(win.gBrowser.selectedBrowser)
      ? linkedSite(win.gContextMenu)
      : "";
    menu.hidden = !site;
    if (!site) {
      return;
    }
    menu.setAttribute("label", searchText("search-menu", { site }));
    const current = SiteRules.levelOf(site);
    [...menu.menupopup.children].forEach((item, index) =>
      item.toggleAttribute("checked", LEVELS[index] === current)
    );
  });
}
