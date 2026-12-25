from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from keybind_page import (
    CAPS,
    IS_MAC,
    ON_PAGE,
    PRESS_BUTTON,
    RECORD,
    STATE,
    TAB_COUNT,
    keybinds_page,
    record,
    wait_for_caps,
    wait_for_message,
)

PRESS_EXACTLY = """
const [key, code, keyCode, modifiers, repeats] = arguments;
const processor = Cc["@mozilla.org/text-input-processor;1"]
  .createInstance(Ci.nsITextInputProcessor);
processor.beginInputTransactionForTests(window);
const isMac = Services.appinfo.OS === "Darwin";
const held = modifiers
  .map(name => (name === "Meta" && !isMac ? "Control" : name))
  .map(name => new KeyboardEvent("", { key: name, code: `${name}Left` }));
held.forEach(modifier => processor.keydown(modifier));
const event = repeat =>
  new KeyboardEvent("", { key, code, keyCode, repeat });
for (let press = 0; press <= repeats; press++) {
  processor.keydown(event(press > 0));
}
processor.keyup(event(false));
held.reverse().forEach(modifier => processor.keyup(modifier));
"""
HAS_SIDE_TABS = "return Services.prefs.getBoolPref('sidebar.verticalTabs')"


@pytest.fixture
def keybinds(browser: BrowserWindow) -> Iterator[BrowserWindow]:
    with keybinds_page(browser):
        yield browser


def press_exactly(
    browser: BrowserWindow,
    key: str,
    code: str,
    key_code: int,
    *modifiers: str,
    repeats: int = 0,
) -> None:
    browser.run(PRESS_EXACTLY, key, code, key_code, list(modifiers), repeats)


@pytest.mark.parametrize("key", ["t", "n", "w"])
def test_recording_does_not_run_the_pressed_shortcut(
    keybinds: BrowserWindow, key: str
) -> None:
    windows = len(keybinds.marionette.chrome_window_handles)
    record(keybinds, "key_duplicateTab", key, "Meta")
    assert keybinds.run(STATE, "key_duplicateTab") == "asking"
    wait_for_message(keybinds, "is used for")
    assert keybinds.run(TAB_COUNT) == 1
    assert len(keybinds.marionette.chrome_window_handles) == windows
    keybinds.run(PRESS_BUTTON, "key_duplicateTab", ".keybind-answer.primary")
    wait_for_caps(keybinds, "key_duplicateTab", key.upper())


def test_replacing_clears_the_other_action(keybinds: BrowserWindow) -> None:
    record(keybinds, "key_duplicateTab", "t", "Meta")
    keybinds.run(PRESS_BUTTON, "key_duplicateTab", ".keybind-answer.primary")
    wait_for_caps(keybinds, "key_duplicateTab", "T")
    assert keybinds.run(CAPS, "key_newNavigatorTab") == []
    keybinds.run(PRESS_BUTTON, "key_newNavigatorTab", ".reset")
    assert keybinds.run(STATE, "key_newNavigatorTab") == "asking"
    keybinds.run(PRESS_BUTTON, "key_newNavigatorTab", ".primary")
    wait_for_caps(keybinds, "key_newNavigatorTab", "T")
    assert keybinds.run(CAPS, "key_duplicateTab") == []


@pytest.mark.parametrize(
    ("keys", "words"),
    [
        (("c", "Meta"), "“Copy”, which can’t be changed"),
        (("Tab", "Control"), "“Next tab”, which can’t be changed"),
        (("a",), "typing"),
        (("a", "Shift"), "typing"),
        (("ArrowDown",), "typing"),
        (("CapsLock", "Meta"), "can’t be used"),
    ],
)
def test_unusable_keys_are_refused_with_a_reason(
    keybinds: BrowserWindow, keys: tuple[str, ...], words: str
) -> None:
    record(keybinds, "key_duplicateTab", *keys)
    wait_for_message(keybinds, words)
    assert keybinds.run(STATE, "key_duplicateTab") == "recording"
    keybinds.press("Escape")
    assert keybinds.run(STATE, "key_duplicateTab") is None
    assert keybinds.run(CAPS, "key_duplicateTab") == []


