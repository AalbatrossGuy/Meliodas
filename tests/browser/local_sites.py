import ssl
import subprocess
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PLAIN_PAGE = "<!doctype html><title>Plain page</title><h1>Plain page</h1>"
HTML = "text/html; charset=utf-8"


@dataclass
class Answer:
    body: str | bytes = PLAIN_PAGE
    status: int = 200
    content_type: str = HTML
    headers: tuple[tuple[str, str], ...] = field(default=())


Page = str | Answer | Callable[[bytes], Answer]


def answer_for(page: Page, sent: bytes) -> Answer:
    if isinstance(page, str):
        return Answer(page)
    return page if isinstance(page, Answer) else page(sent)


class LocalSite:
    def __init__(self, certificate_folder: Path | None = None) -> None:
        self.pages: dict[str, Page] = {}
        self.requests: list[tuple[str, str, bytes]] = []
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), self._handler())
        if certificate_folder:
            self._encrypt(certificate_folder)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def paths(self) -> list[str]:
        return [path.split("?")[0] for _method, path, _sent in self.requests]

    def received(self, text: str) -> bool:
        return any(
            text in path or text.encode() in sent
            for _method, path, sent in list(self.requests)
        )

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def _encrypt(self, folder: Path) -> None:
        key, certificate = folder / "key.pem", folder / "certificate.pem"
        subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
             "-keyout", str(key), "-out", str(certificate), "-days", "2",
             "-subj", "/CN=unknown.test"],
            check=True, capture_output=True,
        )
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(certificate, key)
        self.server.socket = context.wrap_socket(
            self.server.socket, server_side=True
        )

    def _handler(self) -> type[BaseHTTPRequestHandler]:
        site = self

        class PageHandler(BaseHTTPRequestHandler):
            def log_message(self, *_arguments: object) -> None:
                return

            def do_GET(self) -> None:
                self._answer(b"")

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", 0))
                self._answer(self.rfile.read(length))

            def _answer(self, sent: bytes) -> None:
                path = self.path.split("?")[0]
                site.requests.append((self.command, self.path, sent))
                answer = answer_for(site.pages.get(path, PLAIN_PAGE), sent)
                body = answer.body
                encoded = body.encode() if isinstance(body, str) else body
                self.send_response(answer.status)
                self.send_header("Content-Type", answer.content_type)
                self.send_header("Content-Length", str(len(encoded)))
                for name, value in answer.headers:
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(encoded)

        return PageHandler
