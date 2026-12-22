from collections.abc import Iterator
from typing import Any

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite
from record_server import ROOT_KEY, RecordServer

MODULES = """
const sync = name => ChromeUtils.importESModule(
  `moz-src:///browser/components/meliodassync/${name}.sys.mjs`)[name];
const { SiteRules } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassearch/SiteRules.sys.mjs");
const { PlacesUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/PlacesUtils.sys.mjs");
const { SyncedCollection } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs");
const key = Uint8Array.fromBase64(arguments[0], { alphabet: "base64url" });
"""
AS_OTHER_DEVICE = """
const [, collectionName, id, fields] = arguments;
const ownId = sync("SyncSettings").deviceId;
Services.prefs.setStringPref("meliodas.sync.deviceId", "other-device");
try {
  const collection = await SyncedCollection.open(key, collectionName);
  await collection.push([{ id, fields }]);
} finally {
  Services.prefs.setStringPref("meliodas.sync.deviceId", ownId);
}
"""
VISITS = """
const { PlacesSyncUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/PlacesSyncUtils.sys.mjs");
const visits = await PlacesSyncUtils.history.fetchVisitsForURL(arguments[1]);
return visits.length;
"""
TORN_RECORD = {
    "id": "search-rule:torn", "payload": "AAAA", "deleted": False,
}
SYNC_PAGE_STATUS = """
const page = gBrowser.selectedBrowser.contentDocument;
const problems = page?.getElementById("error-list")?.textContent ?? "";
return problems && [page.getElementById("status-line").textContent, problems];
"""
SAVE_HUGE_PAGE = """
const { PageStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs");
const page = {
  address: "http://long-read.test/", site: "long-read.test",
  title: "Very long read", byline: "", article: "word ".repeat(250000),
  body: "", savedAt: Date.now(), addressKeys: [],
};
return PageStore.add(page, [{ name: "picture-0", bytes: new Uint8Array(64) }]);
"""


@pytest.fixture(scope="module")
def records(browser: BrowserWindow) -> Iterator[RecordServer]:
    server = RecordServer()
    browser.set_preferences(network__dns__localDomains="sync.test")
    server.sign_in(browser)
    yield server
    server.close()


def with_modules(browser: BrowserWindow, body: str, *values: Any) -> Any:
    return browser.run_async(MODULES + body, ROOT_KEY, *values)


def sync_now(browser: BrowserWindow) -> list[str]:
    return with_modules(
        browser,
        """const scheduler = sync("SyncScheduler");
        await scheduler.syncNow();
        return [scheduler.status.state, ...scheduler.status.errors];""",
    )


def push_from_other_device(
    browser: BrowserWindow, collection: str, record_id: str, fields: dict
) -> None:
    with_modules(browser, AS_OTHER_DEVICE, collection, record_id, fields)


def decrypted(browser: BrowserWindow, collection: str) -> list[dict]:
    return with_modules(
        browser,
        """const synced = await SyncedCollection.open(key, arguments[1]);
        const { records } = await synced.pull(0);
        return records.map(record => record.fields);""",
        collection,
    )


def test_bookmarks_and_search_rules_leave_only_encrypted(
    browser: BrowserWindow, records: RecordServer
) -> None:
    with_modules(
        browser,
        """await PlacesUtils.bookmarks.insert({
          parentGuid: PlacesUtils.bookmarks.unfiledGuid,
          title: "Allotment seed order", url: "http://seeds.test/order",
        });
        await SiteRules.init();
        SiteRules.set("ranked-site.test", "hidden");""",
    )

    assert sync_now(browser) == ["idle"]

    titles = [fields.get("title") for fields in decrypted(browser, "bookmarks")]
    assert "Allotment seed order" in titles
    for plain in ("Allotment", "seeds.test", "ranked-site"):
        assert not records.holds(plain)


def test_changes_from_another_device_arrive(
    browser: BrowserWindow, records: RecordServer
) -> None:
    sync_now(browser)
    with_modules(
        browser,
        """const settings = sync("SyncSettings");
        const ownId = settings.deviceId;
        Services.prefs.setStringPref("meliodas.sync.deviceId", "other-device");
        const bookmarks = await SyncedCollection.open(key, "bookmarks");
        await bookmarks.push([{ id: "fromOtherPc1", fields: {
          id: "fromOtherPc1", type: "bookmark", parentid: "unfiled",
          parentName: "unfiled", title: "Ferry timetable",
          bmkUri: "http://ferry.test/", dateAdded: Date.now(),
          uploadedAt: Date.now() / 1000,
        } }]);
        const prefs = await SyncedCollection.open(key, "prefs");
        await prefs.push([{ id: "search-rule:from-other-pc", fields: {
          site: "preferred.test", level: "raised", decidedAt: Date.now(),
        } }]);
        Services.prefs.setStringPref("meliodas.sync.deviceId", ownId);""",
    )

    assert sync_now(browser) == ["idle"]

    assert with_modules(
        browser,
        """const found = await PlacesUtils.bookmarks.fetch(
          { url: "http://ferry.test/" });
        return found?.title;""",
    ) == "Ferry timetable"
    assert with_modules(
        browser, 'return SiteRules.levelOf("preferred.test");'
    ) == "raised"


