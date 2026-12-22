from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite
from record_server import RecordServer

NOTE = "compare the blue kettle prices"
TYPED = "half written reply about kettles"
FORM = """<!doctype html><title>Kettle shop</title>
<form autocomplete="off"><input id="reply"></form>
<input id="secret" type="password">"""
PARK = """
const { TabParking } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasparking/TabParking.sys.mjs");
TabParking.parkCurrent(window);
"""
PARKED = """
const { ParkedTabs } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs");
await ParkedTabs.init();
return ParkedTabs.list().map(tab => ({ ...tab }));
"""


@pytest.fixture(scope="module")
def records() -> Iterator[RecordServer]:
    server = RecordServer()
    yield server
    server.close()


@pytest.fixture(autouse=True)
def shop(browser: BrowserWindow, site: LocalSite) -> str:
    browser.close_other_tabs()
    browser.set_preferences(network__dns__localDomains="kettle.test")
    site.pages["/"] = FORM
    return f"http://kettle.test:{site.port}/"


def open_dialog(browser: BrowserWindow) -> None:
    browser.run_async(PARK)
    browser.wait_until(lambda: browser.in_dialog(
        "return Boolean(view.customElements.get('moz-button')"
        " && document.getElementById('park').checkVisibility())"
    ))


def test_parking_without_sync_keeps_the_tab(
    browser: BrowserWindow, shop: str
) -> None:
    browser.open(shop)
    browser.run_async(PARK)

    browser.wait_until(
        "return Boolean(gBrowser.getNotificationBox().currentNotification)"
    )
    assert browser.run("return gBrowser.currentURI.spec") == shop


def test_private_tab_is_never_parked(
    browser: BrowserWindow, records: RecordServer, shop: str
) -> None:
    records.sign_in(browser)
    with browser.private_window():
        browser.open(shop)
        browser.run_async(PARK)
        browser.wait_until(
            "return Boolean(gBrowser.getNotificationBox().currentNotification)"
        )
        assert browser.run("return gBrowser.currentURI.spec") == shop
    assert records.uploaded == []


def test_dialog_says_what_will_be_lost_and_cancel_keeps_the_tab(
    browser: BrowserWindow, records: RecordServer, shop: str
) -> None:
    records.sign_in(browser)
    browser.open(shop)
    browser.type_in_page("reply", TYPED)
    browser.type_in_page("secret", "not-to-be-kept")
    open_dialog(browser)

    shown = browser.in_dialog(
        "return [...document.querySelectorAll('#loss-list li')]"
        ".map(item => item.textContent)"
    )
    expected = [
        browser.text("meliodasParking", "parking-loss", loss=loss)
        for loss in ("guarded", "secrets")
    ]
    assert sorted(shown) == sorted(expected)

    browser.in_dialog("document.getElementById('cancel').click()")
    browser.wait_until(lambda: browser.in_dialog("return 1") is None)
    assert browser.run("return gBrowser.currentURI.spec") == shop
    assert records.uploaded == []


def test_park_stores_only_ciphertext_and_reopens(
    browser: BrowserWindow, records: RecordServer, shop: str
) -> None:
    records.sign_in(browser)
    browser.open(shop)
    open_dialog(browser)
    browser.in_dialog(
        """document.getElementById("note").value = given[0];
        document.getElementById("park").click();""",
        NOTE,
    )
    parked = browser.wait_until(lambda: browser.run_async(PARKED), seconds=12)

    assert [(tab["note"], tab["address"]) for tab in parked] == [(NOTE, shop)]
    assert browser.wait_until(
        "return gBrowser.currentURI.spec !== arguments[0]", shop
    )
    assert records.records("parked-contents")
    for plain in (NOTE, "kettle.test", "Kettle shop"):
        assert not records.holds(plain)
    on_disk = (browser.profile_folder() / "meliodas-parked-tabs.json")
    assert NOTE.encode() not in on_disk.read_bytes()

    browser.run_async(
        """const { TabParking } = ChromeUtils.importESModule(
          "moz-src:///browser/components/meliodasparking/TabParking.sys.mjs");
        await TabParking.open(window, arguments[0]);""",
        parked[0]["id"],
    )
    browser.wait_until(
        "return gBrowser.tabs.some(tab =>"
        " tab.linkedBrowser.currentURI.spec === arguments[0])",
        shop,
    )
    browser.wait_until(lambda: browser.run_async(PARKED) == [])
