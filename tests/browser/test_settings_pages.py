import json
import sys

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
    "appearance", "tabLayout", "home", "keybinds", "tabsBrowsing", "search",
    "downloads", "privacy", "permissionsData", "passwordsAutofill",
    "transparency", "sync", "system", "about",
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
    "sync": "meliodasSync",
    "tabsBrowsing": "tabs",
    "ai": "performance",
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
    listed = [*PAGES[:4], "extensions", *PAGES[4:]]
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


REMOVED = (
    "addressBarNavigationLink", "keyboardCustomkeysLink",
    "keyboardCustomkeysLinkTabs",
    "linkPreviewEnabled", "skipResultMenuOnTab", "smartFeaturesOpen",
    "spellCheckPromo", "topSitesSuggestion", "xrSettingsButton",
)


@pytest.mark.parametrize("page", PAGES)
def test_removed_settings_stay_away_and_pickers_are_filled(
    browser: BrowserWindow, page: str
) -> None:
    browser.close_other_tabs()
    browser.run(OPEN, page)
    browser.wait_until(lambda: len(browser.run(SHOWN_GROUPS)) > 0)
    ids = """const page = gBrowser.selectedBrowser.contentDocument;
    return [...page.querySelectorAll("setting-control")]
      .filter(control => control.checkVisibility())
      .map(control => control.setting?.id);"""
    assert not set(browser.run(ids)) & set(REMOVED)
    browser.wait_until(
        """const page = gBrowser.selectedBrowser.contentDocument;
        return [...page.querySelectorAll("moz-visual-picker, moz-select")]
          .filter(picker => picker.checkVisibility())
          .every(picker => picker.children.length > 0);"""
    )


SHOW_UPDATE_STATE = """
const { UpdateChecker } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs");
const [state, wasChecked] = arguments;
Services.prefs.clearUserPref("meliodas.update.lastCheck");
if (wasChecked) {
  UpdateChecker.rememberLatest();
}
const page = gBrowser.selectedBrowser.contentDocument;
page.querySelector("#setting-control-updateState update-status").value = state;
"""
UPDATE_ROW = """
const page = gBrowser.selectedBrowser.contentDocument;
const row = page.querySelector("#setting-control-updateState update-status");
const button = row.querySelector("moz-button");
return [
  row.querySelector(".update-status-label").textContent,
  row.dataset.tone,
  button.checkVisibility() ? button.label : "",
  button.disabled,
];
"""
CHECK_BUTTON = "Check for updates"


@pytest.mark.parametrize(
    ("state", "was_checked", "row"),
    [
        ("checkForUpdates", False,
         ["Version 1.0.1", "news", CHECK_BUTTON, False]),
        ("checkForUpdates", True,
         ["Latest Version Installed", "good", CHECK_BUTTON, False]),
        ("checkingForUpdates", False,
         ["Checking for updates…", "busy", CHECK_BUTTON, True]),
        ("noUpdatesFound", True,
         ["Latest Version Installed", "good", CHECK_BUTTON, False]),
        ("checkingFailed", False,
         ["Couldn’t check for updates", "problem", CHECK_BUTTON, False]),
        ("apply", False,
         ["The update is ready", "good", "Restart now", False]),
        ("policyDisabled", False,
         ["Updates are turned off", "problem", "", True]),
    ],
)
def test_the_update_row_says_what_is_going_on(
    browser: BrowserWindow,
    state: str,
    was_checked: bool,
    row: list[str | bool],
) -> None:
    browser.close_other_tabs()
    browser.run(OPEN, "about")
    shows(browser, "updates")
    browser.wait_until(
        "return gBrowser.selectedBrowser.contentDocument"
        ".querySelector('#setting-control-updateState update-status')?.label"
    )
    browser.run(SHOW_UPDATE_STATE, state, was_checked)
    browser.wait_until(lambda: browser.run(UPDATE_ROW) == row)


FIND_UPDATES = """
const { UpdateChecker } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs");
const seen = [];
const watch = () => seen.push(UpdateChecker.state);
Services.obs.addObserver(watch, UpdateChecker.topic);
await UpdateChecker.checkNow();
Services.obs.removeObserver(watch, UpdateChecker.topic);
return seen;
"""


def test_an_unreachable_update_list_is_not_called_up_to_date(
    browser: BrowserWindow,
) -> None:
    browser.set_preferences(meliodas__update__manifestURL="")
    assert browser.run_async(FIND_UPDATES) == [
        "checkingForUpdates", "checkingFailed",
    ]


CHECK_AN_INVENTED_LIST = """
const { UpdateChecker } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs");
const [buildId, expiresIn] = arguments;
const modules = Cu.getGlobalForObject(UpdateChecker);
const { verify } = modules.SubtleCrypto.prototype;
const { fetch } = modules;
const notice = new TextEncoder().encode(JSON.stringify({
  version: "9.9.9",
  buildId: buildId || Services.appinfo.appBuildID,
  url: "Meliodas.dmg",
  sha256: "0".repeat(64),
  platform: "macos",
  expires: Math.floor(Date.now() / 1000) + expiresIn,
}));
modules.fetch = async () => ({
  ok: true,
  arrayBuffer: async () => notice.buffer,
  text: async () => "AAAA",
});
modules.SubtleCrypto.prototype.verify = async () => true;
try {
  await UpdateChecker.checkNow();
} finally {
  modules.fetch = fetch;
  modules.SubtleCrypto.prototype.verify = verify;
}
return [UpdateChecker.state, UpdateChecker.newVersion];
"""


@pytest.mark.skipif(sys.platform != "darwin", reason="names the Mac list")
@pytest.mark.parametrize(
    ("build_id", "expires_in", "outcome"),
    [
        ("", 3600, ["noUpdatesFound", ""]),
        ("20990101000000", 3600, ["packageAvailable", "9.9.9"]),
        ("20990101000000", -3600, ["checkingFailed", "9.9.9"]),
    ],
)
def test_an_update_list_is_read_correctly(
    browser: BrowserWindow,
    build_id: str,
    expires_in: int,
    outcome: list[str],
) -> None:
    browser.set_preferences(
        meliodas__update__manifestURL="https://updates.test"
    )
    assert browser.run_async(
        CHECK_AN_INVENTED_LIST, build_id, expires_in
    ) == outcome
