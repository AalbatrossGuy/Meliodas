from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

LONG_HOST = "accounts.bank.example.very-long-subdomain.reader-club.test"
SHOWS_BOX = "return gURLBar.focused && gURLBar.view.isOpen"
NAMES = {
    "in-tab": "meliodas-tab-site",
    "growing": "meliodas-box-site",
    "two-lines": "meliodas-site",
}
END_IS_SHOWN = """
const box = id => document.getElementById(id).getBoundingClientRect();
const outer = box(`${arguments[0]}-name`);
const text = box(`${arguments[0]}-${arguments[1]}`);
return outer.width > 60 && Math.abs(text.right - outer.right) < 2;
"""


@pytest.fixture(autouse=True)
def default_layout_afterwards(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    browser.set_preferences(network__dns__localDomains=LONG_HOST)
    yield
    browser.run("gURLBar.view.close(); gURLBar.handleRevert()")
    browser.set_preference_map({"meliodas.tabs.layout": "row"})


def use(browser: BrowserWindow, layout: str) -> None:
    browser.set_preference_map({"meliodas.tabs.layout": layout})


def test_unknown_layout_means_tab_row(browser: BrowserWindow) -> None:
    use(browser, "made-up")
    shown = "return document.documentElement.getAttribute('meliodas-tabs')"
    assert browser.run(shown) == "row"


@pytest.mark.parametrize("layout", list(NAMES))
def test_every_layout_shows_the_end_of_the_real_name(
    browser: BrowserWindow, site: LocalSite, layout: str
) -> None:
    use(browser, layout)
    browser.open(f"http://{LONG_HOST}:{site.port}/")
    if layout == "growing":
        browser.click("meliodas-site-open")
        browser.wait_until(SHOWS_BOX)
    element = NAMES[layout]
    text = "name-text" if layout == "two-lines" else "text"
    browser.wait_until(END_IS_SHOWN, element, text)
    assert browser.run(
        "return document.getElementById(arguments[0]).textContent",
        f"{element}-{text}",
    ) == f"{LONG_HOST}:{site.port}"


@pytest.mark.parametrize(
    ("layout", "opens"), [("in-tab", True), ("row", False)]
)
def test_active_tab_opens_the_search_box(
    browser: BrowserWindow, layout: str, opens: bool
) -> None:
    use(browser, layout)
    browser.open("about:license", "about:support")
    browser.mouse_press(".tabbrowser-tab:not([selected])")
    browser.wait_until("return gBrowser.selectedTab === gBrowser.tabs[1]")
    assert not browser.run("return gURLBar.view.isOpen")
    browser.mouse_press(".tabbrowser-tab[selected] .tab-content")
    if opens:
        browser.wait_until(SHOWS_BOX)
    else:
        assert not browser.run("return gURLBar.view.isOpen")


def test_active_tab_stays_in_view_when_scrolled(
    browser: BrowserWindow,
) -> None:
    use(browser, "in-tab")
    browser.run(
        """for (let count = 0; count < 40; count++) {
          gBrowser.addTrustedTab("about:license", { skipAnimation: true });
        }
        gBrowser.tabContainer.arrowScrollbox.scrollByPixels(900, true);"""
    )
    browser.wait_until(
        """const tab = gBrowser.selectedTab.getBoundingClientRect();
        const row = document.getElementById("TabsToolbar")
          .getBoundingClientRect();
        return tab.left >= row.left && tab.right <= row.right;"""
    )


def test_pinned_active_tab_puts_the_name_beside_back(
    browser: BrowserWindow, site: LocalSite
) -> None:
    use(browser, "in-tab")
    browser.open(f"http://127.0.0.1:{site.port}/")
    assert not browser.is_shown("#meliodas-site-open")
    browser.run("gBrowser.pinTab(gBrowser.selectedTab)")
    browser.wait_until(
        "return document.getElementById('meliodas-site-open').checkVisibility()"
    )
    browser.run("gBrowser.unpinTab(gBrowser.selectedTab)")


@pytest.mark.parametrize("layout", ["in-tab", "growing"])
def test_tabs_stay_put_when_the_box_opens(
    browser: BrowserWindow, site: LocalSite, layout: str
) -> None:
    use(browser, layout)
    browser.open(f"http://127.0.0.1:{site.port}/")
    left = (
        "return document.getElementById('TabsToolbar')"
        ".getBoundingClientRect().left"
    )
    browser.wait_until(
        """return !document.getElementById("meliodas-site")
          .hasAttribute("meliodas-resizing");"""
    )
    before = browser.run(left)
    browser.run("gURLBar.select(); gURLBar.search('about')")
    browser.wait_until(SHOWS_BOX)
    browser.wait_until(
        """return !document.getElementById("meliodas-site")
          .hasAttribute("meliodas-resizing");"""
    )
    assert abs(browser.run(left) - before) < 2


@pytest.mark.parametrize(("moved", "opens"), [(6, True), (80, False)])
def test_shaky_click_on_the_active_tab_still_opens_the_box(
    browser: BrowserWindow, moved: int, opens: bool
) -> None:
    use(browser, "in-tab")
    browser.open("about:license")
    browser.run(
        """const send = (type, Kind, x) => gBrowser.selectedTab
          .querySelector(".tab-content")
          .dispatchEvent(new Kind(type, {
            bubbles: true, screenX: x, screenY: 20,
          }));
        send("mousedown", MouseEvent, 300);
        send("dragend", DragEvent, 300 + arguments[0]);""",
        moved,
    )
    if opens:
        browser.wait_until(SHOWS_BOX)
    else:
        assert not browser.run("return gURLBar.view.isOpen")


PICK = """
const { contentDocument } = gBrowser.selectedBrowser;
const card = [...contentDocument.querySelectorAll("moz-visual-picker-item")]
  .find(({ value }) => value === arguments[0]);
card.shadowRoot.querySelector("button").click();
"""
GLIDES_AFTER_SWITCH = """
const menu = document.getElementById("PanelUI-button");
Services.prefs.setStringPref("meliodas.tabs.layout", arguments[0]);
return menu.getAnimations().flatMap(({ effect }) => {
  const [start] = effect.getKeyframes();
  return start.transform ? [effect.getTiming().duration] : [];
});
"""


def test_settings_cards_switch_the_layout(browser: BrowserWindow) -> None:
    browser.run("openPreferences('paneTabLayout')")
    browser.wait_until(
        "return gBrowser.selectedBrowser.contentDocument"
        "?.getElementById('meliodasTabLayout')?.value"
    )
    shown = "return document.documentElement.getAttribute('meliodas-tabs')"
    for layout in ("two-lines", "list", "growing", "in-tab", "row"):
        browser.run(PICK, layout)
        browser.wait_until(f"{shown} === arguments[0]", layout)


def set_reduced_motion(browser: BrowserWindow, is_reduced: bool) -> None:
    browser.set_preferences(ui__prefersReducedMotion=int(is_reduced))
    browser.wait_until(
        "return getComputedStyle(document.documentElement)"
        ".getPropertyValue('--meliodas-smooth') === arguments[0]",
        "0ms" if is_reduced else "260ms",
    )


def test_switching_layouts_glides(browser: BrowserWindow) -> None:
    set_reduced_motion(browser, False)
    assert browser.run(GLIDES_AFTER_SWITCH, "two-lines") == [260]
    set_reduced_motion(browser, True)
    assert browser.run(GLIDES_AFTER_SWITCH, "row") == []
    set_reduced_motion(browser, False)
