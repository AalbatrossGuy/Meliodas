import argparse
import json
import signal
import subprocess
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import FrameType

from answers import HTML, Answer, answer_for

LARGEST_BODY_BYTES = 10_000
SLOWEST_CLIENT_SECONDS = 30
LIVE_SECONDS = 600


class PlaygroundHandler(BaseHTTPRequestHandler):
    timeout = SLOWEST_CLIENT_SECONDS

    def log_message(self, *_arguments: object) -> None:
        return

    def do_GET(self) -> None:
        if self.path.split("?")[0] == "/live":
            self._stay_connected()
        else:
            self._send(answer_for("GET", self.path, b""))

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", 0))
        if length > LARGEST_BODY_BYTES:
            self.close_connection = True
            self._send(Answer(b"Too large", 413, HTML))
            return
        self._send(answer_for("POST", self.path, self.rfile.read(length)))

    def _send(self, answer: Answer) -> None:
        self.send_response(answer.status)
        self.send_header("Content-Type", answer.content_type)
        self.send_header("Content-Length", str(len(answer.body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Robots-Tag", "noindex")
        for name, value in answer.headers:
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(answer.body)

    def _stay_connected(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        closed = threading.Event()
        for _second in range(LIVE_SECONDS):
            try:
                self.wfile.write(b"data: still here\n\n")
                self.wfile.flush()
            except OSError:
                return
            closed.wait(1)


def tunnel_address(tunnel: subprocess.Popen[str]) -> str:
    for line in tunnel.stdout or ():
        entry = json.loads(line)
        if entry.get("url", "").startswith("https://"):
            return entry["url"]
        if entry.get("lvl") in ("eror", "crit"):
            raise SystemExit(f"ngrok: {entry.get('err', 'could not start')}")
    raise SystemExit("ngrok stopped before it gave an address")


@contextmanager
def ngrok(port: int, address: str) -> Iterator[str]:
    command = [
        "ngrok", "http", str(port), "--inspect=false",
        "--log=stdout", "--log-format=json",
    ]
    if address:
        command.append(f"--url={address}")
    tunnel = subprocess.Popen(
        command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    )
    try:
        public_address = tunnel_address(tunnel)
        threading.Thread(target=tunnel.stdout.read, daemon=True).start()
        yield public_address
    finally:
        tunnel.terminate()
        tunnel.wait()


def stop_like_control_c(_signal: int, _frame: FrameType | None) -> None:
    raise KeyboardInterrupt


def main() -> None:
    signal.signal(signal.SIGTERM, stop_like_control_c)
    parser = argparse.ArgumentParser(
        description="Serve the Meliodas test site, through ngrok by default."
    )
    parser.add_argument("--port", type=int, default=8930)
    parser.add_argument("--local", action="store_true")
    parser.add_argument(
        "--address", default="", help="your fixed ngrok address, if you have one"
    )
    options = parser.parse_args()
    server = ThreadingHTTPServer(
        ("127.0.0.1", options.port), PlaygroundHandler
    )
    serving = threading.Thread(target=server.serve_forever, daemon=True)
    serving.start()
    try:
        if options.local:
            print(f"http://localhost:{options.port}/", flush=True)
            serving.join()
        else:
            with ngrok(options.port, options.address) as address:
                print(f"{address}/", flush=True)
                serving.join()
    except KeyboardInterrupt:
        print("Stopped")


if __name__ == "__main__":
    main()
