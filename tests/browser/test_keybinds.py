import json
import time
from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from keybind_page import (
    CAPS,
    IS_MAC,
    ON_PAGE,
    PRESS_BUTTON,
    RESET_EVERYTHING,
    TAB_COUNT,
    keybinds_page,
    open_page,
    record,
    wait_for_caps,
    wait_for_message,
    wait_until_cleared,
)

HELPER = "helper@meliodas.test"
SHOWN_ROWS = ON_PAGE + """
return [...page.querySelectorAll("keybind-row")]
  .filter(shown => shown.checkVisibility())
  .map(shown => shown.dataset.keybind);
"""
FIND = ON_PAGE + """
const field = page.querySelector(".keybind-search");
field.value = arguments[0];
field.dispatchEvent(new page.defaultView.Event("input"));
"""
UNLISTED = """
const { KEYBIND_GROUPS, MIRRORED_KEYS, OTHER_KEYS, UNUSED_KEYS } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/meliodaslook/KeybindGroups.sys.mjs");
Services.obs.notifyObservers(window, "customkeys-ui-showing");
const known = new Set([
  ...Object.values(KEYBIND_GROUPS).flat(), ...UNUSED_KEYS,
  ...Object.values(MIRRORED_KEYS).flat(), ...Object.values(OTHER_KEYS).flat(),
]);
return [...document.querySelectorAll("key[id]")]
  .map(key => key.id).filter(id => !known.has(id));
"""
CLASHES = """
const { readBrowserKeybinds } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/Keybinds.sys.mjs");
const keybinds = readBrowserKeybinds(window);
return keybinds.flatMap((first, index) =>
  keybinds.slice(index + 1)
    .filter(second => first.caps.length && second.uses(first.caps))
    .map(second => `${first.id} ${second.id}`));
"""
SHARED_ON_PURPOSE = {"key_redo key_jsdebugger"}
TIP = "return document.getElementById('meliodas-site-open').title"
INSTALL = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const folder = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
folder.initWithPath(arguments[0]);
await AddonManager.installTemporaryAddon(folder);
"""
UNINSTALL = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
await (await AddonManager.getAddonByID(arguments[0])).uninstall();
"""


@pytest.fixture
def keybinds(browser: BrowserWindow) -> Iterator[BrowserWindow]:
    with keybinds_page(browser):
        yield browser


def test_every_key_is_listed_with_a_name(keybinds: BrowserWindow) -> None:
    assert keybinds.run(UNLISTED) == []
    unnamed = ON_PAGE + """
    return [...page.querySelectorAll("keybind-row")].filter(shown =>
      shown.querySelector(".keybind-name").textContent
        === shown.dataset.keybind).length;"""
    assert keybinds.run(unnamed) == 0
    assert "{" not in keybinds.run(
        ON_PAGE + "return page.getElementById('mainPrefPane').textContent;"
    )


def test_no_two_defaults_clash(keybinds: BrowserWindow) -> None:
    assert set(keybinds.run(CLASHES)) <= SHARED_ON_PURPOSE


@pytest.mark.parametrize(
    ("query", "found", "not_found"),
    [
        ("new tab", "key_newNavigatorTab", "key_find"),
        ("cmd t", "key_newNavigatorTab", "key_close"),
        ("shift+n", "key_privatebrowsing", "key_newNavigator"),
        ("f5", "key_reload2", "key_reload"),
        ("page down", "next-tab", "previous-tab"),
    ],
)
def test_search_finds_names_and_keys(
    keybinds: BrowserWindow, query: str, found: str, not_found: str
) -> None:
    if not keybinds.run(IS_MAC):
        query = query.replace("cmd", "ctrl")
    keybinds.run(FIND, query)
    shown = keybinds.run(SHOWN_ROWS)
    assert found in shown
    assert not_found not in shown


