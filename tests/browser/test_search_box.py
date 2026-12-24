import pytest
from browser_window import BrowserWindow

PAGES = ("about:license", "about:support", "about:config")


@pytest.fixture(autouse=True)
def three_tabs(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.open(*PAGES)


def test_site_name_opens_a_centred_box(browser: BrowserWindow) -> None:
    browser.click("meliodas-site-open")
    browser.wait_until("return gURLBar.focused")
    browser.wait_until(
        """const box = gURLBar.getBoundingClientRect();
        const middle = box.x + box.width / 2;
        return Math.round(box.width) === 640
          && Math.abs(middle - innerWidth / 2) < 2;"""
    )


def test_toolbar_keeps_the_site_name_while_open(
    browser: BrowserWindow,
) -> None:
    browser.press("l", "Meta")
    browser.wait_until("return gURLBar.focused")
    assert browser.text_of("meliodas-site-name-text") == "Licenses"
    assert browser.is_shown("#meliodas-site-name-text")


def test_escape_clears_then_returns_to_the_page(
    browser: BrowserWindow,
) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search('zebra')")
    browser.press("Escape")
    browser.wait_until("return gURLBar.value === '' && gURLBar.focused")
    browser.press("Escape")
    browser.wait_until(
        "return document.activeElement === gBrowser.selectedBrowser"
    )


def test_click_beside_the_box_closes_it(browser: BrowserWindow) -> None:
    browser.press("l", "Meta")
    browser.run(
        """gBrowser.tabContainer.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true }));"""
    )
    browser.wait_until("return !gURLBar.focused")


def test_open_tabs_are_offered(browser: BrowserWindow) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search('about:supp')")
    browser.wait_until(
        """return gURLBar.panel.querySelector(
          '.urlbarView-row[type="switchtab"]')"""
    )


def test_results_stop_at_eight(browser: BrowserWindow) -> None:
    assert (
        browser.run(
            "return Services.prefs.getIntPref('browser.urlbar.maxRichResults')"
        )
        == 8
    )


def test_new_tab_shortcut_opens_the_box(browser: BrowserWindow) -> None:
    browser.press("t", "Meta")
    browser.wait_until("return gBrowser.visibleTabs.length === 4")
    browser.wait_until("return gURLBar.focused")
    browser.wait_until(
        """return document.getElementById('meliodas-site-name-text')
          .textContent === 'New tab'"""
    )


def selected_command(browser: BrowserWindow) -> int:
    return browser.run("return gURLBar.view.selectedRowIndex")


def test_arrow_keys_move_through_the_command_grid(
    browser: BrowserWindow,
) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search('> ')")
    columns = browser.wait_until(
        """const list = gURLBar.panel.querySelector(
          ".urlbarView-results[actionmode]");
        return list?.children.length > 9
          && getComputedStyle(list).gridTemplateColumns.split(" ").length;"""
    )
    positions = []
    for key in ("ArrowDown", "ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"):
        browser.press(key)
        positions.append(selected_command(browser))
    browser.press("Escape")
    browser.press("Escape")

    assert columns == 3
    assert positions == [0, 3, 4, 1, 0]