def test_escape_and_tab_leave_the_recorder(keybinds: BrowserWindow) -> None:
    focused = ON_PAGE + "return page.activeElement.className;"
    record(keybinds, "key_close", "Escape")
    assert keybinds.run(STATE, "key_close") is None
    assert keybinds.run(focused) == "keybind-keys"
    record(keybinds, "key_close", "Tab")
    keybinds.wait_until(
        lambda: keybinds.run(STATE, "key_close") is None
    )
    assert keybinds.run(focused) != "keybind-recorder"
    assert keybinds.run(CAPS, "key_close")[-1] == "W"


def test_a_held_key_does_not_run_its_new_action(
    keybinds: BrowserWindow,
) -> None:
    assert keybinds.run(RECORD, "key_meliodasMoveTabs") == "keybind-recorder"
    press_exactly(
        keybinds, "u", "KeyU", 85, "Meta", "Shift", repeats=3
    )
    wait_for_caps(keybinds, "key_meliodasMoveTabs", "U")
    assert not keybinds.run(HAS_SIDE_TABS)
    keybinds.press("u", "Meta", "Shift")
    keybinds.wait_until(HAS_SIDE_TABS)
    keybinds.set_preferences(sidebar__verticalTabs=False)


def test_a_held_key_does_not_run_the_old_action(
    keybinds: BrowserWindow,
) -> None:
    assert keybinds.run(RECORD, "key_duplicateTab") == "keybind-recorder"
    press_exactly(keybinds, "t", "KeyT", 84, "Meta", repeats=3)
    assert keybinds.run(STATE, "key_duplicateTab") == "asking"
    assert keybinds.run(TAB_COUNT) == 1
    keybinds.press("Escape")
    keybinds.press("t", "Meta")
    keybinds.wait_until("return gBrowser.tabs.length === 2")


@pytest.mark.parametrize(
    ("key", "code", "key_code", "stored"),
    [
        ("\u0433", "KeyU", 85, "U"),
        ("\u00df", "Minus", 0, "\u00df"),
    ],
)
def test_letters_of_other_layouts_are_stored_as_one_character(
    keybinds: BrowserWindow, key: str, code: str, key_code: int, stored: str
) -> None:
    keybinds.run(RECORD, "key_duplicateTab")
    press_exactly(keybinds, key, code, key_code, "Meta", "Shift")
    wait_for_caps(keybinds, "key_duplicateTab", stored)


def test_shift_does_not_hide_a_clash_on_punctuation(
    keybinds: BrowserWindow,
) -> None:
    keybinds.run(RECORD, "key_duplicateTab")
    press_exactly(keybinds, "+", "Equal", 61, "Meta", "Shift")
    wait_for_message(keybinds, "\u201cZoom in\u201d")


@pytest.mark.parametrize(
    ("keys", "words"),
    [
        (("q", "Meta", "Shift"), "belongs to your system"),
        (("q", "Meta", "Control"), "belongs to your system"),
        (("ArrowUp", "Control"), "belongs to your system"),
        (("j", "Alt"), "types a character"),
        (("j", "Alt", "Shift"), "types a character"),
    ],
)
def test_keys_the_mac_needs_are_refused(
    keybinds: BrowserWindow, keys: tuple[str, ...], words: str
) -> None:
    if not keybinds.run(IS_MAC):
        pytest.skip("Mac shortcuts")
    record(keybinds, "key_duplicateTab", *keys)
    wait_for_message(keybinds, words)
    assert keybinds.run(STATE, "key_duplicateTab") == "recording"
    keybinds.press("Escape")


@pytest.mark.parametrize(
    ("keys", "state"),
    [
        (("F4", "Alt"), "recording"),
        (("Delete", "Control", "Alt"), "recording"),
        (("j", "Control", "Alt"), "asking"),
    ],
)
def test_keys_other_systems_need_are_refused_or_questioned(
    keybinds: BrowserWindow, keys: tuple[str, ...], state: str
) -> None:
    if keybinds.run(IS_MAC):
        pytest.skip("Windows and Linux shortcuts")
    record(keybinds, "key_duplicateTab", *keys)
    wait_for_message(keybinds, "")
    assert keybinds.run(STATE, "key_duplicateTab") == state
    keybinds.press("Escape")
