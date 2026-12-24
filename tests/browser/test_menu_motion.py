import json
from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

from test_editor import open_editor

STILL = "ui.prefersReducedMotion"
IS_MENU_OPEN = (
    "return document.getElementById('appMenu-popup').state === 'open'"
)
PAGE_HEIGHTS = """
const frame = document.getElementById("appMenu-mainView")
  .closest(".panel-viewcontainer");
const height = () => Math.round(frame.getBoundingClientRect().height);
const heights = [height()];
document.getElementById(arguments[0]).doCommand();
const end = performance.now() + 500;
while (performance.now() < end) {
  heights.push(height());
  await new Promise(resolve => requestAnimationFrame(resolve));
}
return heights;
"""
MENU_FADE = """
const done = arguments[arguments.length - 1];
const menu = document.getElementById("menu");
const seen = [];
const end = performance.now() + 500;
const look = () => {
  const { visibility, opacity } = getComputedStyle(menu);
  seen.push([visibility, Number(opacity)]);
  if (performance.now() < end) {
    requestAnimationFrame(look);
  } else {
    done(JSON.stringify([seen, menu.contains(document.activeElement)]));
  }
};
document.getElementById("menu-button").click();
look();
"""


@pytest.fixture
def main_menu(browser: BrowserWindow) -> Iterator[BrowserWindow]:
    browser.run("PanelUI.show()")
    browser.wait_until(IS_MENU_OPEN)
    yield browser
    browser.run("PanelUI.hide()")
    browser.run(f"Services.prefs.clearUserPref('{STILL}')")


def test_more_and_back_change_height_smoothly(
    main_menu: BrowserWindow,
) -> None:
    for row in ("appMenu-meliodas-more", "appMenu-meliodas-back"):
        heights = main_menu.run_async(PAGE_HEIGHTS, row)
        ordered = sorted(heights, reverse=heights[0] > heights[-1])
        assert heights == ordered
        assert len(set(heights)) > 4


def test_reduced_motion_changes_at_once(main_menu: BrowserWindow) -> None:
    main_menu.set_preference_map({STILL: 1})
    main_menu.wait_until(
        "return matchMedia('(prefers-reduced-motion: reduce)').matches"
    )
    heights = main_menu.run_async(PAGE_HEIGHTS, "appMenu-meliodas-more")
    assert len(set(heights)) == 2


def editor_menu_fade(
    browser: BrowserWindow,
) -> tuple[list[tuple[str, float]], bool]:
    browser.marionette.set_context("content")
    try:
        outcome = browser.marionette.execute_async_script(MENU_FADE)
    finally:
        browser.marionette.set_context("chrome")
    seen, has_focus = json.loads(outcome)
    return seen, has_focus


def test_editor_menu_fades_both_ways(browser: BrowserWindow) -> None:
    browser.run("gBrowser.selectedTab = gBrowser.addTrustedTab('about:blank')")
    browser.close_other_tabs()
    open_editor(browser)
    opened, closed = ["visible", 1], ["hidden", 0]
    for final, has_menu_focus in ((opened, True), (closed, False)):
        seen, has_focus = editor_menu_fade(browser)
        assert any(0.1 < opacity < 0.9 for _, opacity in seen)
        assert seen[-1] == final
        assert has_focus is has_menu_focus
