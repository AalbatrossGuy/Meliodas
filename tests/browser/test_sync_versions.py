import json
from collections.abc import Iterator
from typing import Any

import pytest
from browser_window import BrowserWindow
from record_server import RecordServer
from sync_steps import decrypted, sealed_elsewhere, sync_now, with_modules

ELSEWHERE = "other-device"
RULE_ID = """
const { HiddenRecordIds } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/HiddenRecordIds.sys.mjs");
const ids = await HiddenRecordIds.create(
  key, "search-rule:", "meliodas-search-rule-id-v1");
return ids.idFor(arguments[1]);
"""
SET_RULE = """
await SiteRules.init();
SiteRules.set(arguments[1], arguments[2]);
"""
ADD_BOOKMARKS = """
await PlacesUtils.bookmarks.insertTree({
  guid: PlacesUtils.bookmarks.unfiledGuid,
  children: Array.from({ length: arguments[2] }, (_, index) => ({
    title: `${arguments[1]} ${index}`,
    url: `http://many.test/${arguments[1]}/${index}`,
  })),
});
"""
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


def level_of(browser: BrowserWindow, site: str) -> str:
    return with_modules(
        browser, "return SiteRules.levelOf(arguments[1]);", site
    )


def rule(site: str, level: str, decided_at: int) -> dict[str, Any]:
    return {"site": site, "level": level, "decidedAt": decided_at}


def store_rule_elsewhere(
    browser: BrowserWindow,
    records: RecordServer,
    fields: dict[str, Any],
    version: int,
) -> None:
    record_id = with_modules(browser, RULE_ID, fields["site"])
    sealed = sealed_elsewhere(browser, "prefs", record_id, fields, version)
    records.store("prefs", [sealed], ELSEWHERE)


def test_older_copy_from_the_server_is_refused_and_repaired(
    browser: BrowserWindow, records: RecordServer
) -> None:
    site = "replayed.test"
    with_modules(browser, SET_RULE, site, "raised")
    assert sync_now(browser) == ["idle"]
    record_id = with_modules(browser, RULE_ID, site)
    first_copy = dict(records.records("prefs")[record_id])
    with_modules(browser, SET_RULE, site, "hidden")
    assert sync_now(browser) == ["idle"]

    records.store("prefs", [first_copy], ELSEWHERE)
    state, problem = sync_now(browser)

    assert state == "idle" and "1 older copies" in problem
    assert level_of(browser, site) == "hidden"
    with_modules(browser, SET_RULE, site, "lowered")
    assert sync_now(browser) == ["idle"]
    assert records.records("prefs")[record_id]["payload"] != (
        first_copy["payload"]
    )


def test_wrong_clock_cannot_pin_a_record(
    browser: BrowserWindow, records: RecordServer
) -> None:
    site = "far-future.test"
    far_ahead = 4_000_000_000_000
    store_rule_elsewhere(browser, records, rule(site, "hidden", far_ahead), 1)
    assert sync_now(browser) == ["idle"]
    assert level_of(browser, site) == "hidden"

    store_rule_elsewhere(browser, records, rule(site, "raised", 5), 2)
    assert sync_now(browser) == ["idle"]

    assert level_of(browser, site) == "raised"


def test_same_step_is_decided_by_the_clock_and_a_later_step_wins(
    browser: BrowserWindow, records: RecordServer
) -> None:
    outcomes = {}
    for site, version, decided_at in (
        ("tie-old.test", 2, 5),
        ("tie-new.test", 2, 3_000_000_000_000),
        ("later-step.test", 3, 5),
    ):
        store_rule_elsewhere(browser, records, rule(site, "raised", 1), 1)
        assert sync_now(browser) == ["idle"]
        with_modules(browser, SET_RULE, site, "lowered")
        store_rule_elsewhere(
            browser, records, rule(site, "hidden", decided_at), version
        )
        assert sync_now(browser) == ["idle"]
        outcomes[site] = level_of(browser, site)

    assert outcomes == {
        "tie-old.test": "lowered",
        "tie-new.test": "hidden",
        "later-step.test": "hidden",
    }


