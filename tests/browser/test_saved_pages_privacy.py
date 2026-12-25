from pathlib import Path
from typing import Any

from browser_window import BrowserWindow
from marionette_driver.errors import NoAlertPresentException

WORDS = "heliotropelighthouse"
PAGE_ID = "11111111-2222-3333-4444-555555555555"
REMOVED_ID = "99999999-2222-3333-4444-555555555555"
MODULES = """
const pages = name => ChromeUtils.importESModule(
  `moz-src:///browser/components/meliodaspages/${name}.sys.mjs`)[name];
const PageStore = pages("PageStore");
const PageCipher = pages("PageCipher");
const PageWords = pages("PageWords");
const { SyncSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs");
const token = Cc["@mozilla.org/security/internalkeytoken;1"]
  .createInstance(Ci.nsIPKCS11Token);
"""
MAKE_READABLE_DATABASE = """
const { Sqlite } = ChromeUtils.importESModule(
  "resource://gre/modules/Sqlite.sys.mjs");
const connection = await Sqlite.openConnection({
  path: PathUtils.join(PathUtils.profileDir, "meliodas-pages.sqlite"),
  extensions: ["fts5"],
});
const [words, pageId, removedId] = arguments;
for (const statement of [
  `CREATE TABLE pages (id TEXT PRIMARY KEY, address TEXT NOT NULL,
     site TEXT NOT NULL, title TEXT NOT NULL, byline TEXT NOT NULL,
     article TEXT NOT NULL, body TEXT NOT NULL, picture_names TEXT NOT NULL,
     saved_at INTEGER NOT NULL, is_removed INTEGER NOT NULL DEFAULT 0,
     is_unsynced INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE page_addresses (address_key TEXT NOT NULL,
     page_id TEXT NOT NULL, PRIMARY KEY (address_key, page_id))`,
  `CREATE TABLE pictures (page_id TEXT NOT NULL, name TEXT NOT NULL,
     bytes BLOB NOT NULL, PRIMARY KEY (page_id, name))`,
  `CREATE VIRTUAL TABLE page_words USING fts5(page_id UNINDEXED, title, body,
     tokenize = 'unicode61 remove_diacritics 2')`,
]) {
  await connection.execute(statement);
}
await connection.execute(
  `INSERT INTO pages VALUES (:id, :address, :site, :title, '', :article, :body,
     '["picture-0"]', 1700000000000, 0, 0)`,
  { id: pageId, address: `https://${words}.test/a`, site: `${words}.test`,
    title: `Title ${words}`, article: `<p>${words}</p>`,
    body: `${words} `.repeat(3000) });
await connection.execute(
  `INSERT INTO pages VALUES (:id, '', '', '', '', '', '',
     '["picture-0"]', 1700000000000, 1, 1)`, { id: removedId });
await connection.execute(
  "INSERT INTO page_addresses VALUES (:key, :id)",
  { key: `${words}.test/a`, id: pageId });
await connection.execute(
  "INSERT INTO pictures VALUES (:id, 'picture-0', :bytes)",
  { id: pageId, bytes: new TextEncoder().encode(`picture ${words}`) });
await connection.execute(
  "INSERT INTO page_words SELECT id, title, body FROM pages");
await connection.setSchemaVersion(1);
await connection.close();
"""
CONVERTED = """
const page = await PageStore.get(arguments[0]);
const found = await PageStore.list(arguments[2]);
const picture = await PageStore.picture(arguments[0], "picture-0");
const copy = await PageStore.latestCopy(`${arguments[2]}.test/a`);
return {
  title: page.title,
  body: page.body.length,
  addressKeys: page.addressKeys,
  found: found.map(({ id, excerpt }) => [id, excerpt.includes(arguments[2])]),
  picture: new TextDecoder().decode(picture),
  copy: copy.id,
  unsynced: await PageStore.unsynced(),
  removed: await PageStore.get(arguments[1]),
};
"""


def run(browser: BrowserWindow, body: str, *values: Any) -> Any:
    return browser.run_async(MODULES + body, *values)


def readable_files(profile: Path) -> list[str]:
    spellings = (WORDS.encode(), WORDS.encode("utf-16-le"))
    return sorted(
        path.name
        for path in profile.rglob("*")
        if path.is_file()
        and any(spelling in path.read_bytes() for spelling in spellings)
    )


