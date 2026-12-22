import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

HAWK = "uBlock0@raymondhill.net"
IS_BOOKMARKED = """
const done = arguments[arguments.length - 1];
PlacesUtils.bookmarks.fetch({ url: arguments[0] })
  .then(bookmark => done(Boolean(bookmark)));
"""


def test_bookmark_shortcut_saves_the_page(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = f"http://127.0.0.1:{site.port}/"
    browser.open(address)
    browser.press("d", "Meta")
    browser.wait_until(
        "return document.getElementById('editBookmarkPanel')?.state === 'open'"
    )
    browser.run("document.getElementById('editBookmarkPanel').hidePopup()")
    browser.wait_until(
        lambda: browser.marionette.execute_async_script(
            IS_BOOKMARKED, [address]
        )
    )


def test_reload_button_reloads(
    browser: BrowserWindow, site: LocalSite
) -> None:
    browser.open(f"http://127.0.0.1:{site.port}/")
    before = len(site.requests)
    browser.click("meliodas-reload")
    browser.wait_until(lambda: len(site.requests) > before)


@pytest.mark.parametrize(
    "command",
    ["Browser:Back", "Browser:Forward", "cmd_newNavigatorTab",
     "Browser:AddBookmarkAs", "Tools:PrivateBrowsing"],
)
def test_commands_still_exist(browser: BrowserWindow, command: str) -> None:
    assert browser.run(
        "return Boolean(document.getElementById(arguments[0]))", command
    )
