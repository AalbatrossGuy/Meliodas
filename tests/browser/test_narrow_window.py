from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

LAYOUTS = ("row", "in-tab", "growing", "two-lines", "list")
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
return document.getElementById(id).getBoundingClientRect().width;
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
