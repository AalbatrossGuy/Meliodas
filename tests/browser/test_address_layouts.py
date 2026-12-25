from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

LONG_HOST = "accounts.bank.example.very-long-subdomain.reader-club.test"
BOOKMARKS_BAR = """
return Services.prefs.getStringPref("browser.toolbars.bookmarks.visibility");
"""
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
    browser.set_preference_map(
        {
            "meliodas.tabs.layout": "row",
            "meliodas.address.opens": "popup",
            "sidebar.verticalTabs": False,
        }
    )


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
    for layout in (
        "two-lines", "list", "growing", "in-tab", "classic", "row"
    ):
        browser.run(PICK, layout)
        browser.wait_until(f"{shown} === arguments[0]", layout)


def set_reduced_motion(browser: BrowserWindow, is_reduced: bool) -> None:
    browser.set_preferences(ui__prefersReducedMotion=int(is_reduced))
    browser.wait_until(
        "return getComputedStyle(document.documentElement)"
        ".getPropertyValue('--meliodas-smooth') === arguments[0]",
        "0ms" if is_reduced else "120ms",
    )


def test_switching_layouts_glides(browser: BrowserWindow) -> None:
    set_reduced_motion(browser, False)
    assert browser.run(GLIDES_AFTER_SWITCH, "two-lines") == [120]
    set_reduced_motion(browser, True)
    assert browser.run(GLIDES_AFTER_SWITCH, "row") == []
    set_reduced_motion(browser, False)


def test_classic_types_in_the_address_bar(browser: BrowserWindow) -> None:
    browser.set_preference_map({"meliodas.tabs.layout": "classic"})
    place = """const { x, y } = gURLBar.getBoundingClientRect();
    return [Math.round(x), Math.round(y)];"""
    browser.press("t", "Meta")
    browser.wait_until("return gURLBar.hasAttribute('focused')")
    browser.wait_until(
        "return !gURLBar.getAnimations({ subtree: true }).length"
    )
    before = browser.run(place)
    browser.press("z")
    browser.wait_until("return gURLBar.view.isOpen")
    assert browser.run(place) == before
    for button in ("back-button", "forward-button", "meliodas-reload"):
        assert browser.is_shown(f"#{button}")


@pytest.mark.parametrize("layout", ["row", "classic"])
def test_shortcut_shows_and_hides_the_bookmarks_bar(
    browser: BrowserWindow, layout: str
) -> None:
    browser.set_preference_map({"meliodas.tabs.layout": layout})
    assert browser.run(BOOKMARKS_BAR) == "never"
    is_shown = "return !document.getElementById('PersonalToolbar').collapsed"
    browser.press("b", "Meta", "Shift")
    browser.wait_until(is_shown)
    browser.press("b", "Meta", "Shift")
    browser.wait_until(f"return !({is_shown.removeprefix('return ')})")


SAMPLE_WHILE = """
const field = document.getElementById("meliodas-site");
const tab = gBrowser.visibleTabs[0].querySelector(".tab-background");
const frames = [];
const sample = () => {
  const { left, right } = field.getBoundingClientRect();
  const tabLeft = tab.getBoundingClientRect().left;
  frames.push({ left, width: right - left, gap: tabLeft - right });
};
sample();
arguments[0]
  ? document.getElementById("meliodas-site-open").click()
  : (gURLBar.view.close(), gBrowser.selectedBrowser.focus());
for (let count = 0; count < 25; count++) {
  await new Promise(resolve => requestAnimationFrame(resolve));
  sample();
}
return frames;
"""


def spread(values: list[float]) -> float:
    return max(values) - min(values)


def test_typing_in_the_field_pushes_the_tabs(
    browser: BrowserWindow, site: LocalSite
) -> None:
    set_reduced_motion(browser, False)
    browser.set_preference_map({"meliodas.address.opens": "field"})
    browser.open(f"http://127.0.0.1:{site.port}/")
    opening = browser.run_async(SAMPLE_WHILE, True)
    browser.wait_until("return gURLBar.hasAttribute('meliodas-in-field')")
    closing = browser.run_async(SAMPLE_WHILE, False)
    frames = opening + closing
    assert spread([frame["gap"] for frame in frames]) < 1
    assert spread([frame["left"] for frame in frames]) < 1
    assert opening[-1]["width"] - opening[0]["width"] > 100
    assert abs(closing[-1]["width"] - opening[0]["width"]) < 1
    assert any(
        opening[0]["width"] + 5 < frame["width"] < opening[-1]["width"] - 5
        for frame in closing
    )


def test_the_field_leaves_room_for_the_new_tab_button(
    browser: BrowserWindow,
) -> None:
    browser.set_preference_map({"meliodas.address.opens": "field"})
    browser.open(*["about:license"] * 14)
    browser.click("meliodas-site-open")
    browser.wait_until("return gURLBar.hasAttribute('meliodas-in-field')")
    browser.wait_until(
        """const box = id => document.getElementById(id)
          .getBoundingClientRect();
        const tab = gBrowser.selectedTab.getBoundingClientRect();
        const plus = box("new-tab-button");
        return plus.width && plus.right <= box("PanelUI-button").left
          && tab.right <= plus.left
          && tab.left >= box("meliodas-site").right;"""
    )


def test_the_field_in_the_sidebar_opens_when_pressed(
    browser: BrowserWindow,
) -> None:
    browser.set_preference_map({"sidebar.verticalTabs": True})
    browser.open("about:license")
    browser.run(
        """const place = document.getElementById("meliodas-site-open")
          .getBoundingClientRect();
        window.synthesizeMouseEvent("mousedown", place.x + place.width / 2,
          place.y + place.height / 2, { clickCount: 1 }, {});"""
    )
    browser.wait_until("return gURLBar.hasAttribute('meliodas-in-popup')")
