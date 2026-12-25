import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow

SAMPLE_ID = "sample@example.test"
SAMPLE = {
    "manifest_version": 2,
    "name": "Quick Notes",
    "description": "Keeps short notes beside a page",
    "version": "1.0",
    "browser_specific_settings": {"gecko": {"id": SAMPLE_ID}},
}
MANAGER = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
"""
INSTALL = MANAGER + """
const { FileUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/FileUtils.sys.mjs");
await AddonManager.installTemporaryAddon(new FileUtils.File(arguments[0]));
"""
REMOVE = MANAGER + """
await (await AddonManager.getAddonByID(arguments[0]))?.uninstall();
"""
IS_ON = MANAGER + """
const addon = await AddonManager.getAddonByID(arguments[0]);
return addon?.userDisabled === false;
"""
PRESS_IN_PAGE = """
const found = gBrowser.contentDocument.querySelector(arguments[0]);
(found.shadowRoot?.querySelector("button") ?? found).click();
"""
SHOWN = """
return Boolean(gBrowser.contentDocument?.querySelector(arguments[0])
  ?.checkVisibility());
"""
SPOKEN_NAME_IS = """
return gBrowser.contentDocument.querySelector(arguments[0]).shadowRoot
  .querySelector("button").ariaLabel === arguments[1];
"""
PLACE = "return gBrowser.currentURI.spec"


def press(browser: BrowserWindow, selector: str) -> None:
    browser.wait_until(SHOWN, selector)
    browser.run(PRESS_IN_PAGE, selector)


@pytest.fixture
def sample(browser: BrowserWindow, tmp_path: Path) -> Iterator[str]:
    (tmp_path / "manifest.json").write_text(json.dumps(SAMPLE))
    browser.run_async(INSTALL, str(tmp_path))
    yield f'addon-card[addon-id="{SAMPLE_ID}"]'
    browser.run_async(REMOVE, SAMPLE_ID)


@pytest.fixture(autouse=True)
def one_tab(browser: BrowserWindow) -> None:
    browser.close_other_tabs()


def test_empty_page_says_so(browser: BrowserWindow) -> None:
    browser.open("about:addons")
    browser.wait_until(SHOWN, ".meliodas-no-extensions")
    assert not browser.run(SHOWN, "#extensions-others")


def test_extension_is_listed_and_switched_off(
    browser: BrowserWindow, sample: str
) -> None:
    browser.open("about:addons")
    press(browser, f"{sample} moz-toggle")
    browser.wait_until(lambda: not browser.run_async(IS_ON, SAMPLE_ID))
    browser.wait_until(SHOWN, f'{sample} .card[active="false"]')
    assert not browser.run(SHOWN, ".meliodas-no-extensions")


def test_details_offer_removal(browser: BrowserWindow, sample: str) -> None:
    browser.open("about:addons")
    press(browser, f"{sample} .addon-name-link")
    browser.wait_until(SHOWN, '.meliodas-actions [action="remove"]')
    press(browser, "#category-extensions")
    browser.wait_until(SHOWN, "#extensions-yours")


@pytest.mark.parametrize(
    ("name", "helper"),
    [
        ("Protected video", "gmp-widevinecdm"),
        ("Video calls", "gmp-gmpopenh264"),
    ],
)
def test_video_helper_can_be_switched_off(
    browser: BrowserWindow, name: str, helper: str
) -> None:
    browser.set_preferences(media__eme__enabled=True)
    browser.open("about:addons")
    toggle = f"#{helper}"
    browser.wait_until(SHOWN, toggle)
    browser.wait_until(SPOKEN_NAME_IS, toggle, name)
    press(browser, toggle)
    browser.wait_until(lambda: not browser.run_async(IS_ON, helper))
    press(browser, toggle)
    browser.wait_until(lambda: browser.run_async(IS_ON, helper))


def test_protected_video_works_after_it_was_off_in_settings(
    browser: BrowserWindow,
) -> None:
    browser.set_preferences(media__eme__enabled=False)
    browser.open("about:addons")
    toggle = "#gmp-widevinecdm"
    browser.wait_until(SHOWN, toggle)
    pressed = (
        "return gBrowser.contentDocument"
        ".querySelector(arguments[0]).pressed"
    )
    assert not browser.run(pressed, toggle)
    press(browser, toggle)
    browser.wait_until(
        "return Services.prefs.getBoolPref('media.eme.enabled')"
    )
    browser.wait_until(pressed, toggle)
    browser.set_preferences(media__eme__enabled=False)
    browser.wait_until(f"return !(() => {{{pressed}}})(...arguments)", toggle)
    browser.set_preferences(media__eme__enabled=True)


def test_settings_and_extensions_share_one_tab(browser: BrowserWindow) -> None:
    browser.open("about:preferences#tabLayout")
    press(browser, "#category-extensions")
    browser.wait_until(f"{PLACE} === 'about:addons'")
    press(browser, "#category-privacy")
    browser.wait_until(f"{PLACE} === 'about:preferences#privacy'")
    assert browser.run("return gBrowser.tabs.length") == 1


def test_find_in_settings_works_from_extensions(
    browser: BrowserWindow,
) -> None:
    browser.open("about:addons")
    browser.wait_until(SHOWN, "#searchInput")
    browser.run("gBrowser.contentDocument.querySelector('#searchInput').focus()")
    for letter in "zoom":
        browser.press(letter)
    browser.wait_until(f"{PLACE} === 'about:preferences#searchResults'")
    browser.wait_until(SHOWN, 'setting-group[groupid="zoom"]')


def test_find_opens_the_add_ons_website(browser: BrowserWindow) -> None:
    browser.set_preference_map({
        "extensions.getAddons.search.browseURL":
            "https://addons.mozilla.org/firefox/search/?q=%TERMS%",
    })
    browser.open("about:addons")
    browser.wait_until(SHOWN, "find-extensions")
    browser.run(
        "gBrowser.contentDocument.querySelector('find-extensions')"
        ".input.value = 'dark mode'"
    )
    press(browser, "find-extensions > moz-button")
    browser.wait_until(
        """const { currentURI } = gBrowser.selectedBrowser;
        return gBrowser.tabs.length === 2 && currentURI.spec.startsWith(
          "https://addons.mozilla.org/firefox/search/?q=dark");"""
    )


@pytest.mark.parametrize("old_page", ["theme", "plugin"])
def test_old_lists_lead_to_extensions(
    browser: BrowserWindow, old_page: str
) -> None:
    browser.set_preference_map(
        {"extensions.ui.lastCategory": f"addons://list/{old_page}"}
    )
    browser.open("about:addons")
    browser.wait_until(SHOWN, "#extensions-yours")


def test_heading_and_menu_fit_beside_side_tabs(
    browser: BrowserWindow,
) -> None:
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.run("window.resizeTo(620, 800)")
    browser.close_other_tabs()
    browser.follow_selected_tab()
    browser.open("about:addons")
    browser.wait_until(
        lambda: browser.run_in_page(
            """const heading = document.querySelector(".main-heading h1");
            const menu = document.querySelector(".page-options-menu");
            if (!heading || !menu) {
              return false;
            }
            const [one, other] = [heading, menu]
              .map(part => part.getBoundingClientRect());
            const isApart = one.right <= other.left || one.bottom <= other.top;
            return isApart && other.right <= innerWidth
              && document.documentElement.scrollWidth <= innerWidth;"""
        )
    )
    browser.set_preferences(sidebar__verticalTabs=False)
    browser.run("window.resizeTo(1280, 800)")
