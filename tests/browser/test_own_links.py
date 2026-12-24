import pytest
from browser_window import BrowserWindow

PANES = (
    "paneGeneral", "paneSync", "paneHome", "paneSearch", "panePrivacy",
    "panePasswordsAutofill", "paneAppearance", "paneDownloads",
    "paneTabsBrowsing", "paneTabLayout", "panePermissionsData",
    "paneSystem", "paneAi",
)
SHOWN_OUTSIDE_LINKS = """
const links = [];
const collect = root => {
  for (const element of root.querySelectorAll("*")) {
    if (element.shadowRoot) {
      collect(element.shadowRoot);
    }
    const address = element.localName === "a" ? element.href : "";
    const isStore = address.startsWith("https://addons.mozilla.org/");
    const isOutside =
      !isStore && /\\b(mozilla|firefox)\\.(org|com)/.test(address);
    if (isOutside && element.checkVisibility()) {
      links.push(address);
    }
  }
};
collect(gBrowser.contentDocument);
return links;
"""
SHOWN_HELP_ITEMS = """
const { ReportBrokenSite } = ChromeUtils.importESModule(
  "moz-src:///browser/components/reportbrokensite/ReportBrokenSite.sys.mjs");
ReportBrokenSite.enableOrDisableMenuitems(gBrowser.selectedBrowser);
buildHelpMenu();
return [...document.getElementById("menu_HelpPopup").children]
  .filter(item => !item.hidden && item.localName === "menuitem")
  .map(item => item.id);
"""


@pytest.mark.parametrize("pane", PANES)
def test_settings_do_not_link_to_firefox(
    browser: BrowserWindow, pane: str
) -> None:
    browser.run("openPreferences(arguments[0])", pane)
    browser.wait_until(
        """const page = gBrowser.contentDocument;
        return page?.readyState === "complete"
          && page.querySelector("setting-group");"""
    )
    assert browser.run(SHOWN_OUTSIDE_LINKS) == []


def test_add_ons_page_does_not_link_to_firefox_help(
    browser: BrowserWindow,
) -> None:
    browser.open("about:addons")
    assert browser.run(SHOWN_OUTSIDE_LINKS) == []


def test_help_menu_has_no_firefox_pages(browser: BrowserWindow) -> None:
    items = browser.run(SHOWN_HELP_ITEMS)
    assert "aboutName" in items
    firefox_pages = {
        "menu_openHelp", "feedbackPage", "helpSwitchDevice",
        "help_reportBrokenSite",
    }
    assert not firefox_pages & set(items)


def test_about_shows_the_meliodas_version(browser: BrowserWindow) -> None:
    version = browser.run(
        "return Services.prefs.getStringPref('meliodas.version')"
    )
    browser.run("openPreferences('paneAbout')")
    browser.wait_until(
        """const bars = gBrowser.contentDocument
          .querySelectorAll("moz-message-bar");
        return [...bars].some(
          ({ heading }) => heading === `Version ${arguments[0]}`);""",
        version,
    )
