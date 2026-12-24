from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

CHOICE = "layout.css.prefers-color-scheme.content-override"
FRAME_COLOR = """
return getComputedStyle(document.getElementById("navigator-toolbox"))
  .colorScheme + " " + matchMedia("(prefers-color-scheme: dark)").matches;
"""
SHOWS_BOX = "return gURLBar.focused && gURLBar.view.isOpen"
IS_CLOSING = "return gURLBar.hasAttribute('meliodas-closing')"
SAME_KEYS = """
const seen = new Map();
for (const key of document.querySelectorAll("key")) {
  if (key.getAttribute("disabled") === "true") {
    continue;
  }
  const letter = (key.getAttribute("key") || key.getAttribute("keycode") || "")
    .toLowerCase();
  const modifiers = (key.getAttribute("modifiers") || "")
    .split(/[ ,]+/).filter(Boolean).sort().join("+");
  const combination = `${modifiers}+${letter}`;
  seen.set(combination, [...(seen.get(combination) ?? []), key.id]);
}
const own = document.getElementById("key_openAddressBar");
const modifiers = own.getAttribute("modifiers").split(",").sort().join("+");
return seen.get(`${modifiers}+${own.getAttribute("key").toLowerCase()}`);
"""


@pytest.fixture(autouse=True)
def usual_look_afterwards(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    yield
    browser.run("gURLBar.view.close(); gURLBar.handleRevert()")
    browser.run(f"Services.prefs.clearUserPref('{CHOICE}')")


@pytest.mark.parametrize(("choice", "is_dark"), [(1, "false"), (0, "true")])
def test_window_follows_the_chosen_light_or_dark(
    browser: BrowserWindow, choice: int, is_dark: str
) -> None:
    browser.open("about:license")
    browser.set_preference_map({CHOICE: choice})
    browser.wait_until(
        "return String(matchMedia('(prefers-color-scheme: dark)').matches)"
        " === arguments[0]",
        is_dark,
    )
    in_page = (
        "return String(matchMedia('(prefers-color-scheme: dark)').matches)"
    )
    assert browser.run_in_page(in_page) == is_dark


def test_following_the_system_again_drops_the_choice(
    browser: BrowserWindow,
) -> None:
    uses_dark = "ui.systemUsesDarkTheme"
    browser.set_preference_map({CHOICE: 0})
    assert browser.run(f"return Services.prefs.prefHasUserValue('{uses_dark}')")
    browser.set_preference_map({CHOICE: 2})
    assert not browser.run(
        f"return Services.prefs.prefHasUserValue('{uses_dark}')"
    )


def test_shortcut_opens_the_address_bar(browser: BrowserWindow) -> None:
    browser.open("about:license")
    browser.press("f", "Meta", "Alt")
    browser.wait_until(SHOWS_BOX)
    assert not browser.run("return gURLBar.searchMode")


def test_shortcut_belongs_to_nothing_else(browser: BrowserWindow) -> None:
    assert browser.run(SAME_KEYS) == ["key_openAddressBar"]


def test_address_bar_fades_out(browser: BrowserWindow) -> None:
    browser.open("about:license")
    browser.press("f", "Meta", "Alt")
    browser.wait_until(SHOWS_BOX)
    is_fading = browser.run_async(
        """gURLBar.view.close();
        gBrowser.selectedBrowser.focus();
        await new Promise(resolve => requestAnimationFrame(resolve));
        return gURLBar.hasAttribute("meliodas-closing")
          && gURLBar.getBoundingClientRect().width > 300;"""
    )
    assert is_fading
    browser.wait_until(f"return !(() => {{{IS_CLOSING}}})()")
    assert browser.run("return gURLBar.getBoundingClientRect().width < 200")


def test_nothing_offers_themes(browser: BrowserWindow) -> None:
    browser.open("about:addons")
    browser.wait_until(
        lambda: browser.run_in_page(
            "return !!document.querySelector('#category-extension')"
        )
    )
    assert not browser.run_in_page(
        "return document.querySelector('#category-theme')"
    )
    browser.run_async("await BrowserAddonUI.openAddonsMgr('addons://list/theme')")
    browser.wait_until(
        lambda: browser.run_in_page(
            """return document.querySelector("categories-box")
              ?.currentViewId;"""
        )
        == "addons://list/extension"
    )
    assert browser.run(
        """return Services.policies.mayInstallAddon({
          id: "sun@example.test", type: "theme" });"""
    ) is False
    assert browser.run(
        """return Services.policies.mayInstallAddon({
          id: "tool@example.test", type: "extension" });"""
    )


@pytest.mark.parametrize("layout", ["row", "in-tab", "growing", "two-lines"])
def test_close_button_has_even_gaps(
    browser: BrowserWindow, layout: str
) -> None:
    browser.open("about:license", "about:support")
    browser.set_preference_map({"meliodas.tabs.layout": layout})
    browser.wait_until(
        """return gBrowser.tabs.every(tab => {
          const box = name => tab.querySelector(name).getBoundingClientRect();
          const [pill, button] = [".tab-background", ".tab-close-button"]
            .map(box);
          const gaps = [pill.right - button.right, button.top - pill.top,
            pill.bottom - button.bottom];
          return Math.max(...gaps) - Math.min(...gaps) < 1;
        });"""
    )
    browser.set_preference_map({"meliodas.tabs.layout": "row"})
