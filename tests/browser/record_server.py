import base64
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

from browser_window import BrowserWindow

ROOT_KEY = "A" * 43
RECORDS = re.compile(r"^/v1/collections/([\w-]+)/records(?:/(.+))?$")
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


class RecordServer:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Record]] = {}
        self.uploaded: list[bytes] = []
        self.upload_targets: list[str] = []
        self.asked_collections: list[str] = []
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
                **record, "cursor": self.cursor, "device": device
            }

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
        page = {"records": kept, "cursor": cursor, "more": False}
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
        if url.path.startswith("/v1/devices"):
            return 200, []
        found = RECORDS.match(url.path)
        if not found:
            return 404, {}
        collection, record_id = found[1], found[2]
        if method == "POST":
            self.uploaded.append(sent)
            self.upload_targets.append(collection)
            records = json.loads(sent)["records"]
            self.store(collection, records, query.get("device", ""))
            return 200, {"cursor": self.cursor}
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
                self._reply(b"")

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
