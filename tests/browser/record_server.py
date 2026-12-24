import base64
import hashlib
import json
import re
import threading
import time
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BufferedIOBase
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

from browser_window import BrowserWindow

ROOT_KEY = "A" * 43
RECORDS = re.compile(r"^/v1/collections/([\w-]+)/records(?:/(.+))?$")
SOCKET_KEY_SUFFIX = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
Record = dict[str, Any]

SIGN_IN = """
const [address, rootKey] = arguments;
Services.prefs.setStringPref("meliodas.sync.serverURL", address);
Services.prefs.setStringPref("meliodas.sync.issuerURL", `${address}/realm`);
Services.prefs.setStringPref("meliodas.sync.clientId", "tests");
const { SecretStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SecretStore.sys.mjs");
await SecretStore.update({ refreshToken: "made-up", rootKey });
"""


def access_token(account: str) -> str:
    claims = json.dumps({"sub": account}).encode()
    encoded = base64.urlsafe_b64encode(claims).rstrip(b"=").decode()
    return f"header.{encoded}.signature"


def socket_answer(key: str) -> str:
    digest = hashlib.sha1((key + SOCKET_KEY_SUFFIX).encode()).digest()
    return base64.b64encode(digest).decode()


def first_socket_message(stream: BufferedIOBase) -> Record:
    length = stream.read(2)[1] & 127
    if length == 126:
        length = int.from_bytes(stream.read(2))
    mask = stream.read(4)
    masked = stream.read(length)
    return json.loads(
        bytes(byte ^ mask[index % 4] for index, byte in enumerate(masked))
    )


def milliseconds() -> int:
    return int(time.time() * 1000)


class RecordServer:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Record]] = {}
        self.uploaded: list[bytes] = []
        self.upload_targets: list[str] = []
        self.asked_collections: list[str] = []
        self.staged: dict[str, dict[str, Record]] = {}
        self.devices: dict[str, Record] = {}
        self.before_upload: Callable[[str], None] | None = None
        self.refusal = 0
        self.push_sessions: list[Record] = []
        self.part_sizes: list[int] = []
        self.token_refusal = ""
        self.cursor = 0
        self.account = "first-account"
        self.store_id = ""
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), self._handler())
        self.address = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def sign_in(self, browser: BrowserWindow) -> None:
        browser.run_async(SIGN_IN, self.address, ROOT_KEY)

    def holds(self, text: str) -> bool:
        return any(text.encode() in body for body in self.uploaded)

    def records(self, collection: str) -> dict[str, Record]:
        return self.collections.get(collection, {})

    def store(
        self, collection: str, records: list[Record], device: str
    ) -> None:
        stored = self.collections.setdefault(collection, {})
        for record in records:
            self.cursor += 1
            stored[record["id"]] = {
                **record,
                "cursor": self.cursor,
                "device": device,
                "stored_at": milliseconds(),
            }

    def upload(
        self, collection: str, query: dict[str, str], sent: bytes
    ) -> tuple[int, Record]:
        if self.before_upload:
            self.before_upload(collection)
        records = json.loads(sent)["records"]
        self.part_sizes.append(len(records))
        batch = query.get("batch", "")
        staged = self.staged.pop(batch, {}) if batch else {}
        staged |= {record["id"]: record for record in records}
        if query.get("commit") == "false":
            self.staged[batch] = staged
            return 200, {"cursor": 0, "time": milliseconds()}
        seen = int(query.get("if_cursor", self.cursor))
        stored = self.records(collection)
        has_changed = any(
            stored[name]["cursor"] > seen for name in staged if name in stored
        )
        if has_changed or len(staged) != int(query.get("total", len(staged))):
            return 409, {}
        self.store(collection, list(staged.values()), query.get("device", ""))
        return 200, {"cursor": self.cursor, "time": milliseconds()}

    def changes(self, collection: str, query: dict[str, str]) -> Record:
        since = int(query.get("since", 0))
        newer = sorted(
            (record for record in self.records(collection).values()
             if record["cursor"] > since),
            key=lambda record: record["cursor"],
        )
        cursor = newer[-1]["cursor"] if newer else min(since, self.cursor)
        excluded = query.get("exclude_device")
        kept = [record for record in newer if record["device"] != excluded]
        page = {
            "records": kept,
            "cursor": cursor,
            "more": False,
            "time": milliseconds(),
        }
        return {**page, "store": self.store_id} if self.store_id else page

    def lose_everything(self, store_id: str = "") -> None:
        self.collections = {}
        self.cursor = 0
        self.store_id = store_id

    def uploads_to(self, collection: str) -> int:
        return self.upload_targets.count(collection)

    def answer(
        self, method: str, address: str, sent: bytes
    ) -> tuple[int, Record | list[Record]]:
        url = urlsplit(address)
        query = {name: values[0]
                 for name, values in parse_qs(url.query).items()}
        if url.path.endswith("/token") and self.token_refusal:
            return 400, {"error": self.token_refusal}
        if url.path.endswith("/token"):
            token = access_token(self.account)
            return 200, {
                "access_token": token,
                "refresh_token": "made-up",
                "expires_in": 3600,
            }
        if self.refusal:
            return self.refusal, {}
        if url.path == "/v1/devices":
            return 200, list(self.devices.values())
        if url.path.startswith("/v1/devices/"):
            device_id = url.path.rsplit("/", 1)[1]
            self.devices[device_id] = {
                "last_seen": "2026-12-23T08:00:00Z",
                "id": device_id,
                **json.loads(sent or b"{}"),
            }
            self.uploaded.append(sent)
            return 200, {}
        found = RECORDS.match(url.path)
        if not found:
            return 404, {}
        collection, record_id = found[1], found[2]
        if method == "POST":
            self.uploaded.append(sent)
            self.upload_targets.append(collection)
            return self.upload(collection, query, sent)
        if not record_id:
            self.asked_collections.append(collection)
            return 200, self.changes(collection, query)
        record = self.records(collection).get(unquote(record_id))
        return (200, record) if record else (404, {})

    def _handler(self) -> type[BaseHTTPRequestHandler]:
        records = self

        class RecordHandler(BaseHTTPRequestHandler):
            def log_message(self, *_arguments: object) -> None:
                return

            def do_GET(self) -> None:
                if self.path == "/v1/push":
                    self._hold_push_socket()
                    return
                self._reply(b"")

            def _hold_push_socket(self) -> None:
                self.protocol_version = "HTTP/1.1"
                self.send_response(101)
                self.send_header("Upgrade", "websocket")
                self.send_header("Connection", "Upgrade")
                self.send_header(
                    "Sec-WebSocket-Accept",
                    socket_answer(self.headers["Sec-WebSocket-Key"]),
                )
                self.end_headers()
                records.push_sessions.append(first_socket_message(self.rfile))
                self.rfile.read(1)
                self.close_connection = True

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", 0))
                self._reply(self.rfile.read(length))

            do_PUT = do_POST
            do_DELETE = do_GET

            def _reply(self, sent: bytes) -> None:
                status, body = records.answer(self.command, self.path, sent)
                encoded = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)

        return RecordHandler
