from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

WIDTHS_WHILE_SWITCHING = """
const [order, done] = arguments;
const seen = new Set();
let frame = 0;
const sample = () => {
  if (frame % 30 === 0 && order.length) {
    gBrowser.selectedTab = gBrowser.tabs[order.shift()];
  }
  frame += 1;
  for (const tab of gBrowser.tabs) {
    seen.add(Math.round(tab.getBoundingClientRect().width));
  }
  if (order.length || frame % 30) {
    requestAnimationFrame(sample);
  } else {
    done([...seen]);
  }
};
requestAnimationFrame(sample);
"""
IS_SETTLED = """
return gBrowser.tabs.length === arguments[0] &&
  gBrowser.tabs.every(tab => tab.hasAttribute("fadein")) &&
  !document.getAnimations().some(({ transitionProperty }) =>
    /width/.test(transitionProperty ?? ""));
"""


@pytest.fixture(autouse=True)
def usual_tabs_afterwards(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    yield
    browser.close_other_tabs()
    browser.set_preference_map({"meliodas.tabs.layout": "row"})


@pytest.mark.parametrize("layout", ["row", "growing", "two-lines", "classic"])
@pytest.mark.parametrize("count", [3, 7, 14])
def test_tabs_keep_their_width_when_switching(
    browser: BrowserWindow, layout: str, count: int
) -> None:
    browser.set_preference_map({"meliodas.tabs.layout": layout})
    browser.set_preferences(ui__prefersReducedMotion=0)
    browser.open(*["about:license"] * count)
    browser.wait_until(IS_SETTLED, count)
    widths = browser.marionette.execute_async_script(
        WIDTHS_WHILE_SWITCHING, [[1, count - 1, 0]]
    )
    assert max(widths) - min(widths) <= 1
    assert 96 <= min(widths) <= 222