def test_a_symbol_finds_keys_and_nonsense_finds_nothing(
    keybinds: BrowserWindow,
) -> None:
    everything = len(keybinds.run(SHOWN_ROWS))
    keybinds.run(FIND, "⌘" if keybinds.run(IS_MAC) else "ctrl")
    assert 20 < len(keybinds.run(SHOWN_ROWS)) < everything
    keybinds.run(FIND, "zebra crossing")
    assert keybinds.run(SHOWN_ROWS) == []


def test_a_changed_key_works_at_once_everywhere(
    keybinds: BrowserWindow,
) -> None:
    with keybinds.private_window():
        private = keybinds.marionette.current_chrome_window_handle
        first = keybinds.run(
            """const { BrowserWindowTracker } = ChromeUtils.importESModule(
              "resource:///modules/BrowserWindowTracker.sys.mjs");
            return BrowserWindowTracker.getOrderedWindows({ private: false })
              .length;"""
        )
        assert first == 1
        handles = keybinds.marionette.chrome_window_handles
        normal = next(handle for handle in handles if handle != private)
        keybinds.marionette.switch_to_window(normal)
        record(keybinds, "key_newNavigatorTab", "u", "Meta", "Shift")
        wait_for_caps(keybinds, "key_newNavigatorTab", "U")
        keybinds.press("t", "Meta")
        assert keybinds.run(TAB_COUNT) == 1
        keybinds.press("u", "Meta", "Shift")
        keybinds.wait_until("return gBrowser.tabs.length === 2")
        keybinds.close_other_tabs()
        keybinds.marionette.switch_to_window(private)
        keybinds.press("u", "Meta", "Shift")
        keybinds.wait_until("return gBrowser.tabs.length === 2")


