import json
from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

BAR = "meliodas-paperwork"
UPLOAD = "/api/documents/post_document/"
RECEIPT = """<!doctype html><title>Order confirmed</title>
<meta property="og:site_name" content="Lantern Books">
<h1>Thank you for your order</h1>
<p>Order number: LB-{number}</p><p>3 December 2026</p>
<p>Total: $42.50</p><p>Paid with Visa</p>"""
PRODUCT = """<!doctype html><title>A lantern</title><h1>Brass lantern</h1>
<p>Order number: not yet</p><p>Total: $42.50</p><button>Add to cart</button>"""
NORMAL_TAB = """
const { BrowserWindowTracker } = ChromeUtils.importESModule(
  "resource:///modules/BrowserWindowTracker.sys.mjs");
const win = BrowserWindowTracker.getTopWindow({ private: false });
win.gBrowser.selectedTab = win.gBrowser.addTab(arguments[0], {
  triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
});
"""
OFFER_IN_NORMAL_WINDOW = """
const { BrowserWindowTracker } = ChromeUtils.importESModule(
  "resource:///modules/BrowserWindowTracker.sys.mjs");
const win = BrowserWindowTracker.getTopWindow({ private: false });
return Boolean(win.gBrowser.getNotificationBox()
  .getNotificationWithValue(arguments[0]));
"""
SAVE_CURRENT = """
const { Paperwork } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/Paperwork.sys.mjs");
await Paperwork.saveCurrentPage(window);
"""


def json_answer(value: object) -> Answer:
    return Answer(json.dumps(value), content_type="application/json")


def named_things(sent: bytes) -> Answer:
    return json_answer({"id": 7} if sent else {"results": []})


@pytest.fixture(scope="module")
def paperless() -> Iterator[LocalSite]:
    server = LocalSite()
    server.pages.update({
        "/api/tags/": named_things,
        "/api/custom_fields/": named_things,
        "/api/correspondents/": named_things,
        UPLOAD: json_answer("task-1"),
        "/api/tasks/": json_answer([{"status": "SUCCESS"}]),
    })
    yield server
    server.close()


@pytest.fixture(scope="module", autouse=True)
def connected(browser: BrowserWindow, paperless: LocalSite) -> None:
    browser.set_preferences(network__dns__localDomains="books.test")
    browser.open("about:license")
    browser.run_async(SAVE_CURRENT)
    browser.wait_until(lambda: browser.in_dialog(
        "return Boolean(document.getElementById('access-key')?.shadowRoot)"
    ))
    browser.in_dialog(
        """document.getElementById("address").value = given[0];
        document.getElementById("access-key").value = "made-up-key";
        document.getElementById("connect").click();""",
        f"http://127.0.0.1:{paperless.port}",
    )
    browser.wait_until(lambda: browser.in_dialog("return 1") is None)


@pytest.fixture(autouse=True)
def shop(browser: BrowserWindow, site: LocalSite) -> str:
    browser.close_other_tabs()
    site.pages.update({
        "/receipt": RECEIPT.format(number="90211"),
        "/second": RECEIPT.format(number="55555"),
        "/product": PRODUCT,
    })
    return f"http://books.test:{site.port}"


def offered(browser: BrowserWindow) -> None:
    browser.wait_until(lambda: browser.bar(BAR), seconds=12)


def button(browser: BrowserWindow, message_id: str) -> str:
    return browser.text("meliodasPaperwork", message_id)


def test_receipt_is_offered_and_sent_only_after_confirming(
    browser: BrowserWindow, paperless: LocalSite, shop: str
) -> None:
    browser.open(f"{shop}/receipt")
    offered(browser)
    assert UPLOAD not in paperless.paths()

    browser.press_bar(BAR, button(browser, "paperwork-save"))
    browser.wait_until(lambda: browser.in_dialog(
        "return document.getElementById('number').value === 'LB-90211'"
    ))
    assert browser.in_dialog(
        "return ['shop', 'date', 'amount', 'currency', 'kind']"
        ".map(id => document.getElementById(id).value)"
    ) == ["Lantern Books", "2026-12-03", "42.50", "USD", "receipt"]
    assert UPLOAD not in paperless.paths()

    browser.in_dialog("document.getElementById('file').click()")
    browser.wait_until(lambda: UPLOAD in paperless.paths(), seconds=15)
    assert paperless.received("Lantern Books receipt LB-90211")


def test_shopping_page_is_not_offered(
    browser: BrowserWindow, shop: str
) -> None:
    browser.open(f"{shop}/product")
    browser.run(NORMAL_TAB, f"{shop}/second")
    offered(browser)

    browser.run("gBrowser.selectedTab = gBrowser.tabs[0]")
    assert browser.bar(BAR) is None


def test_private_receipt_is_not_offered(
    browser: BrowserWindow, shop: str
) -> None:
    with browser.private_window():
        browser.open(f"{shop}/second")
        browser.run(NORMAL_TAB, f"{shop}/second")
        browser.wait_until(OFFER_IN_NORMAL_WINDOW, BAR, seconds=12)
        assert browser.bar(BAR) is None
