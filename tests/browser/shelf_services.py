import hashlib
import io
import json
import struct
import zlib
from urllib.parse import quote

from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

CONNECT = """
const load = path => ChromeUtils.importESModule(
  `moz-src:///browser/components/${path}.sys.mjs`);
const { ShelfStore } = load("meliodasshelf/ShelfStore");
const { PaperworkStore } = load("meliodaspaperwork/PaperworkStore");
const { standInPictures } = load("meliodasshelf/PaperlessShelf");
await ShelfStore.init();
const [address, standIn] = arguments;
standInPictures.add(standIn);
const accessKey = "made-up-key";
PaperworkStore.connection = { address: `${address}/paper`, accessKey };
ShelfStore.connections.immich = { address: `${address}/immich`, accessKey };
ShelfStore.connections.seafile = { address: `${address}/seafile`,
  libraries: [{ id: "library", name: "Home", accessKey }] };
"""
DISCONNECT = """
const load = path => ChromeUtils.importESModule(
  `moz-src:///browser/components/${path}.sys.mjs`);
const { ShelfStore } = load("meliodasshelf/ShelfStore");
const { PaperworkStore } = load("meliodaspaperwork/PaperworkStore");
PaperworkStore.connection = null;
ShelfStore.connections = { immich: null, seafile: null, stirling: null };
"""


def as_json(value: object) -> Answer:
    return Answer(json.dumps(value), content_type="application/json")


def png(width: int, height: int) -> bytes:
    def chunk(kind: bytes, content: bytes) -> bytes:
        checksum = zlib.crc32(kind + content)
        length = struct.pack(">I", len(content))
        return length + kind + content + struct.pack(">I", checksum)

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    rows = (b"\0" + b"\x20\x80\xc0" * width) * height
    return b"\x89PNG\r\n\x1a\n" + b"".join((
        chunk(b"IHDR", header), chunk(b"IDAT", zlib.compress(rows)),
        chunk(b"IEND", b""),
    ))


def pdf(width: int = 200, height: int = 300) -> bytes:
    drawing = b"0.1 0.4 0.3 rg 20 200 120 60 re f"
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/Resources<<>>/Contents 4 0 R"
        b"/MediaBox[0 0 %d %d]>>" % (width, height),
        b"<</Length %d>>stream\n%s\nendstream" % (len(drawing), drawing),
    ]
    written = io.BytesIO()
    written.write(b"%PDF-1.4\n")
    places = []
    for number, content in enumerate(objects, 1):
        places.append(written.tell())
        written.write(b"%d 0 obj%s\nendobj\n" % (number, content))
    table = written.tell()
    written.write(b"xref\n0 5\n0000000000 65535 f \n")
    written.writelines(b"%010d 00000 n \n" % place for place in places)
    written.write(
        b"trailer<</Size 5/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % table
    )
    return written.getvalue()


STAND_IN = png(90, 90)
SEAFILE_FILES = {
    "Ticket.pdf": pdf(),
    "Tall photo.png": png(300, 900),
    "Packing list.txt": b"Passport\nTickets\nCharger",
    "Broken.pdf": b"this is not a PDF",
    "Letter.docx": b"PK",
}


class ShelfServices(LocalSite):
    def __init__(self) -> None:
        super().__init__()
        self.address = f"http://127.0.0.1:{self.port}"
        self._add_paperless()
        self._add_immich()

    def _add_paperless(self) -> None:
        documents = [
            {"id": number, "title": f"Document {number}",
             "archived_file_name": f"document-{number}.pdf",
             "created": "2026-12-01"}
            for number in (1, 2)
        ]
        root = "/paper/api/documents"
        self.pages.update({
            f"{root}/": as_json({"results": documents, "next": None}),
            f"{root}/1/thumb/": Answer(png(500, 700)),
            f"{root}/2/thumb/": Answer(STAND_IN),
            f"{root}/2/preview/": Answer(pdf()),
        })

    def _add_immich(self) -> None:
        items = [
            {"id": f"photo-{number}", "originalFileName": f"photo-{number}.png",
             "originalMimeType": "image/png",
             "localDateTime": "2026-12-01T10:00:00Z"}
            for number in range(3)
        ]
        found = {"assets": {"nextCursor": None, "items": items}}
        self.pages["/immich/api/search/metadata"] = as_json(found)
        for item in items:
            root = f"/immich/api/assets/{item['id']}"
            self.pages[f"{root}/thumbnail"] = Answer(png(250, 700))
            self.pages[f"{root}/original"] = Answer(png(250, 700))

    def add_seafile_folder(self, names: tuple[str, ...]) -> None:
        entries = [
            {"type": "file", "name": name, "mtime": "2026-12-01T10:00:00Z",
             "size": len(SEAFILE_FILES[name])}
            for name in names
        ]
        root = "/seafile/api/v2.1/via-repo-token"
        address = f"/seafile/files/{quote(names[0])}"
        self.pages.update({
            f"{root}/dir/": as_json({"dirent_list": entries}),
            f"{root}/download-link/": as_json(self.address + address),
            address: Answer(SEAFILE_FILES[names[0]]),
        })

    def connect(self, browser: BrowserWindow) -> None:
        stand_in = hashlib.sha256(STAND_IN).hexdigest()
        browser.run_async(CONNECT, self.address, stand_in)
