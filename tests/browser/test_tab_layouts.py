from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

ALL_LAYOUTS = ("row", "list", "in-tab", "growing", "two-lines")
PAGES = ("about:license", "about:support", "about:config", "about:about")
SELECTED_POSITION = "return gBrowser.tabs.indexOf(gBrowser.selectedTab)"
IS_LIST_OPEN = """
return document.getElementById("meliodas-tab-list").matches(":popover-open");
"""
ROW_COUNT = """
return document.querySelectorAll(".meliodas-tab-list-row").length;
"""


@pytest.fixture(autouse=True)
def four_tabs(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    browser.open(*PAGES)
    browser.set_preferences(meliodas__tabs__layout="list")
    browser.wait_until(
        "return document.getElementById('meliodas-tabs').textContent"
        " === '4 tabs'"
    )
    yield
    browser.set_preference_map(
        {"meliodas.tabs.layout": "row", "sidebar.verticalTabs": False}
    )


def test_holding_control_tab_shows_the_list(browser: BrowserWindow) -> None:
    browser.press("Tab", "Control", is_held=True)
    browser.wait_until(IS_LIST_OPEN)
    assert browser.run(SELECTED_POSITION) == 0
    browser.release_held_keys()
    browser.wait_until(f"{SELECTED_POSITION} === 1")
    assert not browser.run(IS_LIST_OPEN)


def test_typing_filters_and_return_switches(browser: BrowserWindow) -> None:
    browser.click("meliodas-tabs")
    browser.run(
        """const field = document.getElementById("meliodas-tab-list-search");
        field.value = "troubleshooting";
        field.dispatchEvent(new Event("input"));"""
    )
    assert browser.run(ROW_COUNT) == 2
    browser.press("Enter")
    browser.wait_until(
        "return gBrowser.currentURI.spec === 'about:support'"
    )


def test_tabs_close_from_the_list(browser: BrowserWindow) -> None:
    browser.click("meliodas-tabs")
    browser.run(
        "document.querySelectorAll('.meliodas-tab-list-close')[2].click()"
    )
    browser.wait_until("return gBrowser.visibleTabs.length === 3")
    browser.wait_until(f"{ROW_COUNT.strip().rstrip(';')} === 3")
    browser.press("Escape")
    assert not browser.run(IS_LIST_OPEN)


def test_switching_layouts_keeps_every_tab(browser: BrowserWindow) -> None:
    panels = "return gBrowser.tabs.map(tab => tab.linkedPanel)"
    browser.run("gBrowser.pinTab(gBrowser.tabs[1])")
    before = browser.run(panels)
    for layout, is_vertical in (
        ("row", False), ("row", True), ("list", True), ("list", False),
        ("in-tab", False), ("growing", False), ("two-lines", False),
        ("list", False),
    ):
        browser.set_preference_map(
            {
                "meliodas.tabs.layout": layout,
                "sidebar.verticalTabs": is_vertical,
            }
        )
        orientation = "vertical" if is_vertical else "horizontal"
        browser.wait_until(
            "return gBrowser.tabContainer.getAttribute('orient')"
            " === arguments[0]",
            orientation,
        )
    assert browser.run(panels) == before
    assert browser.run("return gBrowser.pinnedTabCount") == 1


def test_side_tabs_hold_address_tabs_and_menu(browser: BrowserWindow) -> None:
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.wait_until(
        """const edge = document.getElementById("sidebar-container")
          .getBoundingClientRect().right;
        const parts = ["urlbar-container", "tabbrowser-tabs", "PanelUI-button"];
        return edge > 190 && parts.every(id => {
          const box = document.getElementById(id).getBoundingClientRect();
          return box.width > 0 && box.right <= edge + 1;
        });"""
    )


def test_toolbar_reset_keeps_the_calm_layout(browser: BrowserWindow) -> None:
    browser.run("CustomizableUI.reset()")
    placed = "return CustomizableUI.getWidgetIdsInArea('nav-bar')"
    browser.wait_until(f"{placed}.every(id => id !== 'stop-reload-button')")
    assert "sidebar-button" not in browser.run(placed)


def test_sixty_tabs_stay_reachable(browser: BrowserWindow) -> None:
    browser.set_preferences(meliodas__tabs__layout="row")
    browser.run(
        """for (let count = gBrowser.tabs.length; count < 60; count++) {
          gBrowser.addTrustedTab("about:license", { skipAnimation: true });
        }"""
    )
    browser.wait_until(
        "return document.getElementById('meliodas-more-tabs').textContent"
        " === '60'"
    )
    assert browser.is_shown("#meliodas-more-tabs")


@pytest.mark.parametrize("layout", ALL_LAYOUTS)
def test_toolbar_keeps_clear_of_the_window_buttons(
    browser: BrowserWindow, layout: str
) -> None:
    browser.set_preferences(meliodas__tabs__layout=layout)
    gap = browser.run(
        """const box = selector => document.querySelector(selector)
          .getBoundingClientRect();
        if (arguments[0] === "two-lines") {
          const buttons = box("#TabsToolbar > .titlebar-buttonbox-container");
          return buttons.left < innerWidth / 2
            ? box(".tabbrowser-tab").left - buttons.right
            : buttons.left - box("#new-tab-button").right;
        }
        const buttons = box("#nav-bar > .titlebar-buttonbox-container");
        const isAtStart = buttons.left < innerWidth / 2;
        return isAtStart
          ? box("#back-button").left - buttons.right
          : buttons.left - box("#PanelUI-button").right;""",
        layout,
    )
    assert gap >= 12


SAMPLE_TAB_ROW = """
const done = arguments[arguments.length - 1];
const row = document.getElementById("TabsToolbar");
const edge = () => row.getBoundingClientRect().left;
const edges = [edge()];
gBrowser.selectedTab = gBrowser.tabs[arguments[0]];
const sample = () => {
  edges.push(edge());
  if (edges.length < 60) {
    requestAnimationFrame(sample);
  } else {
    done(edges);
  }
};
requestAnimationFrame(sample);
"""


def test_address_glides_to_its_new_width(browser: BrowserWindow) -> None:
    browser.set_preferences(meliodas__tabs__layout="row")
    browser.open("about:license", "about:newtab")
    browser.set_preferences(ui__prefersReducedMotion=0)
    browser.run("gBrowser.selectedTab = gBrowser.tabs[1]")
    browser.wait_until(
        """return !document.getElementById("meliodas-site")
          .hasAttribute("meliodas-resizing");"""
    )
    edges = browser.marionette.execute_async_script(SAMPLE_TAB_ROW, [0])

    distance = abs(edges[-1] - edges[0])
    between = {
        round(edge) for edge in edges
        if min(edges[0], edges[-1]) + 1 < edge < max(edges[0], edges[-1]) - 1
    }
    assert distance > 10
    assert len(between) >= 3
