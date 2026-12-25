import json
import os
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite
from photo_files import LATITUDE, MODIFIED_SECONDS, ChosenFiles, jpeg

PAGE = """<!doctype html><title>Upload</title>
<input id="picked" type="file" multiple hidden>
<button id="choose" onclick="picked.click()">Choose files</button>
<script>
picked.onchange = async () => {
  for (const file of picked.files) {
    const address = `/upload?name=${file.name}&modified=${file.lastModified}`;
    await fetch(address, { method: "POST", body: file });
  }
  picked.value = "";
  document.title = "Sent";
};
</script>"""
LOCAL_PAGE = """<!doctype html><title>Local</title>
<input id="picked" type="file" hidden>
<button id="choose" onclick="picked.click()">Choose a file</button>
<script>
picked.onchange = async () => {
  const bytes = new Uint8Array(await picked.files[0].arrayBuffer());
  document.title = `Got ${bytes}`;
};
</script>"""
NOTE = "meliodas-photo-location"
FTL = "meliodasPhotoLocation"

CONNECT_HOME = """
const [service, address] = arguments;
const load = path => ChromeUtils.importESModule(
  `moz-src:///browser/components/${path}.sys.mjs`);
const { ShelfStore } = load("meliodasshelf/ShelfStore");
const { PaperworkStore } = load("meliodaspaperwork/PaperworkStore");
const { GiteaClient } = load("meliodaseditor/GiteaClient");
await ShelfStore.init();
await GiteaClient.init();
const connection = address && { address };
const holders = {
  immich: [ShelfStore.connections, "immich"],
  seafile: [ShelfStore.connections, "seafile"],
  paperless: [PaperworkStore, "connection"],
  gitea: [GiteaClient, "connection"],
};
const [holder, name] = holders[service];
holder[name] = connection;
"""
STUB_PICKER = """
const picker = {
  get paths() {
    return JSON.parse(Services.prefs.getStringPref("test.picker.paths"));
  },
  QueryInterface: ChromeUtils.generateQI(["nsIFilePicker"]),
  init(context, title, mode) { this.mode = mode; },
  appendFilter() {},
  appendFilters() {},
  appendRawFilter() {},
  set displayDirectory(folder) { this.folder = folder?.path; },
  get files() {
    return this.paths.map(path => this.fileAt(path)).values();
  },
  get file() { return this.fileAt(this.paths[0]); },
  fileAt(path) {
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(path);
    return file;
  },
  open(callback) {
    Services.prefs.setStringPref("test.picker.folder", this.folder ?? "");
    this.folder = undefined;
    Services.tm.dispatchToMainThread(() => callback.done(0));
  },
};
const factory = {
  createInstance: interfaceId => picker.QueryInterface(interfaceId),
};
Components.manager.QueryInterface(Ci.nsIComponentRegistrar).registerFactory(
  Services.uuid.generateUUID(), "Stub picker", "@mozilla.org/filepicker;1",
  factory);
"""


@pytest.fixture(scope="module")
def uploads(browser: BrowserWindow) -> Iterator[LocalSite]:
    server = LocalSite()
    server.pages["/"] = PAGE
    browser.set_preferences(network__dns__localDomains="upload.test")
    browser.marionette.execute_script(
        STUB_PICKER, sandbox="picker", new_sandbox=False
    )
    yield server
    server.close()


@pytest.fixture(autouse=True)
def upload_page(browser: BrowserWindow, uploads: LocalSite) -> Iterator[None]:
    browser.close_other_tabs()
    browser.run("Services.perms.removeByType('meliodas-photo-originals')")
    browser.open(f"http://upload.test:{uploads.port}/")
    browser.run("gBrowser.getNotificationBox().removeAllNotifications(true)")
    uploads.requests.clear()
    yield
    browser.set_preferences(
        meliodas__photoLocation__enabled=True, meliodas__shelf__enabled=True
    )


