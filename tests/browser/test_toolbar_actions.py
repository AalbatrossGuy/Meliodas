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


def test_reload_is_visible_without_hovering(
    browser: BrowserWindow, site: LocalSite
) -> None:
    browser.open(f"http://127.0.0.1:{site.port}/")
    assert browser.run(
        """const reload = document.getElementById("meliodas-reload");
        return reload.checkVisibility({ opacityProperty: true })
          && reload.getBoundingClientRect().width === 30;"""
    )


def test_tool_buttons_share_one_shape(browser: BrowserWindow) -> None:
    browser.run(
        """document.documentElement.toggleAttribute(
          "meliodas-sync-attention", true);"""
    )
    shapes = browser.run(
        """return [
          "#back-button > .toolbarbutton-icon",
          "#meliodas-sync-button > .toolbarbutton-icon",
          "#PanelUI-menu-button > .toolbarbutton-badge-stack",
          "#meliodas-reload",
        ].map(selector => {
          const part = document.querySelector(selector);
          const { height } = part.getBoundingClientRect();
          return [height, getComputedStyle(part).borderRadius];
        });"""
    )
    assert shapes == [[30, "8px"]] * len(shapes)


OPEN_TRANSLATIONS = """
const { panel } = FullPageTranslationsPanel.elements;
PanelMultiView.openPopup(panel, document.getElementById("translations-button"),
  { position: "bottomright topright" });
"""
OPEN_BOOKMARK = """
document.getElementById("Browser:AddBookmarkAs").doCommand();
"""
OPEN_PERMISSION = """
PopupNotifications.show(gBrowser.selectedBrowser, "geolocation", "Allow?",
  "geo-notification-icon", { label: "Allow", accessKey: "A", callback() {} });
"""
IS_INSIDE_WINDOW = """
const panel = document.getElementById(arguments[0]);
if (panel?.state !== "open") {
  return "";
}
const box = panel.getOuterScreenRect();
const isInside = box.left >= mozInnerScreenX
  && box.right <= mozInnerScreenX + innerWidth && box.top >= mozInnerScreenY;
panel.hidePopup();
return isInside ? "inside" : "outside";
"""


@pytest.mark.parametrize(
    ("open_panel", "panel"),
    [
        (OPEN_TRANSLATIONS, "full-page-translations-panel"),
        (OPEN_BOOKMARK, "editBookmarkPanel"),
        (OPEN_PERMISSION, "notification-popup"),
    ],
)
def test_panels_of_hidden_buttons_open_inside_the_window(
    browser: BrowserWindow, site: LocalSite, open_panel: str, panel: str
) -> None:
    browser.open(f"http://127.0.0.1:{site.port}/")
    browser.run(open_panel)
    assert browser.wait_until(IS_INSIDE_WINDOW, panel) == "inside"