def test_private_tabs_are_not_published(
    browser: BrowserWindow, records: RecordServer, site: LocalSite
) -> None:
    browser.close_other_tabs()
    browser.open(f"http://sync.test:{site.port}/everyday")
    with browser.private_window():
        browser.open(f"http://sync.test:{site.port}/surprise-present")
        sync_now(browser)
        published = str(decrypted(browser, "tabs"))
        history = str(decrypted(browser, "history"))

    assert "/everyday" in published
    assert "surprise-present" not in published + history


def test_wrong_key_cannot_read_what_was_uploaded(
    browser: BrowserWindow, records: RecordServer
) -> None:
    sync_now(browser)
    record_id, stored = next(iter(records.records("bookmarks").items()))
    refused = with_modules(
        browser,
        """const { CollectionCipher } = ChromeUtils.importESModule(
          "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs");
        const other = await CollectionCipher.create(
          crypto.getRandomValues(new Uint8Array(32)), "bookmarks");
        return other.open(arguments[1], arguments[2])
          .then(() => false, () => true);""",
        record_id,
        stored["payload"],
    )
    assert refused


def test_visits_from_another_device_arrive_once(
    browser: BrowserWindow, records: RecordServer
) -> None:
    address = "http://visits.test/timetable"
    yesterday = with_modules(browser, "return (Date.now() - 86400000) * 1000;")
    visits = [
        {"date": yesterday + 123456 + minute * 60_000_000, "type": 1}
        for minute in range(3)
    ]
    page = {"id": "histRemote01", "histUri": address, "title": "Timetable"}

    for known in (2, 3, 3):
        push_from_other_device(
            browser, "history", page["id"], {**page, "visits": visits[:known]}
        )
        assert sync_now(browser) == ["idle"]

    assert with_modules(browser, VISITS, address) == 3


def test_renamed_page_keeps_its_visits_and_sends_no_removal(
    browser: BrowserWindow, records: RecordServer
) -> None:
    address = "http://both-devices.test/news"
    sync_now(browser)
    with_modules(
        browser,
        """await PlacesUtils.history.insertMany([{
          url: arguments[1], title: "News",
          visits: [{ date: new Date(Date.now() - 60000) }],
        }]);""",
        address,
    )
    browser.wait_until(
        lambda: with_modules(
            browser, 'return sync("HistoryEngine").hasPending();'
        )
    )
    earlier = with_modules(browser, "return (Date.now() - 7200000) * 1000;")
    push_from_other_device(
        browser,
        "history",
        "histOther002",
        {
            "id": "histOther002", "histUri": address, "title": "News",
            "visits": [{"date": earlier, "type": 1}],
        },
    )

    assert sync_now(browser) == ["idle"]

    stored = records.records("history")
    assert not [name for name, record in stored.items() if record["deleted"]]
    assert stored["histOther002"]["device"] != "other-device"
    sent = [
        fields for fields in decrypted(browser, "history")
        if fields.get("histUri") == address
    ]
    assert [len(fields["visits"]) for fields in sent] == [2]


def forget_torn_record(browser: BrowserWindow, records: RecordServer) -> None:
    del records.collections["prefs"]["search-rule:torn"]
    with_modules(browser, 'await sync("UnreadableRecords").clear();')
    assert sync_now(browser) == ["idle"]


def test_unreadable_record_is_skipped_counted_and_kept(
    browser: BrowserWindow, records: RecordServer
) -> None:
    records.store("prefs", [TORN_RECORD], "other-device")
    push_from_other_device(
        browser,
        "prefs",
        "search-rule:beside-the-torn-one",
        {"site": "after-torn.test", "level": "raised", "decidedAt": 5},
    )

    first = sync_now(browser)
    second = sync_now(browser)

    assert first == second
    assert first[0] == "idle" and "1 synced items" in first[1]
    assert with_modules(
        browser, 'return SiteRules.levelOf("after-torn.test");'
    ) == "raised"
    kept = records.records("prefs")["search-rule:torn"]
    assert (kept["payload"], kept["device"]) == ("AAAA", "other-device")
    forget_torn_record(browser, records)


def test_sync_page_names_unreadable_records(
    browser: BrowserWindow, records: RecordServer
) -> None:
    records.store("prefs", [TORN_RECORD], "other-device")
    sync_now(browser)
    browser.open("about:meliodas-sync")
    label, problems = browser.wait_until(SYNC_PAGE_STATUS)
    forget_torn_record(browser, records)

    assert label == "Needs attention" and "1 synced items" in problems


