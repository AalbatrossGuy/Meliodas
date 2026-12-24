from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite
from shelf_services import DISCONNECT, SEAFILE_FILES, ShelfServices

PAGE = """<!doctype html><title>Upload</title>
<input id="picked" type="file" multiple hidden>
<button id="choose" onclick="picked.click()">Choose files</button>"""
PICKED = """
return Array.from(document.getElementById("picked").files,
  file => [file.name, file.size]);
"""
BOXES_HOLD_PICTURES = """
const items = [...document.querySelectorAll("#items .item")];
return items.length > 0 && items.every(item => {
  const row = item.getBoundingClientRect();
  const box = item.querySelector(".picture").getBoundingClientRect();
  const image = item.querySelector("img")?.getBoundingClientRect();
  return image && box.right <= row.right && box.bottom <= row.bottom
    && image.width <= box.width + 1 && image.height <= box.height + 1;
});
"""
FIRST_PICTURE = """
const image = document.querySelector("#items .item .picture img");
return image?.complete ? [image.naturalWidth, image.naturalHeight] : null;
"""
DOWNLOAD = """
gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], {
  triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}),
});
"""


@pytest.fixture(scope="module")
def services(browser: BrowserWindow) -> Iterator[ShelfServices]:
    server = ShelfServices()
    server.connect(browser)
    yield server
    browser.run_async(DISCONNECT)
    server.close()


@pytest.fixture(autouse=True)
def chooser(
    browser: BrowserWindow, services: ShelfServices, site: LocalSite
) -> Iterator[None]:
    browser.close_other_tabs()
    browser.set_preferences(network__dns__localDomains="upload.test")
    site.pages["/"] = PAGE
    open_chooser(browser, site)
    yield
    browser.in_dialog("document.getElementById('cancel').click()")


def open_chooser(browser: BrowserWindow, site: LocalSite) -> None:
    browser.open(f"http://upload.test:{site.port}/")
    browser.click_in_page("choose")
    browser.wait_until(lambda: browser.in_dialog(
        "return Boolean(document.getElementById('source-seafile'))"
    ))


def open_source(browser: BrowserWindow, source: str) -> None:
    browser.in_dialog(f"document.getElementById('{source}').click()")
    browser.wait_until(lambda: browser.in_dialog(
        "return Boolean(document.querySelector('#items .item'))"
    ))


def pick(browser: BrowserWindow, index: int = 0) -> None:
    browser.in_dialog(
        f"document.querySelectorAll('#items .item')[{index}].click()"
    )


def attach(browser: BrowserWindow) -> list[list[object]]:
    browser.in_dialog("document.getElementById('attach').click()")
    return browser.wait_until(lambda: browser.run_in_page(PICKED))


@pytest.mark.parametrize("view", ["list", "grid"])
@pytest.mark.parametrize("source", ["paperless", "immich"])
def test_pictures_stay_inside_their_boxes(
    browser: BrowserWindow, source: str, view: str
) -> None:
    browser.set_preference_map({f"meliodas.shelf.view.{source}": view})
    open_source(browser, f"source-{source}")
    browser.wait_until(lambda: browser.in_dialog(BOXES_HOLD_PICTURES))


def test_stand_in_picture_is_replaced_by_the_first_page(
    browser: BrowserWindow, services: ShelfServices
) -> None:
    open_source(browser, "source-paperless")
    browser.wait_until(lambda: browser.in_dialog(
        """const image = document.querySelectorAll("#items .item")[1]
          .querySelector("img");
        return image?.naturalWidth === 560 && image.naturalHeight === 840;"""
    ))
    assert "/paper/api/documents/2/preview/" in services.paths()


@pytest.mark.parametrize(
    ("name", "size"),
    [("Ticket.pdf", [560, 840]), ("Tall photo.png", [300, 600])],
)
def test_seafile_files_get_previews(
    browser: BrowserWindow, services: ShelfServices, name: str, size: list[int]
) -> None:
    services.add_seafile_folder((name,))
    open_source(browser, "source-seafile")
    shown = browser.wait_until(lambda: browser.in_dialog(FIRST_PICTURE))
    assert shown == size


