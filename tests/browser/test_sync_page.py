from collections.abc import Iterator
from typing import Any

import pytest
from browser_window import BrowserWindow
from record_server import RecordServer
from sync_steps import sync_now, with_modules

ADD_DEVICE = """
const settings = sync("SyncSettings");
const ownId = settings.deviceId;
const [, id, name, tabs] = arguments;
Services.prefs.setStringPref("meliodas.sync.deviceId", id);
settings.deviceName = name;
try {
  await sync("SyncDevices").register(key);
  const collection = await SyncedCollection.open(key, "tabs");
  await collection.push([{ id, fields: { deviceName: name, tabs } }]);
} finally {
  settings.deviceName = "";
  Services.prefs.setStringPref("meliodas.sync.deviceId", ownId);
}
"""
ADD_BOOKMARK = """
await PlacesUtils.bookmarks.insert({
  parentGuid: PlacesUtils.bookmarks.unfiledGuid,
  title: "moving",
  url: "http://moving.test/",
});
"""
TITLE = "status-line"
MAP_TEXT = """
const page = gBrowser.selectedBrowser.contentDocument;
return [...(page?.querySelectorAll("#sync-map .node") ?? [])].map(
  node => node.getAttribute("aria-label"));
"""
SELECT = """
const { contentDocument: page, contentWindow } = gBrowser.selectedBrowser;
const node = [...page.querySelectorAll("#sync-map .node")].find(
  ({ ariaLabel }) => ariaLabel.startsWith(arguments[0]));
node.dispatchEvent(new contentWindow.MouseEvent("click", { bubbles: true }));
"""
SHOWN = """
const part = gBrowser.selectedBrowser.contentDocument
  ?.getElementById(arguments[0]);
return part?.checkVisibility() ? part.textContent.trim() : "";
"""


@pytest.fixture(scope="module")
def records(browser: BrowserWindow) -> Iterator[RecordServer]:
    server = RecordServer()
    server.sign_in(browser)
    tabs = [{"title": "Evening trains", "url": "https://trains.test/"}]
    with_modules(browser, ADD_DEVICE, "a-device", "", tabs)
    with_modules(browser, ADD_DEVICE, "b-device", "Kitchen", [])
    assert sync_now(browser) == ["idle"]
    yield server
    server.close()


@pytest.fixture(autouse=True)
def sync_page(browser: BrowserWindow, records: RecordServer) -> None:
    browser.close_other_tabs()
    browser.open("about:meliodas-sync")
    browser.wait_until(lambda: len(browser.run(MAP_TEXT)) == 4)


def shown(browser: BrowserWindow, part: str) -> Any:
    return browser.run(SHOWN, part)


def test_devices_are_numbered_unless_they_have_a_name(
    browser: BrowserWindow,
) -> None:
    names = browser.run(MAP_TEXT)
    assert names[0] == "Server"
    assert names[1] == "Device 1, This device"
    assert names[2].startswith("Device 2, ")
    assert names[3].startswith("Kitchen, ")
    assert shown(browser, TITLE) == "Everything is up to date"
    assert browser.own_errors() == []


def test_selecting_a_part_shows_its_details(browser: BrowserWindow) -> None:
    assert shown(browser, "own-device")
    browser.run(SELECT, "Device 2")
    assert shown(browser, "tab-list") == "Evening trains"
    assert not shown(browser, "own-device")
    browser.run(SELECT, "Kitchen")
    assert shown(browser, "tab-list") == "No open tabs to show"
    browser.run(SELECT, "Server")
    assert shown(browser, "sealed-sample")


def test_only_real_changes_move(browser: BrowserWindow) -> None:
    assert sync_now(browser) == ["idle"]
    browser.open("about:meliodas-sync")
    browser.wait_until(lambda: len(browser.run(MAP_TEXT)) == 4)
    waiting = shown(browser, "activity-line")
    assert sync_now(browser) == ["idle"]
    assert shown(browser, "activity-line") == waiting
    with_modules(browser, ADD_BOOKMARK)
    assert sync_now(browser) == ["idle"]
    assert "in Bookmarks" in shown(browser, "activity-line")


def test_refusal_is_shown_and_devices_stay(
    browser: BrowserWindow, records: RecordServer
) -> None:
    records.refusal = 403
    sync_now(browser)
    browser.wait_until(lambda: shown(browser, TITLE) == "Not allowed yet")
    assert "sync role in Keycloak" in shown(browser, "error-list")
    assert len(browser.run(MAP_TEXT)) == 4
    records.refusal = 0
    browser.run(
        "gBrowser.contentDocument.getElementById('try-again-button').click()"
    )
    browser.wait_until(
        lambda: shown(browser, TITLE) == "Everything is up to date"
    )


def test_a_kind_can_be_switched_off_here(browser: BrowserWindow) -> None:
    flip = """const { contentDocument: page } = gBrowser.selectedBrowser;
    page.querySelector("#kind-list input").click();"""
    is_on = "return sync('SyncKinds').isOn('bookmarks');"
    browser.run(flip)
    browser.wait_until(lambda: not with_modules(browser, is_on))
    browser.run(flip)
    browser.wait_until(lambda: with_modules(browser, is_on))
