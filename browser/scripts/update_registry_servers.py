import json
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from urllib.request import urlopen

OFFICIAL_LIST = "https://data.iana.org/rdap/dns.json"
EXTRA_SERVERS = {
    "ac": "https://rdap.identitydigital.services/rdap/",
    "io": "https://rdap.identitydigital.services/rdap/",
    "me": "https://rdap.identitydigital.services/rdap/",
    "sh": "https://rdap.identitydigital.services/rdap/",
    "so": "https://rdap.nic.so/",
    "us": "https://rdap.nic.us/",
}
OUTPUT_FILE = (
    Path(__file__).resolve().parent.parent
    / "overlay/browser/components/meliodashandover/content"
    / "registry-servers.json"
)


def fetch_services() -> list[list[list[str]]]:
    with urlopen(OFFICIAL_LIST, timeout=30) as response:
        content: dict[str, Any] = json.load(response)
    return content["services"]


def servers_by_ending(services: list[list[list[str]]]) -> dict[str, str]:
    servers = dict(EXTRA_SERVERS)
    for endings, addresses in services:
        secure = [address for address in addresses if address.startswith("https://")]
        if secure:
            servers.update(dict.fromkeys(endings, secure[0]))
    return dict(sorted(servers.items()))


def main() -> None:
    servers = servers_by_ending(fetch_services())
    OUTPUT_FILE.write_text(json.dumps(servers, separators=(",", ":")) + "\n")
    hosts = {urlsplit(address).hostname or "" for address in servers.values()}
    unusual = sorted(host for host in hosts if "rdap" not in host)
    print(f"{len(servers)} endings, {len(hosts)} servers saved")
    print("server names without 'rdap':", ", ".join(unusual))


if __name__ == "__main__":
    main()
