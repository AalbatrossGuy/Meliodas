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
const text = inPill(
  pill.hasAttribute("no-detail") ? ".heading" : ".text-content");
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
    ("detail", "is_beside"),
    [("", True), ("Lantern Books", True), (LONG_DETAIL, False)],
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


SHOW_FROM_MOZILLA = """
const [id, label, buttons] = arguments;
const box = gBrowser.getNotificationBox();
box.removeAllNotifications(true);
window.pressedButton = null;
const pill = await box.appendNotification(id, {
  label: label && { "l10n-id": label[0], "l10n-args": label[1] },
  priority: box.PRIORITY_SYSTEM,
}, buttons.map(name => ({
  "l10n-id": name,
  callback: () => { window.pressedButton = name; },
})), true);
await pill.updateComplete;
"""
WORDS = """
const pill = gBrowser.getNotificationBox().currentNotification;
const menu = pill.querySelector("menupopup");
return [
  pill.renderRoot.querySelector(".heading").textContent,
  pill.message,
  [...pill.buttonContainer.querySelectorAll(
    "moz-button:not(.notice-more)")].map(button => button.label),
  [...(menu?.children ?? [])].map(row => row.getAttribute("label")),
  Boolean(pill.renderRoot.querySelector(".icon")),
];
"""
STOP = "process-hang-stop-button"
MAIL_BUTTONS = [
    "protocolhandler-mailto-os-handler-yes-button",
    "protocolhandler-mailto-os-handler-no-button",
    "protocolhandler-never-allow-button",
]


@pytest.mark.parametrize(
    ("pill_id", "label", "buttons", "words"),
    [
        (
            "RESTORE_SESSION_STARTUP_INFOBAR",
            None,
            ["restore-session-startup-suggestion-button"],
            ["Open your tabs from last time?",
             "They’re also in the menu, under History.", ["Open tabs"], []],
        ),
        (
            "process-hang",
            ["process-hang-addon-message", {"addonName": "Example"}],
            [STOP],
            ["“Example” is slowing Meliodas down",
             "It’s an extension. You can turn it on again later.",
             ["Stop extension"], []],
        ),
        (
            "OS Protocol Registration: mailto",
            ["protocolhandler-mailto-handler-set", {"url": "mail.test"}],
            MAIL_BUTTONS,
            ["Open email links in mail.test?",
             "It then opens whenever you click an email address.",
             ["Use mail.test"], ["Never ask on this site"]],
        ),
        (
            "keyword-uri-fixup",
            ["keyword-uri-fixup-message", {"hostName": "http://router/"}],
            ["keyword-uri-fixup-go-to-button"],
            ["Did you mean the device “router”?", "", ["Go to router"], []],
        ),
    ],
)
def test_mozillas_messages_use_our_words(
    browser: BrowserWindow,
    pill_id: str,
    label: list[object] | None,
    buttons: list[str],
    words: list[object],
) -> None:
    browser.run_async(SHOW_FROM_MOZILLA, pill_id, label, buttons)
    assert browser.run(WORDS) == [*words, True]


def test_an_open_message_follows_new_words(browser: BrowserWindow) -> None:
    browser.run_async(
        SHOW_FROM_MOZILLA,
        "process-hang",
        ["process-hang-addon-message", {"addonName": "Example"}],
        [STOP],
    )
    browser.run(
        "gBrowser.getNotificationBox().currentNotification.label ="
        ' { "l10n-id": "process-hang-selected-tab-message" }'
    )
    browser.wait_until(
        lambda: browser.run(WORDS)[0] == "This page is slowing Meliodas down"
    )
    assert browser.run(WORDS)[2] == ["Stop page"]
    browser.run(
        "gBrowser.getNotificationBox().currentNotification"
        ".querySelector('moz-button').click()"
    )
    browser.wait_until("return window.pressedButton === arguments[0]", STOP)


def test_unknown_messages_keep_their_words(browser: BrowserWindow) -> None:
    browser.run_async(
        SHOW_FROM_MOZILLA,
        "something-new",
        ["process-hang-stop-button", {}],
        [STOP],
    )
    assert not browser.run(
        "return gBrowser.getNotificationBox().currentNotification.ownWording"
    )
