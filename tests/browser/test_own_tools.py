import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow

HAWK = "uBlock0@raymondhill.net"
STRANGER = "stranger@meliodas.test"
MELPASS = "{446900e4-71c2-419f-a6a7-df9c091e268b}"
PAGE = """<!doctype html><title>Original</title>
<link rel="icon" href="icon.png">
<div id="dashboard-nav"><span><span class="logo">Logo</span></span></div>"""
INSTALL = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const folder = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
folder.initWithPath(arguments[0]);
const addon = await AddonManager.installTemporaryAddon(folder);
return WebExtensionPolicy.getByID(addon.id).getURL("dashboard.html");
"""
INSTALL_ONLY = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const folder = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
folder.initWithPath(arguments[0]);
await AddonManager.installTemporaryAddon(folder);
"""
UNINSTALL = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const addon = await AddonManager.getAddonByID(arguments[0]);
await addon?.uninstall();
"""
OPEN_AS_ITSELF = """
const [address, id] = arguments;
gBrowser.selectedTab = gBrowser.addTab(address, {
  triggeringPrincipal: WebExtensionPolicy.getByID(id).extension.principal,
});
"""
IMPORTED_TYPES = """
const { MigratorBase } = ChromeUtils.importESModule(
  "moz-src:///browser/components/migration/MigratorBase.sys.mjs");
const { MigrationUtils } = ChromeUtils.importESModule(
  "moz-src:///browser/components/migration/MigrationUtils.sys.mjs");
