import hashlib
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

LISTED_FILE = b"the build the publisher listed"
MODULES = "moz-src:///browser/components/meliodasdownloads"
SEED_PUBLISHER_LIST = """
await IOUtils.writeJSON(
  PathUtils.join(PathUtils.profileDir, "meliodas-homebrew-list.json"),
  { fetchedAt: Date.now(),
    files: { [arguments[1]]: { cask: "listed-app", isFixed: true,
                               fingerprints: [arguments[0]] } } });
"""
DOWNLOAD = f"""
const [address] = arguments;
const {{ Downloads }} = ChromeUtils.importESModule(
  "resource://gre/modules/Downloads.sys.mjs");
const {{ DownloadVerifier }} = ChromeUtils.importESModule(
  "{MODULES}/DownloadVerifier.sys.mjs");
const list = await Downloads.getList(Downloads.ALL);
const finished = Promise.withResolvers();
const view = {{
  onDownloadChanged(download) {{
    const isOurs = download.source.url === address;
    if (isOurs && (download.succeeded || download.error)) {{
      finished.resolve(download);
    }}
  }},
}};
await list.addView(view);
gBrowser.selectedBrowser.fixupAndLoadURIString(address, {{
  triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({{}}),
}});
const download = await finished.promise;
await list.removeView(view);
const label = DownloadVerifier.labelId(download);
const source = DownloadVerifier.sourceText(download);
await list.remove(download);
if (download.hasBlockedData) {{
  await download.confirmBlock();
}}
await IOUtils.remove(download.target.path, {{ ignoreAbsent: true }});
return {{ label, source }};
"""
CHECK_LISTS_BESIDE = f"""
const overrides = Cc["@mozilla.org/security/certoverride;1"]
  .getService(Ci.nsICertOverrideService);
overrides.setDisableAllSecurityChecksAndLetAttackersInterceptMyData(true);
try {{
  const {{ checkSiteChecksums }} = ChromeUtils.importESModule(
    "{MODULES}/SiteChecksums.sys.mjs");
  return await checkSiteChecksums({{
    sha256: "0".repeat(64), addresses: [arguments[0]], isPrivate: false,
  }});
}} finally {{
  overrides.setDisableAllSecurityChecksAndLetAttackersInterceptMyData(false);
}}
"""
REMEMBERED = f"""
const {{ RememberedFiles }} = ChromeUtils.importESModule(
  "{MODULES}/RememberedFiles.sys.mjs");
await RememberedFiles.init();
return JSON.stringify(RememberedFiles.file.data);
"""


@pytest.fixture(scope="module", autouse=True)
def quiet_downloads(
    browser: BrowserWindow, tmp_path_factory: pytest.TempPathFactory
) -> Path:
    folder = tmp_path_factory.mktemp("downloads")
    browser.set_preference_map({
        "network.dns.localDomains": "files.test,inside.test",
        "browser.download.folderList": 2,
        "browser.download.dir": str(folder),
        "browser.download.useDownloadDir": True,
        "browser.download.always_ask_before_handling_new_types": False,
    })
    return folder


def serve(site: LocalSite, path: str, content: bytes) -> str:
    site.pages[path] = Answer(
        content, content_type="application/zip",
        headers=(("Content-Disposition", "attachment"),
                 ("Cache-Control", "no-store")),
    )
    return f"http://files.test:{site.port}{path}"


def publisher_lists(browser: BrowserWindow, address: str) -> None:
    fingerprint = hashlib.sha256(LISTED_FILE).hexdigest()
    browser.run_async(SEED_PUBLISHER_LIST, fingerprint, address)


def test_list_lookup_does_not_follow_the_site_elsewhere(
    browser: BrowserWindow, site: LocalSite, untrusted_site: LocalSite
) -> None:
    inside = f"http://inside.test:{site.port}/router/restart"
    list_path = "/files/tool-1.2.zip.sha256"
    untrusted_site.pages[list_path] = Answer(
        "", status=302, headers=(("Location", inside),)
    )
    address = f"https://files.test:{untrusted_site.port}/files/tool-1.2.zip"

    outcome = browser.run_async(CHECK_LISTS_BESIDE, address)

    assert outcome is None
    assert list_path in untrusted_site.paths()
    assert "/router/restart" not in site.paths()


def test_list_beside_the_file_is_still_read(
    browser: BrowserWindow, untrusted_site: LocalSite
) -> None:
    untrusted_site.pages["/files/tool-1.3.zip.sha256"] = Answer(
        "f" * 64, content_type="text/plain"
    )
    address = f"https://files.test:{untrusted_site.port}/files/tool-1.3.zip"

    assert browser.run_async(CHECK_LISTS_BESIDE, address) == "mismatch"


def test_listed_file_from_its_own_address_names_the_record(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/app-4.1.zip", LISTED_FILE)
    publisher_lists(browser, address)

    assert browser.run_async(DOWNLOAD, address) == {
        "label": "downloads-verified",
        "source": browser.text(
            "meliodasDownloads", "downloads-source-homebrew", name="listed-app"
        ),
    }


def test_listed_file_from_another_address_gets_no_mark(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/copy-4.1.zip", LISTED_FILE)
    publisher_lists(browser, "http://publisher.test/app-4.1.zip")

    assert browser.run_async(DOWNLOAD, address) == {"label": "", "source": ""}


def test_nothing_is_kept_while_history_is_off(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/quiet-5.0.zip", b"a copy nobody should remember")
    publisher_lists(browser, "")
    kept_before = browser.run_async(REMEMBERED)
    browser.set_preferences(places__history__enabled=False)
    try:
        browser.run_async(DOWNLOAD, address)
    finally:
        browser.set_preferences(places__history__enabled=True)

    assert browser.run_async(REMEMBERED) == kept_before
