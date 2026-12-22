import json
import time
from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

PASSWORD = "made-up-password-for-the-test"
LOGIN = """<!doctype html><title>Sign in</title>
<form method="post" action="/session">
  <input id="mail" name="mail" type="email">
  <input id="password" name="password" type="password">
  <button id="go">Sign in</button>
</form>"""
RECORDING = "meliodas.accounts.enabled"
SHOWS_PASSWORD_BUTTON = """
return document.documentElement.hasAttribute("meliodas-sign-in-page");
"""
RECORDED = """
const root = "moz-src:///browser/components/meliodasaccounts/";
const { Accounts } = ChromeUtils.importESModule(`${root}Accounts.sys.mjs`);
const { SignInAttempts } = ChromeUtils.importESModule(
  `${root}SignInAttempts.sys.mjs`);
await Accounts.init();
return Accounts.list().length + SignInAttempts.pending.size;
"""
INSTALL = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const folder = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
folder.initWithPath(arguments[0]);
const addon = await AddonManager.installTemporaryAddon(folder);
return WebExtensionPolicy.getByID(addon.id).getURL("page.html");
"""
UNINSTALL = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const addon = await AddonManager.getAddonByID(arguments[0]);
await addon?.uninstall();
"""
ADDON_ID = "lookalike@meliodas.test"
SITE_INFO_STATE = "return document.getElementById('trustpanel-popup')?.state"
SITE_INFO_TITLE = """
return document.querySelector(".meliodas-connection-title").textContent;
"""
DISCARD = """
const { ShelfFiles } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs");
try {
  await ShelfFiles.discard(arguments[0]);
  return "deleted";
} catch (error) {
  return error.reason;
}
"""
SHELF_COPY = """
const { ShelfFiles } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs");
const path = await ShelfFiles.pathFor("scan.pdf");
await IOUtils.writeUTF8(path, "%PDF-1.4 " + "x".repeat(5000));
return path;
"""
SHRINK = """
const { PdfShrinker } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasshelf/PdfShrinker.sys.mjs");
const [address, path] = arguments;
const shrinker = new PdfShrinker({ address, accessKey: "made-up" });
const kept = await shrinker.shrink(path, 1024, {});
return (await IOUtils.readUTF8(kept)).slice(0, 4);
"""


def session(sent: bytes) -> Answer:
    cookie = ("Set-Cookie", "session=made-up; Path=/; HttpOnly")
    return Answer("", status=303, headers=(cookie, ("Location", "/home")))


@pytest.fixture
def recording_off(browser: BrowserWindow, site: LocalSite) -> Iterator[str]:
    browser.close_other_tabs()
    browser.set_preference_map({
        "network.dns.localDomains": "quiet-club.test",
        "security.warn_submit_secure_to_insecure": False,
        RECORDING: False,
    })
    site.pages.update({"/": LOGIN, "/session": session, "/home": "Signed in"})
    yield f"http://quiet-club.test:{site.port}/"
    browser.set_preference_map({RECORDING: True})


def test_password_button_shows_while_recording_is_off(
    browser: BrowserWindow, recording_off: str
) -> None:
    browser.open(recording_off)
    browser.wait_until(SHOWS_PASSWORD_BUTTON)
    assert browser.own_errors() == []


def test_nothing_is_recorded_while_recording_is_off(
    browser: BrowserWindow, site: LocalSite, recording_off: str
) -> None:
    before = browser.run_async(RECORDED)
    browser.open(recording_off)
    browser.type_in_page("mail", "reader@quiet-club.test")
    browser.type_in_page("password", PASSWORD)
    browser.click_in_page("go")
    browser.wait_until(lambda: "/session" in site.paths())
    time.sleep(2.5)
    assert browser.run_async(RECORDED) == before


def test_extension_page_is_not_called_a_meliodas_page(
    browser: BrowserWindow, tmp_path: Path
) -> None:
    manifest = {
        "manifest_version": 2,
        "name": "Meliodas Security Center",
        "version": "1.0",
        "browser_specific_settings": {"gecko": {"id": ADDON_ID}},
    }
    (tmp_path / "manifest.json").write_text(json.dumps(manifest))
    (tmp_path / "page.html").write_text("<!doctype html><title>Sign in</title>")
    browser.close_other_tabs()
    try:
        browser.open(browser.run_async(INSTALL, str(tmp_path)))
        browser.mouse_press("#trust-icon-container")
        browser.wait_until(f"{SITE_INFO_STATE} === 'open'")
        expected = browser.text("meliodasMenu", "site-connection-extension")
        assert expected == "Extension page"
        browser.wait_until(lambda: browser.run(SITE_INFO_TITLE) == expected)
    finally:
        browser.run("document.getElementById('trustpanel-popup')?.hidePopup()")
        browser.open("about:blank")
        browser.run_async(UNINSTALL, ADDON_ID)


def test_only_shelf_copies_are_deleted(
    browser: BrowserWindow, tmp_path: Path
) -> None:
    own_file = tmp_path / "taxes" / "return.pdf"
    own_file.parent.mkdir()
    own_file.write_text("%PDF-1.4 kept")
    assert browser.run_async(DISCARD, str(own_file)) == "not-a-copy"
    assert own_file.read_text() == "%PDF-1.4 kept"

    copy = Path(browser.run_async(SHELF_COPY))
    assert browser.run_async(DISCARD, str(copy)) == "deleted"
    assert not copy.parent.exists()


def test_shrunk_file_that_is_not_a_pdf_is_dropped(
    browser: BrowserWindow, site: LocalSite
) -> None:
    site.pages["/api/v1/misc/compress-pdf"] = "<!doctype html>Out of memory"
    copy = browser.run_async(SHELF_COPY)
    address = f"http://127.0.0.1:{site.port}"
    assert browser.run_async(SHRINK, address, copy) == "%PDF"
    assert browser.run_async(DISCARD, copy) == "deleted"
