from browser_window import BrowserWindow

SAME_KEYS = """
return [...document.querySelectorAll("key")].filter(key => {
  const modifiers = (key.getAttribute("modifiers") || "").split(/[ ,]+/).sort();
  return key.getAttribute("key")?.toLowerCase() === "n"
    && modifiers.join() === "accel,shift";
}).map(key => key.id);
"""


def test_shift_n_opens_a_private_window(browser: BrowserWindow) -> None:
    marionette = browser.marionette
    browser.wait_until(lambda: browser.run(SAME_KEYS))
    assert browser.run(SAME_KEYS) == ["key_privatebrowsing"]
    first = marionette.current_chrome_window_handle
    known = set(marionette.chrome_window_handles)

    browser.press("N", "Meta", "Shift")

    opened = browser.wait_until(
        lambda: set(marionette.chrome_window_handles) - known, seconds=20
    ).pop()
    marionette.switch_to_window(opened)
    try:
        browser.wait_until(
            "return window.gBrowserInit?.delayedStartupFinished", seconds=20
        )
        assert browser.run(
            "return PrivateBrowsingUtils.isWindowPrivate(window)"
        )
    finally:
        browser.run("window.close()")
        marionette.switch_to_window(first)
