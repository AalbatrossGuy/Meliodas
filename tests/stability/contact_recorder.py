import select
import socket
import threading
from collections.abc import Collection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CHUNK_SIZE = 65536
IDLE_TUNNEL_SECONDS = 30


def join_sockets(first: socket.socket, second: socket.socket) -> None:
    others = {first: second, second: first}
    while True:
        readable, _, _ = select.select(
            list(others), [], [], IDLE_TUNNEL_SECONDS
        )
        if not readable:
            return
        for source in readable:
            received = source.recv(CHUNK_SIZE)
            if not received:
                return
            others[source].sendall(received)


class ContactRecorder:
    def __init__(self, let_through: Collection[str] = ()) -> None:
        self.hosts: set[str] = set()
        self.let_through = frozenset(let_through)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), self._handler())
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def preferences(self) -> dict[str, bool | int | str]:
        return {
            "network.proxy.type": 1,
            "network.proxy.http": "127.0.0.1",
            "network.proxy.http_port": self.port,
            "network.proxy.ssl": "127.0.0.1",
            "network.proxy.ssl_port": self.port,
            "network.proxy.no_proxies_on": "127.0.0.1, .test",
            "network.proxy.failover_direct": False,
            "network.proxy.allow_bypass": False,
        }

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def _handler(self) -> type[BaseHTTPRequestHandler]:
        recorder = self

        class RecordingHandler(BaseHTTPRequestHandler):
            def log_message(self, *_arguments: object) -> None:
                return

            def _refuse(self) -> None:
                address = self.path.split("//")[-1]
                host = address.split("/")[0].split(":")[0]
                recorder.hosts.add(host)
                self.send_error(502)

            def do_CONNECT(self) -> None:
                host, _, port = self.path.partition(":")
                if host not in recorder.let_through:
                    self._refuse()
                    return
                recorder.hosts.add(host)
                with socket.create_connection((host, int(port))) as outside:
                    self.send_response(200)
                    self.end_headers()
                    join_sockets(self.connection, outside)

            do_GET = do_POST = do_HEAD = _refuse

        return RecordingHandler
