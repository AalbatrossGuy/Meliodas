import socket
import time
from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

START_SERVER = """
const { PreviewServer } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/PreviewServer.sys.mjs");
window.previewForTest?.close();
window.previewForTest = new PreviewServer({
  isOnline: false,
  fileFor: async () => ({
    bytes: new TextEncoder().encode("hello from the preview"),
    type: "text/plain",
  }),
});
return [window.previewForTest.socket.port, window.previewForTest.host];
"""


@pytest.fixture
def preview(browser: BrowserWindow) -> Iterator[tuple[int, str]]:
    port, host = browser.run(START_SERVER)
    yield port, host
    browser.run("window.previewForTest.close()")


def answer_to(port: int, request: bytes, seconds: float = 10) -> bytes:
    with socket.create_connection(("127.0.0.1", port), timeout=seconds) as link:
        link.sendall(request)
        received = b""
        while part := link.recv(65536):
            received += part
        return received


def test_own_address_gets_the_file(preview: tuple[int, str]) -> None:
    port, host = preview
    request = f"GET /page.txt HTTP/1.1\r\nHost: {host}\r\n\r\n".encode()

    answer = answer_to(port, request)

    assert answer.startswith(b"HTTP/1.1 200 OK")
    assert answer.endswith(b"hello from the preview")


def test_long_padded_host_line_is_answered_at_once(
    preview: tuple[int, str],
) -> None:
    port, _host = preview
    padding = b" " * 60000
    request = b"GET / HTTP/1.1\r\nHost: x" + padding + b"y\r\n\r\n"
    started = time.monotonic()

    answer = answer_to(port, request)

    assert answer.startswith(b"HTTP/1.1 404")
    assert time.monotonic() - started < 2


def test_unfinished_request_is_closed(preview: tuple[int, str]) -> None:
    port, _host = preview
    started = time.monotonic()

    answer = answer_to(port, b"GET / HTTP/1.1\r\n", seconds=15)

    assert answer == b""
    assert time.monotonic() - started < 10