def test_text_preview_and_files_without_one(
    browser: BrowserWindow, services: ShelfServices
) -> None:
    services.add_seafile_folder(("Packing list.txt", "Letter.docx"))
    open_source(browser, "source-seafile")
    text = browser.wait_until(lambda: browser.in_dialog(
        "return document.querySelector('#items .text-picture')?.textContent"
    ))
    assert text.startswith("Passport")
    assert browser.in_dialog(
        """return document.querySelectorAll("#items .picture")[1]
          .dataset.extension;"""
    ) == "DOCX"


def test_unreadable_file_does_not_stop_the_next_preview(
    browser: BrowserWindow, services: ShelfServices, site: LocalSite
) -> None:
    services.add_seafile_folder(("Broken.pdf",))
    open_source(browser, "source-seafile")
    browser.wait_until(lambda: "/seafile/files/Broken.pdf" in services.paths())
    browser.in_dialog("document.getElementById('cancel').click()")
    services.add_seafile_folder(("Ticket.pdf",))
    open_chooser(browser, site)
    open_source(browser, "source-seafile")
    browser.wait_until(lambda: browser.in_dialog(FIRST_PICTURE))


def test_files_from_two_places_are_attached_together(
    browser: BrowserWindow, services: ShelfServices
) -> None:
    services.add_seafile_folder(("Packing list.txt",))
    open_source(browser, "source-seafile")
    pick(browser)
    open_source(browser, "source-immich")
    pick(browser, 1)
    assert browser.in_dialog(
        "return document.querySelectorAll('#tray .chip').length"
    ) == 2

    names = [name for name, _size in attach(browser)]

    assert names == ["Packing list.txt", "photo-1.png"]


def test_picked_file_can_be_taken_out_again(browser: BrowserWindow) -> None:
    open_source(browser, "source-immich")
    pick(browser)
    browser.in_dialog("document.querySelector('#tray .chip').click()")
    assert browser.in_dialog(
        """return document.getElementById("attach").disabled
          && !document.querySelector("#items [aria-pressed='true']");"""
    )


def test_recent_download_is_attached_and_never_deleted(
    browser: BrowserWindow, site: LocalSite, tmp_path: Path
) -> None:
    browser.in_dialog("document.getElementById('cancel').click()")
    browser.set_preference_map({
        "browser.download.folderList": 2,
        "browser.download.dir": str(tmp_path),
        "browser.download.always_ask_before_handling_new_types": False,
    })
    contents = SEAFILE_FILES["Packing list.txt"]
    site.pages["/list.txt"] = Answer(
        contents, content_type="application/octet-stream",
        headers=(("Content-Disposition", "attachment"),),
    )
    browser.run(DOWNLOAD, f"http://upload.test:{site.port}/list.txt")
    saved = tmp_path / "list.txt"
    browser.wait_until(lambda: saved.exists() and saved.stat().st_size)
    open_chooser(browser, site)
    browser.wait_until(lambda: browser.in_dialog(
        "return document.querySelector('#items .name')?.textContent"
    ) == "list.txt")
    pick(browser)

    assert attach(browser) == [["list.txt", len(contents)]]
    assert saved.read_bytes() == contents


def test_arrow_keys_move_and_show_the_file(browser: BrowserWindow) -> None:
    browser.set_preference_map({"meliodas.shelf.view.immich": "list"})
    open_source(browser, "source-immich")
    browser.in_dialog(
        """const [first] = document.querySelectorAll("#items .item");
        first.focus();
        first.dispatchEvent(new view.KeyboardEvent("keydown", {
          key: "ArrowDown", bubbles: true, cancelable: true }));"""
    )
    browser.wait_until(lambda: browser.in_dialog(
        "return document.getElementById('details-name').textContent"
    ) == "photo-1.png")