def test_change_made_elsewhere_during_an_upload_is_not_lost(
    browser: BrowserWindow, records: RecordServer
) -> None:
    with_modules(browser, ADD_BOOKMARKS, "before", 1)
    assert sync_now(browser) == ["idle"]
    folder = next(
        fields
        for fields in decrypted(browser, "bookmarks")
        if fields["id"] == "unfiled"
    )
    added_id = "addedElse001"
    added = {
        "id": added_id,
        "type": "bookmark",
        "parentid": "unfiled",
        "parentName": "unfiled",
        "title": "Added elsewhere",
        "bmkUri": "http://elsewhere.test/",
        "dateAdded": 1_700_000_000_000,
    }
    folder["children"] = [*folder["children"], added_id]
    from_elsewhere = [
        sealed_elsewhere(browser, "bookmarks", added_id, added),
        sealed_elsewhere(browser, "bookmarks", "unfiled", folder, 50),
    ]

    def change_first(collection: str) -> None:
        if collection == "bookmarks" and from_elsewhere:
            records.store("bookmarks", list(from_elsewhere), ELSEWHERE)
            from_elsewhere.clear()

    records.before_upload = change_first
    with_modules(browser, ADD_BOOKMARKS, "during", 1)
    outcome = sync_now(browser)
    records.before_upload = None

    assert outcome == ["idle"]
    assert not from_elsewhere
    here = with_modules(browser, TITLES)
    assert {"before 0", "during 0", "Added elsewhere"} <= set(here)
    kept = next(
        fields
        for fields in decrypted(browser, "bookmarks")
        if fields["id"] == "unfiled"
    )
    assert len(kept["children"]) == len(here)


def test_large_upload_arrives_whole_or_not_at_all(
    browser: BrowserWindow, records: RecordServer
) -> None:
    stored_before = set(records.records("bookmarks"))
    records.part_sizes.clear()

    def stop_after_first_part(collection: str) -> None:
        if collection == "bookmarks" and records.part_sizes:
            raise ConnectionError("cable pulled")

    with_modules(browser, ADD_BOOKMARKS, "bulk", 1100)
    records.before_upload = stop_after_first_part
    interrupted = sync_now(browser)
    records.before_upload = None

    assert interrupted[0] == "idle" and "bookmarks" in interrupted[1]
    assert set(records.records("bookmarks")) == stored_before
    records.part_sizes.clear()
    assert sync_now(browser) == ["idle"]
    assert len(records.records("bookmarks")) == len(stored_before) + 1100
    assert max(records.part_sizes) == 500


def test_own_records_are_asked_for_when_starting_over(
    browser: BrowserWindow, records: RecordServer
) -> None:
    assert sync_now(browser) == ["idle"]
    before = with_modules(browser, TITLES)
    with_modules(
        browser,
        'Services.prefs.clearUserPref("meliodas.sync.versionsKept");',
    )

    assert sync_now(browser) == ["idle"]

    assert sorted(with_modules(browser, TITLES)) == sorted(before)
    assert with_modules(
        browser, 'return sync("RecordVersions").outdatedCount();'
    ) == 0
    with_modules(browser, SET_RULE, "after-restart.test", "raised")
    assert sync_now(browser) == ["idle"]


def test_device_name_is_encrypted_and_still_shown(
    browser: BrowserWindow, records: RecordServer
) -> None:
    with_modules(
        browser,
        'sync("SyncSettings").deviceName = "Kitchen laptop";'
        'sync("SyncScheduler").want({ everything: true });',
    )
    assert sync_now(browser) == ["idle"]
    records.devices["old-app"] = {
        "id": "old-app",
        "name": "Hallway tower",
        "platform": "Linux",
        "last_seen": "2026-12-22T08:00:00Z",
    }

    names = with_modules(
        browser,
        """const devices = await sync("SyncDevices").list(key);
        return devices.map(({ name, platform }) => [name, platform]);""",
    )

    assert ["Kitchen laptop", "Darwin"] in names or (
        ["Kitchen laptop", "Linux"] in names
    )
    assert ["Hallway tower", "Linux"] in names
    assert not records.holds("Kitchen")
    assert "Kitchen" not in json.dumps(records.devices)


def test_refusals_are_explained(
    browser: BrowserWindow, records: RecordServer
) -> None:
    records.refusal = 403
    refused = sync_now(browser)
    records.refusal = 0

    assert refused == [
        "error",
        "Your account isn’t allowed to sync yet."
        " It needs the sync role in Keycloak",
    ]
    assert sync_now(browser) == ["idle"]


def test_connection_time_reaches_the_server_and_changes_at_once(
    browser: BrowserWindow, records: RecordServer
) -> None:
    assert sync_now(browser) == ["idle"]
    browser.wait_until(lambda: records.push_sessions)
    browser.set_preferences(meliodas__sync__connectionMinutes=5)
    browser.wait_until(
        lambda: [session["minutes"] for session in records.push_sessions][-1]
        == 5,
        seconds=20,
    )

    assert records.push_sessions[0]["minutes"] == 30
