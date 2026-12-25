from collections.abc import Iterator

import pytest
from bar_scripts import COVERED_PARTS, DRAG_AREAS
from browser_window import BrowserWindow

LAYOUTS = ("row", "in-tab", "growing", "two-lines", "list", "classic")
EXTRA_TOOLS = ("save-page-button", "print-button", "find-button")
ADD_TOOLS = """
for (const id of arguments[0]) {
  CustomizableUI.addWidgetToArea(id, CustomizableUI.AREA_NAVBAR);
}
"""
REMOVE_TOOLS = """
for (const id of arguments[0]) {
  CustomizableUI.removeWidgetFromArea(id);
}
"""
OVERLAPS = """
const parts = [
  ...document.querySelectorAll(`#back-button, #meliodas-site, #meliodas-tabs,
    #meliodas-more-tabs, #new-tab-button, #tabs-newtab-button,
    #meliodas-new-tab, #PanelUI-button`),
  ...arguments[0].map(id => document.getElementById(id)),
].filter(part => part.checkVisibility({ visibilityProperty: true }))
  .map(part => [part.id, part.getBoundingClientRect()])
  .filter(([, box]) => box.width > 1);
const isInside = ([, box]) => box.left >= 0 && box.right <= innerWidth;
const overlaps = ([, one], [, other]) =>
  one.left < other.right - 1 && other.left < one.right - 1
  && one.top < other.bottom && other.top < one.bottom;
const problems = parts.filter(part => !isInside(part)).map(([id]) => id);
parts.forEach((part, index) => {
  for (const other of parts.slice(index + 1)) {
    if (overlaps(part, other)) {
      problems.push(`${part[0]} and ${other[0]}`);
    }
  }
});
return problems;
"""
NAME_WIDTH = """
const id = arguments[0] === "in-tab" ? "meliodas-tab-site"
  : "meliodas-site-name";
const name = arguments[0] === "classic" ? gURLBar.inputField
  : document.getElementById(id);
return name.getBoundingClientRect().width;
"""


@pytest.fixture(scope="module", autouse=True)
def full_toolbar(browser: BrowserWindow) -> Iterator[None]:
    size = browser.run("return [outerWidth, outerHeight]")
    browser.run(ADD_TOOLS, list(EXTRA_TOOLS))
    browser.open("about:license", "about:support", "about:buildconfig")
    yield
    browser.run(REMOVE_TOOLS, list(EXTRA_TOOLS))
    browser.set_preference_map({"meliodas.tabs.layout": "row"})
    browser.run("window.resizeTo(...arguments)", *size)
    browser.close_other_tabs()


@pytest.mark.parametrize("width", [500, 620, 760, 900])
@pytest.mark.parametrize("layout", LAYOUTS)
def test_nothing_overlaps(
    browser: BrowserWindow, layout: str, width: int
) -> None:
    browser.set_preference_map({"meliodas.tabs.layout": layout})
    browser.run("window.resizeTo(arguments[0], 500)", width)
    browser.wait_until(f"return innerWidth === {width}")
    browser.wait_until(
        lambda: browser.run(OVERLAPS, list(EXTRA_TOOLS)) == []
    )
    assert browser.run(NAME_WIDTH, layout) > 30


@pytest.mark.parametrize("tools", [[], list(EXTRA_TOOLS)])
@pytest.mark.parametrize("layout", ["row", "growing"])
def test_one_tab_and_a_new_one_stay_in_reach(
    browser: BrowserWindow, layout: str, tools: list[str]
) -> None:
    browser.run(REMOVE_TOOLS, list(EXTRA_TOOLS))
    browser.run(ADD_TOOLS, tools)
    browser.close_other_tabs()
    browser.set_preference_map({"meliodas.tabs.layout": layout})
    browser.run("window.resizeTo(500, 500)")
    browser.wait_until(
        """const isShown = selector => [...document.querySelectorAll(selector)]
          .some(part => part.checkVisibility({ visibilityProperty: true }));
        return isShown(".tabbrowser-tab, #meliodas-more-tabs")
          && isShown("#tabs-newtab-button, #new-tab-button");"""
    )


@pytest.fixture
def side_tabs(browser: BrowserWindow) -> Iterator[BrowserWindow]:
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.wait_until("return SidebarController._state.launcherExpanded")
    yield browser
    browser.set_preference_map(
        {
            "sidebar.verticalTabs": False,
            "meliodas.sidebar.shows": "always",
            "meliodas.sidebar.opens": "beside",
            "intl.l10n.pseudo": "",
        }
    )
    browser.run("window.resizeTo(1280, 800)")


def test_side_tabs_fit_a_short_window(side_tabs: BrowserWindow) -> None:
    side_tabs.run("window.resizeTo(700, 250)")
    side_tabs.wait_until("return innerHeight <= 250")
    side_tabs.wait_until(
        lambda: not side_tabs.run(COVERED_PARTS)["covered"]
    )


