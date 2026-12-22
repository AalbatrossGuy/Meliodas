import json
from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

PAGE = """<!doctype html><title>Upload</title>
<input id="picked" type="file" hidden>
<button id="choose" onclick="picked.click()">Choose a file</button>"""
CONTENTS = b"tickets for the harbour ferry"
FOUND = {"assets": {"nextCursor": None, "items": [{
    "id": "asset-1", "originalFileName": "ferry-tickets.txt",
    "originalMimeType": "text/plain",
    "localDateTime": "2026-12-01T10:00:00Z",
}]}}
PICKED = """
const file = document.getElementById("picked").files[0];
return file ? [file.name, file.size] : null;
"""
CONNECT = """
const { ShelfStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs");
await ShelfStore.init();
await ShelfStore.connect(
  "immich", { address: arguments[0], accessKey: "made-up-key" });
"""


@pytest.fixture(scope="module")
def immich(browser: BrowserWindow) -> Iterator[LocalSite]:
    server = LocalSite()
    server.pages.update({
        "/api/search/metadata": Answer(
            json.dumps(FOUND), content_type="application/json"
        ),
        "/api/assets/asset-1/thumbnail": Answer("", status=404),
        "/api/assets/asset-1/original": Answer(
            CONTENTS, content_type="text/plain"
        ),
    })
    browser.run_async(CONNECT, f"http://127.0.0.1:{server.port}")
    yield server
    server.close()


@pytest.fixture(autouse=True)
def upload_page(
    browser: BrowserWindow, immich: LocalSite, site: LocalSite
) -> None:
    browser.close_other_tabs()
    browser.set_preferences(network__dns__localDomains="upload.test")
    immich.requests.clear()
    site.pages["/"] = PAGE
    browser.open(f"http://upload.test:{site.port}/")


def open_panel(browser: BrowserWindow) -> None:
    browser.click_in_page("choose")
    browser.wait_until(lambda: browser.in_dialog(
        "return Boolean(document.getElementById('source-immich'))"
    ))


def panel_closed(browser: BrowserWindow) -> bool:
    return browser.wait_until(lambda: browser.in_dialog("return 1") is None)


def test_cancel_gives_the_page_nothing_and_asks_the_service_nothing(
    browser: BrowserWindow, immich: LocalSite
) -> None:
    open_panel(browser)
    assert immich.requests == []

    browser.in_dialog("document.getElementById('cancel').click()")

    assert panel_closed(browser)
    assert browser.run_in_page(PICKED) is None
    assert immich.requests == []


def choose_and_attach(browser: BrowserWindow) -> None:
    open_panel(browser)
    browser.in_dialog("document.getElementById('source-immich').click()")
    browser.wait_until(lambda: browser.in_dialog(
        "return Boolean(document.querySelector('#items .item'))"
    ))
    assert browser.run_in_page(PICKED) is None
    browser.in_dialog(
        """document.querySelector("#items .item").click();
        document.getElementById("attach").click();"""
    )


def test_chosen_file_from_the_service_is_attached(
    browser: BrowserWindow, immich: LocalSite
) -> None:
    choose_and_attach(browser)

    attached = browser.wait_until(
        lambda: browser.run_in_page(PICKED), seconds=4
    )

    assert attached == ["ferry-tickets.txt", len(CONTENTS)]
    assert "/api/assets/asset-1/original" in immich.paths()


def test_temporary_copies_are_deleted_on_quit(browser: BrowserWindow) -> None:
    choose_and_attach(browser)
    browser.wait_until(lambda: browser.run_in_page(PICKED), seconds=4)
    folder = browser.run(
        "return PathUtils.join("
        "PathUtils.localProfileDir, 'meliodas-shelf-copies')"
    )
    existed = browser.run_async("return IOUtils.exists(arguments[0]);", folder)

    browser.restart()

    assert existed
    assert not browser.run_async(
        "return IOUtils.exists(arguments[0]);", folder
    )


def test_next_chooser_does_not_open_among_the_temporary_copies(
    browser: BrowserWindow,
) -> None:
    shown = browser.run_async(
        """const { ShelfFiles } = ChromeUtils.importESModule(
          "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs");
        const copy = await ShelfFiles.pathFor("ticket.txt");
        const folder = new (ChromeUtils.importESModule(
          "resource://gre/modules/FileUtils.sys.mjs").FileUtils.File)(
          PathUtils.parent(copy));
        ShelfFiles.lastPickedFolder = null;
        const before = ShelfFiles.folderToShow(folder);
        ShelfFiles.lastPickedFolder = PathUtils.profileDir;
        const after = ShelfFiles.folderToShow(folder).path;
        return [before, after === PathUtils.profileDir];"""
    )

    assert shown == [None, True]


@pytest.mark.parametrize("name", ["clip.mp4", "scan.tif", "live.MOV"])
def test_a_file_that_cannot_be_cleaned_is_not_attached_without_its_location(
    browser: BrowserWindow, name: str
) -> None:
    outcome = browser.run_async(
        """const load = path => ChromeUtils.importESModule(
          `moz-src:///browser/components/meliodasshelf/${path}.sys.mjs`);
        const { prepareItem } = load("ShelfPreparation");
        const shelf = { download: async () => new Response("contents") };
        const prepare = keepsLocation => prepareItem(
          shelf, { name: arguments[0] },
          { keepsLocation, maxBytes: 0 });
        const refusal = await prepare(false).then(
          () => null, error => error.reason);
        const kept = await prepare(true);
        return [refusal, PathUtils.filename(kept.path)];""",
        name,
    )

    assert outcome == ["photo-unreadable", name]
