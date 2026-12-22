import hashlib
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

LISTED_FILE = b"the build the publisher listed"
SEED_PUBLISHER_LIST = """
await IOUtils.writeJSON(
  PathUtils.join(PathUtils.profileDir, "meliodas-homebrew-list.json"),
  { fetchedAt: Date.now(),
    files: { [arguments[1]]: { cask: "listed-app", isFixed: true,
                               fingerprints: [arguments[0]] } } });
"""
DOWNLOAD = """
const [address] = arguments;
const { Downloads } = ChromeUtils.importESModule(
  "resource://gre/modules/Downloads.sys.mjs");
const { DownloadVerifier } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasdownloads/DownloadVerifier.sys.mjs");
const list = await Downloads.getList(Downloads.ALL);
const finished = Promise.withResolvers();
const view = {
  onDownloadChanged(download) {
    const isOurs = download.source.url === address;
    if (isOurs && (download.succeeded || download.error)) {
      finished.resolve(download);
    }
  },
};
await list.addView(view);
gBrowser.selectedBrowser.fixupAndLoadURIString(address, {
  triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}),
});
const download = await finished.promise;
await list.removeView(view);
const label = DownloadVerifier.labelId(download);
await list.remove(download);
const onDisk = await IOUtils.exists(download.target.path);
const isSaved = onDisk && (await IOUtils.stat(download.target.path)).size > 0;
const isHeld = Boolean(download.error && download.hasBlockedData);
if (download.hasBlockedData) {
  await download.confirmBlock();
}
if (onDisk) {
  await IOUtils.remove(download.target.path);
}
return { label, isHeld, isSaved };
"""


@pytest.fixture(scope="module", autouse=True)
def quiet_downloads(
    browser: BrowserWindow, tmp_path_factory: pytest.TempPathFactory
) -> Path:
    folder = tmp_path_factory.mktemp("downloads")
    browser.set_preference_map({
        "network.dns.localDomains": "files.test",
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


def download(browser: BrowserWindow, address: str) -> dict:
    return browser.run_async(DOWNLOAD, address)


def publisher_lists(browser: BrowserWindow, address: str) -> None:
    fingerprint = hashlib.sha256(LISTED_FILE).hexdigest()
    browser.run_async(SEED_PUBLISHER_LIST, fingerprint, address)


def test_file_on_the_publishers_list_is_verified(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/app-3.1.zip", LISTED_FILE)
    publisher_lists(browser, address)

    assert download(browser, address) == {
        "label": "downloads-verified", "isHeld": False, "isSaved": True
    }


def test_file_that_differs_from_the_publishers_list_is_held(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/app-3.2.zip", b"something else entirely")
    publisher_lists(browser, address)

    assert download(browser, address) == {
        "label": "downloads-not-verified", "isHeld": True, "isSaved": False
    }


def test_same_version_with_new_contents_is_held(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/tool-1.2.zip", b"first copy")
    publisher_lists(browser, "")
    first = download(browser, address)
    serve(site, "/tool-1.2.zip", b"swapped copy")
    second = download(browser, address)

    assert first == {"label": "", "isHeld": False, "isSaved": True}
    assert second == {
        "label": "downloads-not-verified", "isHeld": True, "isSaved": False
    }


def test_private_download_is_not_remembered(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = serve(site, "/quiet-2.0.zip", b"private copy")
    publisher_lists(browser, "")
    with browser.private_window():
        assert download(browser, address)["isSaved"]
    serve(site, "/quiet-2.0.zip", b"a later, different copy")

    assert download(browser, address) == {
        "label": "", "isHeld": False, "isSaved": True
    }
