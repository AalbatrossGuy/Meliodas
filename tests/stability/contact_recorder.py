import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class ContactRecorder:
    def __init__(self) -> None:
        self.hosts: set[str] = set()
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
            "network.trr.mode": 5,
        }

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def _handler(self) -> type[BaseHTTPRequestHandler]:
        hosts = self.hosts

        class RefusingHandler(BaseHTTPRequestHandler):
            def log_message(self, *_arguments: object) -> None:
                return

            def _refuse(self) -> None:
                address = self.path.split("//")[-1]
                hosts.add(address.split("/")[0].split(":")[0])
                self.send_error(502)

            do_CONNECT = do_GET = do_POST = do_HEAD = _refuse

        return RefusingHandler