const { PASSWORDS, BOOKMARKS } = MigrationUtils.resourceTypes;
class Example extends MigratorBase {
  getResources() {
    return [PASSWORDS, BOOKMARKS].map(type => ({ type, migrate() {} }));
  }
}
return (await new Example().getMigrateData(null)) === BOOKMARKS;
"""


@pytest.fixture
def dashboards(
    browser: BrowserWindow, tmp_path: Path
) -> Iterator[dict[str, str]]:
    addresses = {}
    for extension_id in (HAWK, STRANGER):
        folder = tmp_path / extension_id
        folder.mkdir()
        (folder / "dashboard.html").write_text(PAGE)
        (folder / "manifest.json").write_text(json.dumps({
            "manifest_version": 2,
            "name": "Example",
            "version": "1.0",
            "browser_specific_settings": {"gecko": {"id": extension_id}},
        }))
        addresses[extension_id] = browser.run_async(INSTALL, str(folder))
    yield addresses
    browser.close_other_tabs()
    browser.open("about:blank")
    for extension_id in addresses:
        browser.run_async(UNINSTALL, extension_id)


def test_only_hawk_pages_get_the_meliodas_look(
    browser: BrowserWindow, dashboards: dict[str, str]
) -> None:
    browser.run(OPEN_AS_ITSELF, dashboards[HAWK], HAWK)
    browser.wait_until(
        "return gBrowser.selectedTab.label === 'MelGuard settings'"
    )
    browser.follow_selected_tab()
    assert "Powered by uBlock Origin" in browser.run_in_page(
        "return document.body.textContent"
    )
    browser.run(OPEN_AS_ITSELF, dashboards[STRANGER], STRANGER)
    browser.wait_until("return gBrowser.selectedTab.label === 'Original'")
    browser.follow_selected_tab()
    assert "Powered by" not in browser.run_in_page(
        "return document.body.textContent"
    )
    assert browser.own_errors() == []


def test_turning_the_style_off_brings_the_original_back(
    browser: BrowserWindow, dashboards: dict[str, str]
) -> None:
    browser.run(OPEN_AS_ITSELF, dashboards[HAWK], HAWK)
    browser.wait_until(
        "return gBrowser.selectedTab.label === 'MelGuard settings'"
    )
    browser.set_preferences(meliodas__tools__styleMelGuard=False)
    browser.wait_until("return gBrowser.selectedTab.label === 'Original'")
    browser.follow_selected_tab()
    assert "Powered by" not in browser.run_in_page(
        "return document.body.textContent"
    )
    browser.set_preferences(meliodas__tools__styleMelGuard=True)
    browser.wait_until(
        "return gBrowser.selectedTab.label === 'MelGuard settings'"
    )


WELCOME_PAGE = """<!doctype html><title>Welcome</title>
<app-welcome-page><div><popup-page>
<popup-header><bit-svg role="img" aria-label="Bitwarden logo"></bit-svg>
</popup-header>
<main><div data-testid="popup-layout-scroll-region"><div>
<h1>Welcome to Bitwarden</h1><p>Create your account or log in</p>
</div></div></main></popup-page></div></app-welcome-page>"""


def test_the_welcome_page_carries_our_name(
    browser: BrowserWindow, tmp_path: Path
) -> None:
    (tmp_path / "popup").mkdir()
    (tmp_path / "popup" / "index.html").write_text(WELCOME_PAGE)
    (tmp_path / "manifest.json").write_text(json.dumps({
        "manifest_version": 2,
        "name": "Example",
        "version": "1.0",
        "browser_specific_settings": {"gecko": {"id": MELPASS}},
    }))
    address = browser.run_async(INSTALL, str(tmp_path))
    browser.run(
        OPEN_AS_ITSELF,
        address.replace("dashboard.html", "popup/index.html"),
        MELPASS,
    )
    browser.wait_until("return gBrowser.selectedTab.label === 'Welcome'")
    browser.follow_selected_tab()
    texts = browser.wait_until(
        lambda: (
            found := browser.run_in_page(
                "return ['bit-svg', 'h1', 'p', '.melpass-credit'].map("
                "name => document.querySelector(name)?.textContent)"
            )
        )[3] and found
    )
    assert texts == [
        "MelPass", "Welcome to MelPass", "Create your account or log in",
        "Powered by Bitwarden",
    ]
    browser.close_other_tabs()
    browser.open("about:blank")
    browser.run_async(UNINSTALL, MELPASS)


def choose_password_manager(browser: BrowserWindow, manager: str) -> None:
    browser.set_preferences(meliodas__passwords__manager=manager)


def test_only_the_chosen_password_manager_is_on(
    browser: BrowserWindow,
) -> None:
    browser.run(
        "Services.prefs.clearUserPref('signon.rememberSignons')"
    )
    is_saving = "return Services.prefs.getBoolPref('signon.rememberSignons')"
    can_import = browser.run_async(IMPORTED_TYPES)
    assert not browser.run(is_saving)
    assert can_import

    choose_password_manager(browser, "built-in")
    assert browser.run(is_saving)
    assert not browser.run_async(IMPORTED_TYPES)

    choose_password_manager(browser, "melpass")
    assert not browser.run(is_saving)


def test_extension_installed_later_follows_the_choice(
    browser: BrowserWindow, tmp_path: Path
) -> None:
    choose_password_manager(browser, "built-in")
    (tmp_path / "manifest.json").write_text(json.dumps({
        "manifest_version": 2,
        "name": "Example",
        "version": "1.0",
        "browser_specific_settings": {"gecko": {"id": MELPASS}},
    }))
    (tmp_path / "dashboard.html").write_text(PAGE)
    browser.run_async(INSTALL_ONLY, str(tmp_path))
    is_on = f"return Boolean(WebExtensionPolicy.getByID('{MELPASS}'))"
    browser.wait_until(lambda: not browser.run(is_on))

    choose_password_manager(browser, "melpass")
    browser.wait_until(is_on)
    browser.run_async(UNINSTALL, MELPASS)


def test_settings_show_only_the_chosen_password_manager(
    browser: BrowserWindow,
) -> None:
    browser.run("openPreferences('panePasswordsAutofill')")
    browser.wait_until(
        "return gBrowser.selectedBrowser.contentDocument"
        "?.getElementById('addPrimaryPassword')"
    )
    page = "return gBrowser.selectedBrowser.contentDocument.{}"
    for gone in ("savePasswords", "manageSavedPasswords", "breachAlerts",
                 "saveAndFillAddresses", "saveAndFillPayments"):
        assert not browser.run(
            page.format(f"getElementById('{gone}')?.checkVisibility()")
        )
    assert not browser.run(
        "return Services.prefs.getBoolPref('signon.rememberSignons')"
    )


def test_importing_leaves_passwords_out(browser: BrowserWindow) -> None:
    assert browser.run_async(IMPORTED_TYPES)