def test_bar_over_the_page_can_be_resized(side_tabs: BrowserWindow) -> None:
    side_tabs.set_preference_map(
        {"meliodas.sidebar.opens": "over", "meliodas.sidebar.shows": "peek"}
    )
    side_tabs.click("meliodas-peek")
    side_tabs.wait_until(
        "return document.querySelector("
        "':root[meliodas-sidebar-state=open]')"
    )
    width = "return document.getElementById('nav-bar').clientWidth"
    for wanted in (320, 230, 200):
        side_tabs.run(
            """const splitter =
              document.getElementById("sidebar-launcher-splitter");
            const from = splitter.getBoundingClientRect().left + 2;
            const to = arguments[0];
            const send = (type, across, buttons) =>
              window.synthesizeMouseEvent(type, across, 200, { buttons }, {});
            send("mousedown", from, 1);
            send("mousemove", to, 1);
            send("mouseup", to, 0);""",
            wanted,
        )
        side_tabs.wait_until(f"{width} === {wanted}")


DRAGGED_TAB_MOVES = """
const tab = gBrowser.selectedTab;
const top = () => tab.getBoundingClientRect().top;
const before = top();
tab.style.top =
  `${before - gBrowser.tabContainer.getBoundingClientRect().top}px`;
tab.setAttribute("dragtarget", "");
const after = top();
tab.removeAttribute("dragtarget");
tab.style.top = "";
return after - before;
"""


def test_a_dragged_side_tab_starts_where_it_was(
    side_tabs: BrowserWindow,
) -> None:
    side_tabs.open("about:license", "about:support")
    side_tabs.run("gBrowser.selectedTab = gBrowser.tabs.at(-1)")
    assert side_tabs.run(DRAGGED_TAB_MOVES) == 0
    side_tabs.close_other_tabs()


def test_open_menu_survives_moving_the_tabs(
    side_tabs: BrowserWindow,
) -> None:
    side_tabs.run("PanelUI.show()")
    side_tabs.wait_until("return PanelUI.panel?.state === 'open'")
    side_tabs.set_preferences(sidebar__verticalTabs=False)
    side_tabs.wait_until("return !gBrowser.tabContainer.verticalMode")
    side_tabs.run("document.documentElement.getBoundingClientRect()")
    assert side_tabs.run("return PanelUI.panel.state") == "open"
    side_tabs.run("PanelUI.hide()")
    side_tabs.wait_until("return PanelUI.panel.state === 'closed'")


def test_side_tabs_are_mirrored_right_to_left(
    side_tabs: BrowserWindow,
) -> None:
    side_tabs.set_preferences(intl__l10n__pseudo="bidi")
    side_tabs.wait_until(
        "return document.documentElement.matches(':-moz-locale-dir(rtl)')"
    )
    for shows in ("always", "peek"):
        side_tabs.set_preference_map({"meliodas.sidebar.shows": shows})
        if shows == "peek":
            side_tabs.click("meliodas-peek")
            side_tabs.wait_until(
                "return document.querySelector("
                "':root[meliodas-sidebar-state=open]')"
            )
        assert not side_tabs.run(COVERED_PARTS)["covered"]
        assert not side_tabs.run(DRAG_AREAS)["controls"]
        assert side_tabs.run(
            """return Math.abs(innerWidth - document
              .getElementById("nav-bar").getBoundingClientRect().right) < 1"""
        )


@pytest.mark.parametrize("layout", ["row", "growing", "in-tab"])
def test_pinned_tabs_stay_clear_of_the_buttons(
    browser: BrowserWindow, layout: str
) -> None:
    browser.close_other_tabs()
    browser.set_preferences(meliodas__tabs__layout=layout)
    browser.run(
        """for (let count = 0; count < 9; count++) {
          gBrowser.addTrustedTab("about:license", { skipAnimation: true });
        }
        gBrowser.tabs.slice(0, 8).forEach(tab => gBrowser.pinTab(tab));
        window.resizeTo(600, 600);"""
    )
    browser.wait_until("return innerWidth < 700")
    browser.wait_until(
        """const pinned = document.getElementById("pinned-tabs-container");
        const button = document.getElementById("meliodas-more-tabs");
        return button.checkVisibility()
          && pinned.getBoundingClientRect().right
            <= button.getBoundingClientRect().left;"""
    )
    browser.run(
        """window.resizeTo(1280, 800);
        gBrowser.tabs.filter(tab => tab.pinned)
          .forEach(tab => gBrowser.unpinTab(tab));"""
    )
    browser.close_other_tabs()
    browser.set_preferences(meliodas__tabs__layout="row")
