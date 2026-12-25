from collections.abc import Iterator
from contextlib import contextmanager

from browser_window import BrowserWindow

OPEN_PAGE = """
gBrowser.selectedBrowser.fixupAndLoadURIString(
  arguments[0] ?? "about:preferences#keybinds",
  { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }
);
"""
ON_PAGE = """
const page = gBrowser.selectedBrowser.contentDocument;
const row = id => page?.querySelector(`[data-keybind="${CSS.escape(id)}"]`);
const capsIn = element =>
  [...element.querySelectorAll(".key-cap")].map(cap => cap.textContent);
"""
IS_READY = ON_PAGE + "return Boolean(row('key_newNavigatorTab'));"
RECORD = ON_PAGE + """
row(arguments[0]).querySelector(".keybind-keys").click();
return page.activeElement.className;
"""
PRESS_BUTTON = ON_PAGE + "row(arguments[0]).querySelector(arguments[1]).click()"
CAPS = ON_PAGE + "return capsIn(row(arguments[0]));"
STATE = ON_PAGE + "return row(arguments[0]).getAttribute('state');"
MESSAGE = ON_PAGE + """
return row(arguments[0]).querySelector(".keybind-message")?.textContent;
"""
RESET_EVERYTHING = """
const { readKeybinds, resetAllKeybinds } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/Keybinds.sys.mjs");
await resetAllKeybinds(await readKeybinds(window));
"""
TAB_COUNT = "return gBrowser.tabs.length"
IS_MAC = "return Services.appinfo.OS === 'Darwin'"


def open_page(browser: BrowserWindow, address: str | None = None) -> None:
    browser.run(OPEN_PAGE, address)
    browser.wait_until(IS_READY, seconds=15)


@contextmanager
def keybinds_page(browser: BrowserWindow) -> Iterator[BrowserWindow]:
    browser.close_other_tabs()
    browser.open("about:license")
    open_page(browser)
    yield browser
    browser.run_async(RESET_EVERYTHING)


def record(browser: BrowserWindow, keybind: str, *keys: str) -> None:
    assert browser.run(RECORD, keybind) == "keybind-recorder"
    browser.press(*keys)


def wait_for_caps(browser: BrowserWindow, keybind: str, last: str) -> None:
    browser.wait_until(
        lambda: (browser.run(CAPS, keybind) or [""])[-1] == last
    )


def wait_until_cleared(browser: BrowserWindow, keybind: str) -> None:
    browser.wait_until(lambda: browser.run(CAPS, keybind) == [])


def wait_for_message(browser: BrowserWindow, words: str) -> None:
    browser.wait_until(
        lambda: words in (browser.run(MESSAGE, "key_duplicateTab") or "")
    )