def dismiss_password_prompt(browser: BrowserWindow) -> bool:
    try:
        browser.marionette.switch_to_alert().dismiss()
    except NoAlertPresentException:
        return False
    return True


def test_readable_pages_are_encrypted_at_the_next_start(
    browser: BrowserWindow,
) -> None:
    browser.run_async(MAKE_READABLE_DATABASE, WORDS, PAGE_ID, REMOVED_ID)
    before = browser.restart(readable_files)
    browser.wait_until(
        'return Services.prefs.getBoolPref("meliodas.pages.encrypted", false)'
    )
    after = browser.restart(readable_files)

    assert before == ["meliodas-pages.sqlite"]
    assert after == []
    assert run(browser, CONVERTED, PAGE_ID, REMOVED_ID, WORDS) == {
        "title": f"Title {WORDS}",
        "body": (len(WORDS) + 1) * 3000,
        "addressKeys": [f"{WORDS}.test/a"],
        "found": [[PAGE_ID, True]],
        "picture": f"picture {WORDS}",
        "copy": PAGE_ID,
        "unsynced": [REMOVED_ID],
        "removed": {
            "id": REMOVED_ID, "pictureNames": ["picture-0"], "isRemoved": True
        },
    }


def test_search_index_follows_changes_and_is_dropped(
    browser: BrowserWindow,
) -> None:
    outcome = run(
        browser,
        """const count = async () =>
          (await PageStore.list("windowsill")).length;
        const size = async () => {
          const connection = await PageStore.connection();
          const [row] = await connection.execute("PRAGMA words.page_count");
          return row.getResultByIndex(0);
        };
        const steps = [await count()];
        const id = await PageStore.add({
          address: "https://herbs.test/", site: "herbs.test", title: "Herbs",
          byline: "", article: "",
          body: `windowsill ${"basil thyme ".repeat(70000)}`,
          savedAt: Date.now(), addressKeys: [],
        }, []);
        steps.push(await count());
        const full = await size();
        await PageStore.dropWords();
        const isFreed = (await size()) < full / 4;
        steps.push(await count());
        await PageStore.remove(id);
        steps.push(await count());
        return [steps, isFreed];""",
    )

    assert outcome == [[0, 1, 1, 0], True]


def test_locked_pages_stay_quiet_until_someone_asks(
    browser: BrowserWindow,
) -> None:
    quiet = run(
        browser,
        """await token.changePassword("", "correct horse");
        await token.logout();
        PageCipher.loading = null;
        return [PageCipher.isLocked(),
          await PageStore.latestCopy(arguments[0])];""",
        f"{WORDS}.test/a",
    )
    assert quiet == [True, None]
    assert not dismiss_password_prompt(browser)

    browser.run(
        """gBrowser.selectedBrowser.fixupAndLoadURIString(
          "about:meliodas-pages", { triggeringPrincipal:
            Services.scriptSecurityManager.getSystemPrincipal() });"""
    )
    browser.wait_until(lambda: dismiss_password_prompt(browser))
    browser.wait_until(
        """const page = gBrowser.selectedBrowser.contentDocument;
        return page.getElementById("locked")?.hidden === false;"""
    )
    unlocked = run(
        browser,
        """await token.changePassword("correct horse", "");
        const page = await PageStore.get(arguments[0]);
        return [PageCipher.isLocked(), page.title];""",
        PAGE_ID,
    )
    assert unlocked == [False, f"Title {WORDS}"]


def test_reset_password_forgets_unreadable_pages_and_asks_the_server_again(
    browser: BrowserWindow,
) -> None:
    outcome = run(
        browser,
        """SyncSettings.setCursor("pages", 40);
        await token.reset();
        PageCipher.loading = null;
        const left = await PageStore.list();
        const id = await PageStore.add({
          address: "https://new.test/", site: "new.test", title: "New",
          byline: "", article: "", body: "", savedAt: Date.now(),
          addressKeys: [],
        }, []);
        return [left, (await PageStore.get(id)).title,
          SyncSettings.cursor("pages")];""",
    )

    assert outcome == [[], "New", 0]
