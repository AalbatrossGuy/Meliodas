from browser_window import BrowserWindow


def test_everyday_use_logs_no_errors_of_ours(browser: BrowserWindow) -> None:
    browser.open("about:license", "about:meliodas-parked", "about:support")
    for layout in ("list", "row"):
        browser.set_preferences(meliodas__tabs__layout=layout)
    for is_vertical in (True, False):
        browser.set_preferences(sidebar__verticalTabs=is_vertical)
        browser.wait_until(
            "return gBrowser.tabContainer.verticalMode === arguments[0]",
            is_vertical,
        )
    browser.press("l", "Meta")
    browser.press("Escape")
    browser.press("t", "Meta")
    browser.press("w", "Meta")
    assert browser.own_errors() == []