def upload(
    browser: BrowserWindow, uploads: LocalSite, *paths: str
) -> dict[str, tuple[bytes, int]]:
    browser.set_preferences(test__picker__paths=json.dumps(paths))
    uploads.requests.clear()
    browser.run_in_page("document.title = 'Waiting'")
    browser.click_in_page("choose")
    browser.wait_until(
        lambda: browser.run_in_page("return document.title") == "Sent"
    )
    received = {}
    for method, address, sent in uploads.requests:
        if method != "POST":
            continue
        query = parse_qs(urlsplit(address).query)
        received[query["name"][0]] = (sent, int(query["modified"][0]))
    return received


def note(browser: BrowserWindow) -> dict:
    return browser.wait_until(lambda: browser.bar(NOTE))


def with_reason(browser: BrowserWindow, name: str, count: int) -> str:
    title = browser.text(FTL, f"photo-location-{name}", count=count)
    reason = browser.text(FTL, f"photo-location-{name}-reason")
    return f"{title} {reason}"


def test_location_is_removed_and_the_rest_is_untouched(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    files = ChosenFiles(tmp_path)
    original = jpeg(has_place=True)
    placed = files.write("harbour one.jpg", original)
    plain = files.write("plain.jpg", jpeg(has_place=False))
    text = files.write("notes.txt", b"Exif\0\0 is not a photo")

    received = upload(browser, uploads, placed, plain, text)

    sent, modified = received["harbour one.jpg"]
    assert len(sent) == len(original)
    assert LATITUDE not in sent
    block_at = original.index(b"Exif\0\0") + 6
    block_end = original.index(LATITUDE) + len(LATITUDE)
    assert sent[: block_at + 8] == original[: block_at + 8]
    assert sent[block_end:] == original[block_end:]
    kept_entry = slice(block_at + 10, block_at + 22)
    assert sent[kept_entry] == original[kept_entry]
    assert modified == MODIFIED_SECONDS * 1000
    assert received["plain.jpg"][0] == Path(plain).read_bytes()
    assert received["notes.txt"][0] == Path(text).read_bytes()
    assert Path(placed).read_bytes() == original
    assert note(browser)["text"] == browser.text(
        FTL, "photo-location-removed", count=1
    )


def test_no_note_when_no_photo_had_a_place(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    plain = ChosenFiles(tmp_path).write("plain.jpg", jpeg(has_place=False))

    upload(browser, uploads, plain)

    assert browser.bar(NOTE) is None


def test_remembered_site_gets_originals_until_undone(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    files = ChosenFiles(tmp_path)
    original = jpeg(has_place=True)
    first = files.write("first.jpg", original)
    second = files.write("second.jpg", original)
    send = browser.text(FTL, "photo-location-send-originals")
    undo = browser.text(FTL, "photo-location-undo")

    upload(browser, uploads, first, second)
    assert note(browser) == {
        "text": browser.text(FTL, "photo-location-removed", count=2),
        "buttons": [send],
    }
    browser.press_bar(NOTE, send)
    browser.wait_until(lambda: note(browser)["buttons"] == [undo])

    assert upload(browser, uploads, first)["first.jpg"][0] == original

    browser.press_bar(NOTE, undo)
    browser.wait_until(lambda: note(browser)["buttons"] == [send])
    assert LATITUDE not in upload(browser, uploads, first)["first.jpg"][0]


def test_private_window_cleans_and_remembers_nothing(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    placed = ChosenFiles(tmp_path).write("first.jpg", jpeg(has_place=True))

    with browser.private_window():
        browser.open(f"http://upload.test:{uploads.port}/")
        received = upload(browser, uploads, placed)
        shown = note(browser)

    assert LATITUDE not in received["first.jpg"][0]
    assert shown["buttons"] == []
    assert browser.run(
        "return Services.perms.getAllByTypes("
        "['meliodas-photo-originals']).length"
    ) == 0


def test_a_page_that_is_not_from_the_web_gets_the_original(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    files = ChosenFiles(tmp_path)
    original = jpeg(has_place=True)
    placed = files.write("first.jpg", original)
    page = tmp_path / "local.html"
    page.write_text(LOCAL_PAGE)
    browser.open(page.as_uri())
    browser.set_preferences(test__picker__paths=json.dumps([placed]))

    browser.click_in_page("choose")

    title = browser.wait_until(
        lambda: browser.run_in_page(
            "return document.title.startsWith('Got') && document.title"
        )
    )
    assert title == f"Got {','.join(map(str, original))}"


def damaged_jpeg() -> bytes:
    return jpeg(has_place=True)[:-2]


@pytest.mark.parametrize("with_cleaned", [False, True])
def test_a_photo_that_cannot_be_cleaned_is_sent_with_a_warning(
    browser: BrowserWindow,
    uploads: LocalSite,
    tmp_path: Path,
    with_cleaned: bool,
) -> None:
    files = ChosenFiles(tmp_path)
    damaged = damaged_jpeg()
    paths = [files.write("damaged.jpg", damaged)]
    if with_cleaned:
        paths.append(files.write("good.jpg", jpeg(has_place=True)))

    received = upload(browser, uploads, *paths)

    assert received["damaged.jpg"][0] == damaged
    assert note(browser) == {
        "text": with_reason(browser, "kept", 1),
        "buttons": [],
    }


def test_a_photo_too_large_to_clean_is_sent_with_a_warning(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    path = ChosenFiles(tmp_path).write("huge.jpg", jpeg(has_place=True))
    os.truncate(path, 100 * 1024 * 1024 + 1)

    received = upload(browser, uploads, path)

    assert len(received["huge.jpg"][0]) == os.path.getsize(path)
    assert note(browser)["text"] == with_reason(browser, "kept", 1)


@pytest.mark.parametrize("service", ["immich", "seafile", "paperless", "gitea"])
def test_a_connected_home_service_gets_the_original(
    browser: BrowserWindow,
    uploads: LocalSite,
    tmp_path: Path,
    service: str,
) -> None:
    original = jpeg(has_place=True)
    placed = ChosenFiles(tmp_path).write("first.jpg", original)
    address = f"http://upload.test:{uploads.port}/library"
    browser.set_preferences(meliodas__shelf__enabled=False)
    browser.run_async(CONNECT_HOME, service, address)

    received = upload(browser, uploads, placed)
    shown = browser.bar(NOTE)
    browser.run_async(CONNECT_HOME, service, None)

    assert received["first.jpg"][0] == original
    assert shown is None
    assert LATITUDE not in upload(browser, uploads, placed)["first.jpg"][0]


def stray_place_jpeg() -> bytes:
    return jpeg(has_place=False) + b'<x:xmpmeta photoshop:City="Porto"/>'


def test_a_place_outside_what_was_read_gets_a_warning(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    original = stray_place_jpeg()
    path = ChosenFiles(tmp_path).write("stray.jpg", original)

    received = upload(browser, uploads, path)

    assert received["stray.jpg"][0] == original
    assert note(browser)["text"] == with_reason(browser, "kept", 1)


def test_unchecked_kinds_get_one_note_for_each_page_load(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    files = ChosenFiles(tmp_path)
    video = files.write("clip.MOV", b"moving pictures")
    picture = files.write("shot.heic", b"still picture")
    text = files.write("notes.txt", b"words")

    received = upload(browser, uploads, video, picture, text)

    assert received["clip.MOV"][0] == b"moving pictures"
    assert note(browser) == {
        "text": with_reason(browser, "unchecked", 2),
        "buttons": [],
    }
    browser.run("gBrowser.getNotificationBox().removeAllNotifications(true)")
    upload(browser, uploads, video)
    assert browser.bar(NOTE) is None
    browser.open(f"http://upload.test:{uploads.port}/?again")
    upload(browser, uploads, video)
    assert note(browser)["text"] == with_reason(browser, "unchecked", 1)


def test_cleaned_and_unchecked_files_share_one_note(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    files = ChosenFiles(tmp_path)
    placed = files.write("first.jpg", jpeg(has_place=True))
    video = files.write("clip.mp4", b"moving pictures")

    upload(browser, uploads, placed, video)

    removed = browser.text(FTL, "photo-location-removed", count=1)
    unchecked = browser.text(FTL, "photo-location-also-unchecked", count=1)
    assert note(browser) == {
        "text": f"{removed} {unchecked}",
        "buttons": [browser.text(FTL, "photo-location-send-originals")],
    }


def test_no_unchecked_note_for_a_remembered_site_or_when_off(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    video = ChosenFiles(tmp_path).write("clip.mp4", b"moving pictures")
    browser.set_preferences(meliodas__photoLocation__enabled=False)

    upload(browser, uploads, video)
    shown_when_off = browser.bar(NOTE)
    browser.set_preferences(meliodas__photoLocation__enabled=True)
    browser.run(
        "Services.perms.addFromPrincipal(gBrowser.contentPrincipal,"
        "'meliodas-photo-originals', 1)"
    )
    upload(browser, uploads, video)

    assert shown_when_off is None
    assert browser.bar(NOTE) is None


def copied_files(browser: BrowserWindow, name: str) -> list[str]:
    return browser.run_async(
        """const root = PathUtils.join(
          PathUtils.localProfileDir, "meliodas-shelf-copies");
        const found = [];
        for (const folder of await IOUtils.getChildren(root)) {
          for (const path of await IOUtils.getChildren(folder)) {
            if (PathUtils.filename(path) === arguments[0]) found.push(path);
          }
        }
        return found;""",
        name,
    )


def test_a_copy_is_deleted_some_time_after_its_page_is_gone(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    placed = ChosenFiles(tmp_path).write("expiring.jpg", jpeg(has_place=True))
    browser.set_preferences(
        meliodas__photoLocation__copyKeepSeconds=1,
        browser__sessionhistory__max_total_viewers=0,
    )
    upload(browser, uploads, placed)
    while_open = copied_files(browser, "expiring.jpg")

    browser.open("about:blank")

    assert len(while_open) == 1
    browser.wait_until(
        lambda: not copied_files(browser, "expiring.jpg"), seconds=15
    )
    browser.run(
        "Services.prefs.clearUserPref("
        "'browser.sessionhistory.max_total_viewers')"
    )


def test_switched_off_sends_the_original(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    original = jpeg(has_place=True)
    placed = ChosenFiles(tmp_path).write("first.jpg", original)
    browser.set_preferences(meliodas__photoLocation__enabled=False)

    assert upload(browser, uploads, placed)["first.jpg"][0] == original


def test_next_chooser_opens_in_the_folder_of_the_original(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    placed = ChosenFiles(tmp_path).write("first.jpg", jpeg(has_place=True))

    upload(browser, uploads, placed)
    upload(browser, uploads, placed)

    shown = browser.run(
        "return Services.prefs.getStringPref('test.picker.folder')"
    )
    assert shown == str(tmp_path)


def test_settings_list_and_remove_remembered_sites(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    placed = ChosenFiles(tmp_path).write("first.jpg", jpeg(has_place=True))
    send = browser.text(FTL, "photo-location-send-originals")
    upload(browser, uploads, placed)
    note(browser)
    browser.press_bar(NOTE, send)

    browser.open("about:preferences#downloads")
    remove = """
    const page = gBrowser.selectedBrowser.contentDocument;
    const group = page.querySelector('setting-group[groupid="photoLocation"]');
    return group?.querySelector("moz-button[value]");
    """
    browser.wait_until(f"return Boolean((() => {{ {remove} }})())")
    browser.run(
        """gBrowser.selectedBrowser.contentDocument.querySelector(
        'setting-group[groupid="photoLocation"] moz-toggle').click();"""
    )
    browser.wait_until(
        "return !Services.prefs.getBoolPref('meliodas.photoLocation.enabled')"
    )
    browser.run(f"(() => {{ {remove} }})().click()")

    browser.wait_until(
        "return !Services.perms.getAllByTypes("
        "['meliodas-photo-originals']).length"
    )


def test_copies_are_deleted_on_quit(
    browser: BrowserWindow, uploads: LocalSite, tmp_path: Path
) -> None:
    placed = ChosenFiles(tmp_path).write("first.jpg", jpeg(has_place=True))
    upload(browser, uploads, placed)
    folder = browser.run(
        "return PathUtils.join("
        "PathUtils.localProfileDir, 'meliodas-shelf-copies')"
    )
    exists = "return IOUtils.exists(arguments[0]);"
    existed = browser.run_async(exists, folder)

    browser.restart()

    assert existed
    assert not browser.run_async(exists, folder)