def test_a_changed_key_survives_a_restart(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    open_page(browser)
    record(browser, "key_meliodasEditor", "u", "Meta", "Shift")
    wait_for_caps(browser, "key_meliodasEditor", "U")
    browser.restart()
    open_page(browser)
    wait_for_caps(browser, "key_meliodasEditor", "U")
    browser.press("u", "Meta", "Shift")
    browser.wait_until(
        "return gBrowser.currentURI.spec === 'about:meliodas-editor'"
    )
    browser.run_async(RESET_EVERYTHING)


def test_full_screen_can_still_be_left_after_a_change(
    keybinds: BrowserWindow,
) -> None:
    record(keybinds, "key_enterFullScreen", "u", "Meta", "Shift")
    wait_for_caps(keybinds, "key_enterFullScreen", "U")
    same = """
    const [enter, exit] = ["key_enterFullScreen", "key_exitFullScreen"]
      .map(id => document.getElementById(id));
    return ["key", "keycode", "modifiers"].every(name =>
      enter.getAttribute(name) === exit.getAttribute(name));"""
    assert keybinds.run(same)


def test_restoring_everything_asks_first(keybinds: BrowserWindow) -> None:
    keybinds.run(PRESS_BUTTON, "key_find", ".clear")
    wait_until_cleared(keybinds, "key_find")
    buttons = ON_PAGE + """
    const [first, ...others] = page.querySelectorAll(
      "keybind-toolbar moz-button");
    (arguments[0] ? others[0] : first).click();"""
    keybinds.run(buttons, False)
    assert keybinds.run(CAPS, "key_find") == []
    keybinds.run(buttons, True)
    wait_for_caps(keybinds, "key_find", "F")


def test_the_address_tip_follows_the_key(keybinds: BrowserWindow) -> None:
    before = "⌘L" if keybinds.run(IS_MAC) else "Ctrl+L"
    keybinds.wait_until(
        lambda: keybinds.run(TIP) == f"Search or enter address ({before})"
    )
    record(keybinds, "focusURLBar", "u", "Meta", "Shift")
    keybinds.wait_until(lambda: f"({before})" not in keybinds.run(TIP))
    for keybind in ("focusURLBar", "focusURLBar2", "key_openAddressBar"):
        if keybinds.run(ON_PAGE + "return !!row(arguments[0])", keybind):
            keybinds.run(PRESS_BUTTON, keybind, ".clear")
            wait_until_cleared(keybinds, keybind)
    keybinds.wait_until(
        lambda: keybinds.run(TIP) == "Search or enter address"
    )


def test_the_search_box_shows_the_key(keybinds: BrowserWindow) -> None:
    hint = """const hint = document.querySelector(".search-keys");
    return hint && !hint.hidden ? hint.textContent : "";"""
    with keybinds.private_window():
        keybinds.wait_until(ARE_PRIVATE_PAGES_LOADED, seconds=15)
        keybinds.follow_selected_tab()
        keybinds.wait_until(
            lambda: keybinds.run_in_page(hint).endswith("L"), seconds=15
        )
        keybinds.run(
            """const { CustomKeys } = ChromeUtils.importESModule(
              "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs");
            CustomKeys.changeKey("focusURLBar",
              { modifiers: "accel,shift", key: "Y" });"""
        )
        keybinds.wait_until(
            lambda: keybinds.run_in_page(hint).endswith("Y")
        )


def test_the_key_hides_while_typing(browser: BrowserWindow) -> None:
    seen = """return document.querySelector(".search-keys")
      ?.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      ?? null;"""
    with browser.private_window():
        browser.wait_until(ARE_PRIVATE_PAGES_LOADED, seconds=15)
        browser.follow_selected_tab()
        browser.wait_until(lambda: browser.run_in_page(seen) is True)
        browser.run("gURLBar.select()")
        browser.press("z")
        browser.wait_until("return gURLBar.value === 'z'")
        browser.wait_until(lambda: browser.run_in_page(seen) is False)
        browser.press("Escape")
        browser.press("Escape")
        browser.wait_until(lambda: browser.run_in_page(seen) is True)


ARE_PRIVATE_PAGES_LOADED = """
return gBrowser.currentURI.spec === "about:privatebrowsing"
  && !gBrowser.selectedTab.hasAttribute("busy");
"""


@pytest.fixture
def helper(browser: BrowserWindow, tmp_path: Path) -> Iterator[None]:
    (tmp_path / "manifest.json").write_text(json.dumps({
        "manifest_version": 2,
        "name": "Helper",
        "version": "1.0",
        "browser_specific_settings": {"gecko": {"id": HELPER}},
        "browser_action": {},
        "commands": {
            "_execute_browser_action": {},
            "tidy": {
                "description": "Tidy <b>the</b> page",
                "suggested_key": {"default": "Ctrl+Shift+9"},
            },
        },
    }))
    browser.run_async(INSTALL, str(tmp_path))
    yield
    browser.run_async(UNINSTALL, HELPER)


def test_extension_keys_can_be_changed(
    helper: None, keybinds: BrowserWindow
) -> None:
    tidy = f"{HELPER}/tidy"
    opening = f"{HELPER}/_execute_browser_action"
    assert "Open Helper" in keybinds.run(
        ON_PAGE + "return row(arguments[0]).textContent", opening
    )
    assert keybinds.run(CAPS, tidy)[-1] == "9"
    record(keybinds, tidy, "u", "Meta", "Shift")
    wait_for_caps(keybinds, tidy, "U")
    record(keybinds, "key_duplicateTab", "u", "Meta", "Shift")
    wait_for_message(keybinds, "“Tidy <b>the</b> page”")
    keybinds.press("Escape")
    keybinds.run(PRESS_BUTTON, tidy, ".reset")
    wait_for_caps(keybinds, tidy, "9")


def test_names_from_extensions_stay_plain_text(
    helper: None, keybinds: BrowserWindow
) -> None:
    record(keybinds, f"{HELPER}/tidy", "u", "Meta", "Shift")
    wait_for_caps(keybinds, f"{HELPER}/tidy", "U")
    record(keybinds, "key_duplicateTab", "u", "Meta", "Shift")
    wait_for_message(keybinds, "Tidy <b>the</b> page")
    assert keybinds.run(
        ON_PAGE + "return page.querySelector('keybind-row b') === null"
    )
    keybinds.press("Escape")


def test_rows_that_share_a_key_say_so(keybinds: BrowserWindow) -> None:
    keybinds.run_async(
        """const { CustomKeys } = ChromeUtils.importESModule(
          "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs");
        CustomKeys.changeKey(
          "key_duplicateTab", { modifiers: "accel", key: "T" });
        Services.obs.notifyObservers(null, "meliodas-keybinds-changed");"""
    )
    keybinds.wait_until(
        ON_PAGE + """
        return ["key_duplicateTab", "key_newNavigatorTab"].every(id =>
          row(id).querySelector(".keybind-shared")?.title.includes("tab"));"""
    )


def test_other_settings_pages_start_nothing(browser: BrowserWindow) -> None:
    browser.restart()
    loader = "resource://devtools/shared/loader/Loader.sys.mjs"
    is_loaded = "return Cu.isESModuleLoaded(arguments[0])"
    assert not browser.run(is_loaded, loader)
    browser.run("openPreferences('appearance')")
    browser.wait_until(
        ON_PAGE + "return page?.querySelector('setting-group')?.groupId;",
        seconds=15,
    )
    time.sleep(1)
    rows = ON_PAGE + "return page.querySelectorAll('keybind-row').length;"
    assert browser.run(rows) == 0
    open_page(browser)
    assert browser.run(rows) > 90
    assert not browser.run(is_loaded, loader)


@pytest.mark.parametrize("text", ["null", '{"key_close": null}', "[1]"])
def test_a_damaged_file_does_not_stop_changes(
    browser: BrowserWindow, text: str
) -> None:
    def damage(profile: Path) -> None:
        (profile / "customKeys.json").write_text(text)

    browser.close_other_tabs()
    browser.restart(damage)
    browser.open("about:license")
    open_page(browser)
    assert browser.run(CAPS, "key_close")[-1] == "W"
    record(browser, "key_duplicateTab", "u", "Meta", "Shift")
    wait_for_caps(browser, "key_duplicateTab", "U")
    browser.press("u", "Meta", "Shift")
    browser.wait_until("return gBrowser.tabs.length === 2")
    browser.run_async(RESET_EVERYTHING)


def test_the_sidebar_key_hides_a_bar_that_is_always_shown(
    browser: BrowserWindow,
) -> None:
    keys = ("Control",) if browser.run(IS_MAC) else ("Control", "Alt")
    state = """return document.documentElement
      .getAttribute("meliodas-sidebar-state") === arguments[0]"""
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.wait_until("return SidebarController._state.launcherExpanded")
    browser.wait_until(state, None)
    browser.press("z", *keys)
    browser.wait_until(state, "closed")
    assert browser.is_shown("#meliodas-peek")
    browser.press("z", *keys)
    browser.wait_until(state, None)
    assert not browser.is_shown("#meliodas-peek")
    browser.set_preferences(sidebar__verticalTabs=False)


def test_the_old_page_leads_here(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.open("about:license")
    open_page(browser, "about:keyboard")
    assert browser.run("return gBrowser.currentURI.spec") == (
        "about:preferences#keybinds"
    )
    assert browser.own_errors() == []


def test_settings_search_finds_the_page(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.open("about:license")
    browser.run("openPreferences('appearance')")
    browser.wait_until(
        """const page = gBrowser.selectedBrowser.contentDocument;
        return page?.querySelector("setting-group")?.checkVisibility();"""
    )
    browser.run(
        """const page = gBrowser.selectedBrowser.contentDocument;
        const field = page.getElementById("searchInput");
        field.value = "hotkeys";
        field.dispatchEvent(
          new page.defaultView.Event("input", { bubbles: true }));"""
    )
    browser.wait_until(
        ON_PAGE + """
        return page.querySelector("keybind-toolbar")?.checkVisibility();""",
        seconds=15,
    )
