from typing import Any

from browser_window import BrowserWindow
from record_server import ROOT_KEY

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

SEAL_ELSEWHERE = """
const { CollectionCipher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs");
const cipher = await CollectionCipher.create(key, arguments[1]);
return cipher.seal(arguments[2], arguments[3]);
"""


def sealed_elsewhere(
    browser: BrowserWindow,
    collection: str,
    record_id: str,
    fields: dict[str, Any],
    version: int = 1,
) -> dict[str, Any]:
    payload = with_modules(
        browser,
        SEAL_ELSEWHERE,
        collection,
        record_id,
        {**fields, "version": version},
    )
    return {
        "id": record_id,
        "payload": payload,
        "deleted": bool(fields.get("deleted")),
    }