def test_page_too_large_for_the_server_sends_no_pictures(
    browser: BrowserWindow, records: RecordServer
) -> None:
    sync_now(browser)
    sent_before = records.uploads_to("page-pictures")
    page_id = browser.run_async(SAVE_HUGE_PAGE)

    outcomes = [sync_now(browser), sync_now(browser)]

    assert all("too large" in " ".join(outcome) for outcome in outcomes)
    assert records.uploads_to("page-pictures") == sent_before
    assert page_id not in records.records("pages")

    with_modules(
        browser,
        """const { PageStore } = ChromeUtils.importESModule(
          "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs");
        await PageStore.remove(arguments[1]);""",
        page_id,
    )
    assert sync_now(browser) == ["idle"]


def test_server_that_lost_its_records_is_filled_again(
    browser: BrowserWindow, records: RecordServer
) -> None:
    sync_now(browser)
    records.lose_everything()

    assert sync_now(browser) == ["idle"]

    titles = [fields.get("title") for fields in decrypted(browser, "bookmarks")]
    assert "Allotment seed order" in titles
    assert records.records("prefs")


def test_server_with_another_store_restarts_the_cursors(
    browser: BrowserWindow, records: RecordServer
) -> None:
    records.store_id = "first-store"
    sync_now(browser)
    push_from_other_device(
        browser,
        "prefs",
        "search-rule:kept-on-server",
        {"site": "kept-on-server.test", "level": "raised", "decidedAt": 7},
    )
    sync_now(browser)
    with_modules(
        browser,
        """SiteRules.set("kept-on-server.test", "normal");
        sync("SyncScheduler").lastStoreChangeAt = 0;""",
    )
    records.collections["prefs"]["search-rule:kept-on-server"]["device"] = ""
    records.store_id = "second-store"

    assert sync_now(browser) == ["idle"]

    assert with_modules(browser, 'return sync("SyncSettings").storeId;') == (
        "second-store"
    )


def test_push_runs_one_engine_and_a_quiet_check_asks_nothing(
    browser: BrowserWindow, records: RecordServer
) -> None:
    sync_now(browser)
    with_healthy_socket = """const scheduler = sync("SyncScheduler");
        const socket = scheduler.pushSocket;
        scheduler.pushSocket = { isHealthy: true, stopped: false };
        try {
          await (arguments[1] ? scheduler.check()
            : (scheduler.want({ collections: ["history"] }),
              scheduler.start()));
        } finally {
          scheduler.pushSocket = socket;
        }"""

    records.asked_collections.clear()
    with_modules(browser, with_healthy_socket, False)
    after_push = list(records.asked_collections)
    records.asked_collections.clear()
    with_modules(browser, with_healthy_socket, True)
    after_quiet_check = list(records.asked_collections)
    with_modules(browser, 'SiteRules.set("changed-here.test", "hidden");')
    with_modules(browser, with_healthy_socket, True)

    assert after_push == ["history"]
    assert after_quiet_check == []
    assert set(records.asked_collections) == {"prefs"}


def test_refused_refresh_signs_out_only_when_the_session_ended(
    browser: BrowserWindow, records: RecordServer
) -> None:
    refresh = """sync("SyncAuth").expireAccessToken();
        const [state, problem = ""] = await (async () => {
          const scheduler = sync("SyncScheduler");
          await scheduler.syncNow();
          return [scheduler.status.state, ...scheduler.status.errors];
        })();
        const { refreshToken } = await sync("SecretStore").read();
        return [state, problem, Boolean(refreshToken)];"""

    records.token_refusal = "temporarily_unavailable"
    busy_server = with_modules(browser, refresh)
    records.token_refusal = "invalid_grant"
    ended_session = with_modules(browser, refresh)
    records.token_refusal = ""
    records.sign_in(browser)

    assert busy_server == ["error", "bookmarks: token-request-failed-400", True]
    assert ended_session[0] == "error" and not ended_session[2]
    assert sync_now(browser) == ["idle"]


def test_other_account_does_not_inherit_the_key(
    browser: BrowserWindow, records: RecordServer
) -> None:
    sync_now(browser)
    sign_in_again = """const secrets = sync("SecretStore");
        await secrets.update({ refreshToken: undefined });
        await sync("SyncAuth").requestTokens(
          { grant_type: "authorization_code", code: "made-up" });
        const { rootKey, accountSubject } = await secrets.read();
        return [Boolean(rootKey), accountSubject,
          sync("SyncSettings").cursor("history") > 0];"""

    same_account = with_modules(browser, sign_in_again)
    records.account = "second-account"
    other_account = with_modules(browser, sign_in_again)

    assert same_account == [True, "first-account", True]
    assert other_account == [False, "second-account", False]
    assert sync_now(browser) == ["needs-key"]


def test_signed_out_sends_nothing(
    browser: BrowserWindow, records: RecordServer
) -> None:
    with_modules(browser, 'await sync("SecretStore").clear();')
    sent_before = len(records.uploaded)

    assert sync_now(browser)[0] == "signed-out"
    assert len(records.uploaded) == sent_before
