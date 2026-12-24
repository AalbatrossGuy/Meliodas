import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

PILL = "meliodas-test-pill"
SHOW = """
const { showNotice } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/Notices.sys.mjs");
const [id, title, detail, usual, rare] = arguments;
const box = gBrowser.getNotificationBox();
const choice = (label, isRare) => ({ label, isRare, primary: !isRare,
  callback: () => { window.pickedChoice = label; } });
await showNotice(box, { id, text: { title, detail }, isInstant: true,
  priority: box.PRIORITY_INFO_HIGH,
  buttons: [...usual.map(label => choice(label, false)),
    ...rare.map(label => choice(label, true))] });
"""
PLACES = """
const pill = gBrowser.getNotificationBox()
  .getNotificationWithValue(arguments[0]);
const inPill = name => pill.renderRoot.querySelector(name)
  .getBoundingClientRect();
const text = inPill(".text-content");
const close = inPill(".close");
const outer = pill.getBoundingClientRect();
const page = gBrowser.selectedBrowser.getBoundingClientRect();
const buttons = [...pill.buttonContainer.querySelectorAll("moz-button")]
  .map(button => button.getBoundingClientRect());
const middle = box => (box.top + box.bottom) / 2;
return {
  isInsidePage: outer.left >= page.left && outer.right <= page.right,
  offCentre: Math.abs((outer.left + outer.right - page.left - page.right) / 2),
  buttonRows: new Set(buttons.map(({ top }) => Math.round(top))).size,
  isBeside: buttons[0].top < text.bottom,
  offMiddle: Math.abs(middle(buttons[0]) - middle(text)),
  offStart: Math.abs(buttons[0].left - text.left),
  textHeight: text.height,
  gapToClose: close.left - Math.max(...buttons.map(({ right }) => right)),
};
"""
LONG_DETAIL = (
    "It was registered again on December 2, 2026, after you first used it. "
    "MelPass, its permissions and its old data are paused here."
)


@pytest.fixture(autouse=True)
def page_to_cover(browser: BrowserWindow, site: LocalSite) -> None:
    site.pages["/"] = "<title>Order</title><h1>Thank you</h1>"
    browser.close_other_tabs()
    browser.open(f"http://127.0.0.1:{site.port}/")


@pytest.mark.parametrize("width", [1200, 480])
@pytest.mark.parametrize(
    ("detail", "is_beside"), [("Lantern Books", True), (LONG_DETAIL, False)]
)
def test_buttons_line_up_beside_or_below_the_text(
    browser: BrowserWindow, width: int, detail: str, is_beside: bool
) -> None:
    earlier_width = browser.run("return window.outerWidth")
    browser.run("window.resizeTo(arguments[0], window.outerHeight)", width)
    browser.run_async(SHOW, PILL, "Save this?", detail, ["Save"], ["Never"])
    places = browser.run(PLACES, PILL)
    browser.run(
        "window.resizeTo(arguments[0], window.outerHeight)", earlier_width
    )

    assert places["isInsidePage"]
    assert places["offCentre"] <= 1
    assert places["buttonRows"] == 1
    assert places["gapToClose"] >= 0
    assert places["isBeside"] is is_beside
    if is_beside:
        assert places["offMiddle"] <= 1
        assert places["textHeight"] <= 40
    else:
        assert places["offStart"] <= 1


def test_rare_choices_sit_behind_the_dots(browser: BrowserWindow) -> None:
    browser.run_async(SHOW, PILL, "Save this?", "", ["Save"], ["Never"])
    find_menu = f"""const pill = gBrowser.getNotificationBox()
      .getNotificationWithValue("{PILL}");
    const menu = pill.querySelector("menupopup");"""

    browser.run(f"{find_menu} pill.querySelector('.notice-more').click()")
    browser.wait_until(f"{find_menu} return menu.state === 'open'")
    browser.run(f"{find_menu} menu.activateItem(menu.firstElementChild)")

    browser.wait_until("return window.pickedChoice === 'Never'")
    browser.wait_until(lambda: browser.bar(PILL) is None)
