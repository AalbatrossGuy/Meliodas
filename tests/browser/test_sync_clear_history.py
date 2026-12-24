from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from record_server import RecordServer
from sync_steps import decrypted, sealed_elsewhere, sync_now, with_modules

QUESTION = "meliodas-history-cleared"
VISIT = """
await PlacesUtils.history.insertMany([{
  url: arguments[1], title: "Visited",
  visits: arguments[2].map(age => ({ date: new Date(Date.now() - age) })),
}]);
"""
VISIT_COUNT = """
const { PlacesSyncUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/PlacesSyncUtils.sys.mjs");
const visits = await PlacesSyncUtils.history.fetchVisitsForURL(arguments[1]);
return visits.length;
"""
CLEAR = "await PlacesUtils.history.clear();"
QUESTION_SHOWN = f"""
const bar = gNotificationBox.getNotificationWithValue("{QUESTION}");
return bar?.heading ?? "";
"""
ANSWER = f"""
const bar = gNotificationBox.getNotificationWithValue("{QUESTION}");
const button = [...bar.buttonContainer.querySelectorAll("button, moz-button")]
  .find(candidate => candidate.label === arguments[0]
    || candidate.textContent.trim() === arguments[0]);
button.click();
"""
HOUR = 3_600_000


@pytest.fixture(scope="module")
def records(browser: BrowserWindow) -> Iterator[RecordServer]:
    server = RecordServer()
    server.sign_in(browser)
    yield server
    server.close()


def visit(browser: BrowserWindow, address: str, *ages: int) -> None:
    with_modules(browser, VISIT, address, list(ages))


def visits_to(browser: BrowserWindow, address: str) -> int:
    return with_modules(browser, VISIT_COUNT, address)


def live_addresses(browser: BrowserWindow) -> set[str]:
    return {
        fields["histUri"]
        for fields in decrypted(browser, "history")
        if fields.get("histUri")
    }


def test_clearing_asks_and_keeping_changes_nothing_elsewhere(
    browser: BrowserWindow, records: RecordServer
) -> None:
    visit(browser, "http://kept.test/", HOUR)
    assert sync_now(browser) == ["idle"]
    with_modules(browser, CLEAR)

    question = browser.wait_until(QUESTION_SHOWN)
    browser.run(ANSWER, "Keep it there")
    assert sync_now(browser) == ["idle"]

    assert "other devices" in question
    assert "http://kept.test/" in live_addresses(browser)
    assert "history-reset" not in records.records("history")


def test_clearing_everywhere_empties_the_server(
    browser: BrowserWindow, records: RecordServer
) -> None:
    visit(browser, "http://gone.test/", HOUR)
    with_modules(
        browser,
        """await PlacesUtils.bookmarks.insert({
          parentGuid: PlacesUtils.bookmarks.unfiledGuid,
          title: "Bookmarked", url: "http://bookmarked.test/" });""",
    )
    visit(browser, "http://bookmarked.test/", HOUR)
    assert sync_now(browser) == ["idle"]
    with_modules(browser, CLEAR)
    browser.wait_until(QUESTION_SHOWN)
    visit(browser, "http://after-clearing.test/", 0)
    browser.run(ANSWER, "Clear everywhere")

    browser.wait_until(
        lambda: "history-reset" in records.records("history")
    )
    assert sync_now(browser) == ["idle"]

    assert live_addresses(browser) == {"http://after-clearing.test/"}
    live = {
        name
        for name, record in records.records("history").items()
        if not record["deleted"]
    }
    assert len(live) == 2 and "history-reset" in live


def test_clearing_elsewhere_removes_older_visits_only(
    browser: BrowserWindow, records: RecordServer
) -> None:
    with_modules(
        browser,
        'Services.prefs.clearUserPref("meliodas.sync.historyClearedAt");',
    )
    visit(browser, "http://old-only.test/", HOUR)
    visit(browser, "http://old-and-new.test/", HOUR, 1000)
    assert sync_now(browser) == ["idle"]
    guid = with_modules(
        browser,
        """const page = await PlacesUtils.history.fetch(arguments[1]);
        return page.guid;""",
        "http://old-and-new.test/",
    )
    cleared_at = with_modules(browser, "return Date.now() - 60000;")
    records.store(
        "history",
        [
            sealed_elsewhere(
                browser,
                "history",
                "history-reset",
                {"clearedAt": cleared_at},
                90,
            ),
            sealed_elsewhere(
                browser,
                "history",
                guid,
                {"id": guid, "deleted": True, "clearedAt": cleared_at},
                90,
            ),
        ],
        "other-device",
    )

    assert sync_now(browser) == ["idle"]

    assert visits_to(browser, "http://old-only.test/") == 0
    assert visits_to(browser, "http://old-and-new.test/") == 1
    assert not browser.run(QUESTION_SHOWN)
    assert not records.records("history")[guid]["deleted"]


def test_older_visits_do_not_return(
    browser: BrowserWindow, records: RecordServer
) -> None:
    address = "http://stale-device.test/"
    now = with_modules(browser, "return Date.now();")
    page_id = "staleDevice1"
    page = {
        "id": page_id,
        "histUri": address,
        "title": "Stale",
        "visits": [
            {"date": (now - 48 * HOUR) * 1000, "type": 1},
            {"date": now * 1000, "type": 1},
        ],
    }
    sealed = sealed_elsewhere(browser, "history", page_id, page)
    records.store("history", [sealed], "other-device")

    assert sync_now(browser) == ["idle"]

    assert visits_to(browser, address) == 1
