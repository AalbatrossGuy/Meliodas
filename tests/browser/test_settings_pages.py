import json

import pytest
from browser_window import BrowserWindow

OPEN = "openPreferences(arguments[0])"
IN_SETTINGS = """
const { contentWindow } = gBrowser.selectedBrowser;
const inside = new Cu.Sandbox(contentWindow, {
  sandboxPrototype: contentWindow,
  wantXrays: false,
  wantGlobalProperties: ["ChromeUtils"],
});
return Cu.evalInSandbox(arguments[0], inside);
"""
SHOWN_GROUPS = """
const page = gBrowser.selectedBrowser.contentDocument;
return [...(page?.querySelectorAll("setting-group") ?? [])]
  .filter(group => group.checkVisibility())
  .map(group => group.groupId);
"""
PAGES = (
    "appearance", "tabLayout", "home", "tabsBrowsing", "search", "downloads",
    "privacy", "permissionsData", "passwordsAutofill", "sync", "system",
    "about",
)
OLD_LINKS = {
    "appearance-windowDensity": "windowDensity",
    "accessibility": "fonts",
    "languages": "browserLanguage",
    "about": "updates",
    "general": "meliodasSync",
    "general-layout": "browserLayout",
    "general-migrate": "importBrowserData",
    "general-link-preview": "pageNavigation",
    "general-translations": "translations",
    "home": "homepage",
    "privacy": "etpStatus",
    "privacy-logins": "ownPasswords",
    "privacy-permissions": "permissions",
    "privacy-reports": "permissions",
    "privacy-sitedata": "cookiesAndSiteData",
    "privacy-trackingprotection": "etpStatus",
    "search-locationBar": "firefoxSuggest",
    "search-addressBarNavigation": "addressBarNavigation",
    "sync": "meliodasSync",
    "tabsBrowsing": "tabs",
    "ai": "aiFeatures",
    "containers": "containers",
    "translations": "translationsAutomaticTranslation",
    "dnsOverHttps": "dnsOverHttpsAdvanced",
    "etp": "etpAdvanced",
    "connectionSecurity": "httpsOnly",
}
OLD_NAMES = {
    "Accessibility": "fonts",
    "Languages": "browserLanguage",
    "Window density": "windowDensity",
    "Picture-in-Picture": "media",
    "DNS over HTTPS": "dnsOverHttps",
    "Enhanced Tracking Protection": "etpStatus",
    "autoscrolling": "keyboardAndScrolling",
}
GROUPS_WITHOUT_A_PAGE = """
const { REMOVED_GROUPS, SettingsPages } = ChromeUtils.importESModule(
  "chrome://browser/content/preferences/config/settings-pages.mjs",
  { global: "current" }
);
SettingsPages.ids.forEach(id => SettingPaneManager.importPane(id));
const placed = new Set(
  [...SettingPaneManager._data.values()].flatMap(({ groupIds }) => groupIds)
);
JSON.stringify([...SettingGroupManager._data.keys()].filter(
  id => !placed.has(id) && !REMOVED_GROUPS.includes(id)
));
"""
KNOWN_WITHOUT_A_PAGE = {
    "accountDisabled", "browsing", "drm", "passwords", "payments",
    "addresses", "personalInfo", "managePayments", "manageAddresses",
    "managePersonalInfo", "support", "newsletter",
}


def shows(browser: BrowserWindow, group: str) -> None:
    browser.wait_until(lambda: group in browser.run(SHOWN_GROUPS))


@pytest.mark.parametrize(("link", "group"), OLD_LINKS.items())
def test_old_links_open_the_right_page(
    browser: BrowserWindow, link: str, group: str
) -> None:
    browser.close_other_tabs()
    browser.run(OPEN, link)
    shows(browser, group)


def test_pages_are_grouped_and_filled(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.run(OPEN, "appearance")
    shows(browser, "fonts")
    views = browser.run(
        """const page = gBrowser.selectedBrowser.contentDocument;
        const shown = [...page.querySelectorAll(
          "#categories > moz-page-nav-button")];
        return shown.filter(link => link.checkVisibility() && link.view)
          .map(link => link.view.toLowerCase());"""
    )
    listed = [*PAGES[:3], "extensions", *PAGES[3:]]
    assert views == [f"pane{page}".lower() for page in listed]
    headings = browser.run(
        """const page = gBrowser.selectedBrowser.contentDocument;
        return page.querySelectorAll(".meliodas-settings-heading").length;"""
    )
    assert headings == 4


@pytest.mark.parametrize(("name", "group"), OLD_NAMES.items())
def test_search_finds_the_old_names(
    browser: BrowserWindow, name: str, group: str
) -> None:
    browser.close_other_tabs()
    browser.run(OPEN, "appearance")
    shows(browser, "fonts")
    browser.run(
        """const page = gBrowser.selectedBrowser.contentDocument;
        const field = page.getElementById("searchInput");
        field.value = arguments[0];
        field.dispatchEvent(
          new page.defaultView.Event("input", { bubbles: true }));""",
        name,
    )
    shows(browser, group)


def test_no_setting_is_lost_without_a_decision(
    browser: BrowserWindow,
) -> None:
    browser.close_other_tabs()
    browser.run(OPEN, "appearance")
    shows(browser, "fonts")
    lost = set(json.loads(browser.run(IN_SETTINGS, GROUPS_WITHOUT_A_PAGE)))
    assert lost <= KNOWN_WITHOUT_A_PAGE
