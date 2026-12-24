import hashlib
import io
import secrets
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs

WEB_FOLDER = Path(__file__).parent / "web"
BROWSER_COLORS = (
    Path(__file__).resolve().parents[2]
    / "browser/overlay/browser/components/meliodaslook/content/tokens.css"
)
HTML = "text/html; charset=utf-8"
CONTENT_TYPES = {
    ".html": HTML,
    ".css": "text/css; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".jpg": "image/jpeg",
}
TEST_PASSWORD = "test-password-123"
DAMAGED_FILE = "/files/damaged-tool-2.0.zip"
CHANGING_FILE = "/files/changing-tool-1.0.zip"


@dataclass(frozen=True)
class Answer:
    body: bytes
    status: int = 200
    content_type: str = HTML
    headers: tuple[tuple[str, str], ...] = ()


def static_answers() -> dict[str, Answer]:
    pages = {
        f"/{path.name}": Answer(
            path.read_bytes(), content_type=CONTENT_TYPES[path.suffix]
        )
        for path in WEB_FOLDER.iterdir()
        if path.suffix in CONTENT_TYPES
    }
    pages["/tokens.css"] = Answer(
        BROWSER_COLORS.read_bytes(), content_type=CONTENT_TYPES[".css"]
    )
    names = [name for name in pages if name.endswith(".html")]
    short = {name.removesuffix(".html"): pages[name] for name in names}
    return pages | short | {"/": pages["/index.html"]}


def zip_file(text: str) -> bytes:
    packed = io.BytesIO()
    with zipfile.ZipFile(packed, "w") as archive:
        archive.writestr("read-me.txt", text)
    return packed.getvalue()


def download(content: bytes) -> Answer:
    return Answer(
        content,
        content_type="application/zip",
        headers=(("Content-Disposition", "attachment"),),
    )


def damaged_file(_sent: bytes) -> Answer:
    return download(zip_file("This file differs from its checksum."))


def checksum_of_the_undamaged_file(_sent: bytes) -> Answer:
    checksum = hashlib.sha256(b"the file the publisher meant").hexdigest()
    name = DAMAGED_FILE.rsplit("/", 1)[-1]
    return Answer(f"{checksum}  {name}\n".encode(), content_type="text/plain")


def changing_file(_sent: bytes) -> Answer:
    return download(zip_file(f"New every time: {secrets.token_hex(8)}"))


def changing_article(_sent: bytes) -> Answer:
    article = (WEB_FOLDER / "article.html").read_text()
    now = datetime.now().strftime("%H:%M:%S")
    return Answer(article.replace("{time}", now).encode())


def sign_in(sent: bytes) -> Answer:
    password = parse_qs(sent.decode(errors="replace")).get("password", [""])
    if password != [TEST_PASSWORD]:
        return Answer(b"", 303, headers=(("Location", "/sign-in?wrong"),))
    cookie = "session=made-up; Path=/; HttpOnly; Secure; SameSite=Lax"
    return Answer(
        b"", 303, headers=(("Set-Cookie", cookie), ("Location", "/signed-in"))
    )


def form_received(_sent: bytes) -> Answer:
    return Answer(b"", 303, headers=(("Location", "/form-sent"),))


STATIC_ANSWERS = static_answers()
MADE_ANSWERS: dict[tuple[str, str], Callable[[bytes], Answer]] = {
    ("GET", DAMAGED_FILE): damaged_file,
    ("GET", f"{DAMAGED_FILE}.sha256"): checksum_of_the_undamaged_file,
    ("GET", CHANGING_FILE): changing_file,
    ("GET", "/article"): changing_article,
    ("POST", "/session"): sign_in,
    ("POST", "/form"): form_received,
}


def answer_for(method: str, address: str, sent: bytes) -> Answer:
    path = address.split("?")[0]
    make = MADE_ANSWERS.get((method, path))
    if make:
        return make(sent)
    if method == "GET" and path in STATIC_ANSWERS:
        return STATIC_ANSWERS[path]
    return Answer(STATIC_ANSWERS["/not-found"].body, 404)
