from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

ALL_LAYOUTS = ("row", "list", "in-tab", "growing", "two-lines", "classic")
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
        {
            "meliodas.tabs.layout": "row",
            "sidebar.verticalTabs": False,
        }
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


FOCUSED_ROW = """
const { activeElement } = document;
return [activeElement.className,
  activeElement.closest(".meliodas-tab-list-row")?.textContent ?? ""];
"""


def test_list_keeps_the_focus_when_a_tab_changes(
    browser: BrowserWindow,
) -> None:
    browser.click("meliodas-tabs")
    browser.press("ArrowDown")
    before = browser.run(FOCUSED_ROW)
    assert before[0] == "meliodas-tab-list-open"
    browser.run(
        """const other = gBrowser.tabs.find(tab => !tab.selected);
        other.label = "Changed";
        gBrowser._tabAttrModified(other, ["label"]);"""
    )
    browser.wait_until(
        "return document.getElementById('meliodas-tab-list')"
        ".textContent.includes('Changed')"
    )
    assert browser.run(FOCUSED_ROW)[0] == before[0]
    browser.press("Escape")


def test_list_shows_typed_words_as_plain_text(
    browser: BrowserWindow,
) -> None:
    browser.click("meliodas-tabs")
    browser.run(
        """const field = document.getElementById("meliodas-tab-list-search");
        field.value = "<b>bold</b>";
        field.dispatchEvent(new Event("input"));"""
    )
    browser.wait_until(
        "return document.getElementById('meliodas-tab-list')"
        ".textContent.includes('<b>bold</b>')"
    )
    browser.run("document.getElementById('meliodas-tab-list').hidePopover()")


def test_list_shows_tabs_of_a_folded_group(browser: BrowserWindow) -> None:
    browser.run(
        """const group = gBrowser.addTabGroup(gBrowser.tabs.slice(2));
        group.collapsed = true;"""
    )
    browser.click("meliodas-tabs")
    assert browser.run(ROW_COUNT) == len(PAGES)
    browser.press("Escape")


def test_switching_layouts_keeps_every_tab(browser: BrowserWindow) -> None:
    panels = "return gBrowser.tabs.map(tab => tab.linkedPanel)"
    browser.run("gBrowser.pinTab(gBrowser.tabs[1])")
    before = browser.run(panels)
    for layout, is_vertical in (
        ("row", False), ("row", True), ("list", True), ("list", False),
        ("in-tab", False), ("growing", False), ("two-lines", False),
        ("classic", False),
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
        const ids = ["urlbar-container", "tabbrowser-tabs", "PanelUI-button"];
        return edge > 190 && ids.every(id => {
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
        if (["two-lines", "classic"].includes(arguments[0])) {
          const buttons = box("#TabsToolbar > .titlebar-buttonbox-container");
          if (!buttons.width) {
            return null;
          }
          return buttons.left < innerWidth / 2
            ? box(".tabbrowser-tab").left - buttons.right
            : buttons.left - box("#new-tab-button").right;
        }
        const buttons = box("#nav-bar > .titlebar-buttonbox-container");
        if (!buttons.width) {
          return null;
        }
        const isAtStart = buttons.left < innerWidth / 2;
        return isAtStart
          ? box("#back-button").left - buttons.right
          : buttons.left - box("#PanelUI-button").right;""",
        layout,
    )
    if gap is None:
        pytest.skip("this desktop draws the window buttons itself")
    assert gap >= 12


SAMPLE_TAB_ROW = """
const done = arguments[arguments.length - 1];
const row = document.getElementById("TabsToolbar");
const reload = document.getElementById("meliodas-reload");
const edge = () => [row.getBoundingClientRect().left,
  reload.getBoundingClientRect().right];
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


def test_tabs_stay_still_while_the_address_changes(
    browser: BrowserWindow, site: LocalSite
) -> None:
    browser.set_preferences(meliodas__tabs__layout="row")
    browser.close_other_tabs()
    page = f"http://127.0.0.1:{site.port}/"
    browser.open("about:license", "about:newtab", page)
    browser.set_preferences(ui__prefersReducedMotion=0)
    count = browser.run("return gBrowser.tabs.length")
    browser.run("gBrowser.selectedTab = gBrowser.tabs[0]")
    for position in (*range(1, count), 0):
        edges = browser.marionette.execute_async_script(
            SAMPLE_TAB_ROW, [position]
        )
        for places in zip(*edges, strict=True):
            assert max(places) - min(places) < 1


AFTER_TABS = """
return gBrowser.tabContainer.nextElementSibling.id === "meliodas-more-tabs";
"""


def test_counter_waits_behind_the_tabs(browser: BrowserWindow) -> None:
    for is_vertical in (True, False):
        browser.set_preferences(
            meliodas__tabs__layout="row", sidebar__verticalTabs=is_vertical
        )
        browser.wait_until(
            "return (gBrowser.tabContainer.getAttribute('orient')"
            " === 'vertical') === arguments[0]",
            is_vertical,
        )
    browser.wait_until(AFTER_TABS)
    assert not browser.is_shown("#meliodas-more-tabs")


def test_fading_strip_ends_leave_the_tabs_alone(
    browser: BrowserWindow,
) -> None:
    inherited = browser.run(
        """const box = document.getElementById("tabbrowser-arrowscrollbox");
        box.style.setProperty("--start-fade", "12px");
        const fadeOf = element =>
          getComputedStyle(element).getPropertyValue("--start-fade");
        const fades = [fadeOf(box), fadeOf(gBrowser.selectedTab)];
        box.style.removeProperty("--start-fade");
        return fades;"""
    )
    assert inherited == ["12px", "0px"]


def test_hidden_address_cursor_rests_on_a_new_tab(
    browser: BrowserWindow,
) -> None:
    is_blinking = """return gURLBar.inputField.editor
      .selectionController.getCaretEnabled();"""
    browser.run("BrowserCommands.openTab()")
    browser.wait_until(
        "return gURLBar.focused && !gURLBar.hasAttribute('focused')"
    )
    browser.wait_until(lambda: not browser.run(is_blinking))
    browser.press("a")
    browser.wait_until(is_blinking)
    browser.press("Escape")
    browser.press("Escape")
    browser.run("gBrowser.removeTab(gBrowser.selectedTab)")
