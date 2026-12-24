from collections.abc import Iterator
from typing import Any

import pytest
from browser_window import BrowserWindow
from record_server import RecordServer
from sync_steps import (
    decrypted,
    push_from_other_device,
    sync_now,
    with_modules,
)

CHOOSE = """
const scheduler = sync("SyncScheduler");
await scheduler.chooseKind(arguments[1], arguments[2]);
await scheduler.running;
"""
ACTIVE_ENGINES = """
const engines = await sync("SyncScheduler").enginesFor({ everything: true });
return engines.map(({ name }) => name);
"""
KIND_OF = "return sync('SyncKinds').kindOf(arguments[1]);"
KINDS = "return sync('SyncKinds').ids;"
IS_ON = "return sync('SyncKinds').isOn(arguments[1]);"
ADD_BOOKMARK = """
const { guid } = await PlacesUtils.bookmarks.insert({
  parentGuid: PlacesUtils.bookmarks.unfiledGuid,
  title: arguments[1],
  url: `http://choices.test/${arguments[1]}`,
});
return guid;
"""
REMOVE_BOOKMARK = "await PlacesUtils.bookmarks.remove(arguments[1]);"
TITLES = """
const tree = await PlacesUtils.promiseBookmarksTree(
  PlacesUtils.bookmarks.unfiledGuid);
return (tree.children ?? []).map(({ title }) => title);
"""


@pytest.fixture(scope="module")
def records(browser: BrowserWindow) -> Iterator[RecordServer]:
    server = RecordServer()
    server.sign_in(browser)
    yield server
    server.close()


@pytest.fixture(autouse=True)
def everything_on_afterwards(
    browser: BrowserWindow, records: RecordServer
) -> Iterator[None]:
    yield
    for kind in with_modules(browser, KINDS):
        browser.run(
            "Services.prefs.clearUserPref(arguments[0])",
            f"meliodas.sync.off.{kind}",
        )


def choose(browser: BrowserWindow, kind: str, is_on: bool) -> None:
    with_modules(browser, CHOOSE, kind, is_on)


def stored_bookmarks(browser: BrowserWindow) -> dict[str, dict[str, Any]]:
    return {
        fields["title"]: fields
        for fields in decrypted(browser, "bookmarks")
        if not fields.get("deleted") and fields.get("title")
    }


def delete_on_other_device(browser: BrowserWindow, guid: str) -> None:
    folder = stored_bookmarks(browser)["unfiled"]
    folder.pop("uploadedAt", None)
    folder["children"] = [
        child for child in folder["children"] if child != guid
    ]
    removed = {"id": guid, "deleted": True}
    push_from_other_device(browser, "bookmarks", "unfiled", folder)
    push_from_other_device(browser, "bookmarks", guid, removed)


def test_bookmark_deleted_after_the_first_sync_stays_deleted(
    browser: BrowserWindow, records: RecordServer
) -> None:
    guid = with_modules(browser, ADD_BOOKMARK, "short-lived")
    assert sync_now(browser) == ["idle"]
    with_modules(browser, REMOVE_BOOKMARK, guid)
    assert sync_now(browser) == ["idle"]
    assert "short-lived" not in with_modules(browser, TITLES)
    assert "short-lived" not in stored_bookmarks(browser)


def test_every_kind_of_data_has_one_switch(
    browser: BrowserWindow, records: RecordServer
) -> None:
    engines = with_modules(browser, ACTIVE_ENGINES)
    kinds = with_modules(browser, KINDS)
    assert len(engines) == 12
    covered = {with_modules(browser, KIND_OF, name) for name in engines}
    assert covered == set(kinds)
    for kind in kinds:
        choose(browser, kind, False)
    assert with_modules(browser, ACTIVE_ENGINES) == []


def test_choices_survive_a_reset(
    browser: BrowserWindow, records: RecordServer
) -> None:
    choose(browser, "history", False)
    for reset in ("resetSyncState", "forgetServerState"):
        with_modules(browser, f"sync('SyncSettings').{reset}();")
        assert not with_modules(browser, IS_ON, "history")


def test_both_sides_meet_again_after_a_pause(
    browser: BrowserWindow, records: RecordServer
) -> None:
    names = ("kept", "gone-here", "gone-there", "renamed-there")
    guids = {
        name: with_modules(browser, ADD_BOOKMARK, name) for name in names
    }
    assert sync_now(browser) == ["idle"]
    before = stored_bookmarks(browser)
    assert set(names) <= set(before)

    choose(browser, "bookmarks", False)
    with_modules(browser, ADD_BOOKMARK, "new-here")
    with_modules(browser, REMOVE_BOOKMARK, guids["gone-here"])
    renamed = {**before["renamed-there"], "title": "new-name"}
    renamed.pop("uploadedAt", None)
    push_from_other_device(
        browser, "bookmarks", guids["renamed-there"], renamed
    )
    delete_on_other_device(browser, guids["gone-there"])
    assert sync_now(browser) == ["idle"]
    assert "new-here" not in stored_bookmarks(browser)
    assert "gone-there" in with_modules(browser, TITLES)

    choose(browser, "bookmarks", True)
    assert sync_now(browser) == ["idle"]
    expected = {"kept", "new-name", "new-here"}
    local = set(with_modules(browser, TITLES))
    assert expected <= local
    assert not {"gone-here", "gone-there", "renamed-there"} & local
    stored = set(stored_bookmarks(browser))
    assert expected <= stored
    assert not {"gone-here", "gone-there", "renamed-there"} & stored


def test_turning_tabs_off_takes_this_device_out(
    browser: BrowserWindow, records: RecordServer
) -> None:
    browser.open("https://choices.test/")
    assert sync_now(browser) == ["idle"]
    assert any(not tab.get("deleted") for tab in decrypted(browser, "tabs"))
    choose(browser, "tabs", False)
    assert all(tab.get("deleted") for tab in decrypted(browser, "tabs"))
    assert sync_now(browser) == ["idle"]
    assert all(tab.get("deleted") for tab in decrypted(browser, "tabs"))
