import json
from pathlib import Path
from typing import Any
from urllib.request import urlopen

SOURCE_ROOT = "https://raw.githubusercontent.com/jdm-contrib/jdm/master"
CONTENT_DIR = (
    Path(__file__).resolve().parent.parent
    / "overlay/browser/components/meliodasaccounts/content"
)


def fetch(path: str) -> bytes:
    with urlopen(f"{SOURCE_ROOT}/{path}", timeout=30) as response:
        return response.read()


def guides_by_domain(services: list[dict[str, Any]]) -> dict[str, list[str]]:
    guides: dict[str, list[str]] = {}
    for service in services:
        if not service["url"].startswith("https://"):
            continue
        for domain in service["domains"]:
            guides.setdefault(domain, [service["difficulty"], service["url"]])
    return dict(sorted(guides.items()))


def main() -> None:
    guides = guides_by_domain(json.loads(fetch("_data/sites.json")))
    guides_text = json.dumps(guides, ensure_ascii=False, separators=(",", ":"))
    (CONTENT_DIR / "deletion-guides.json").write_text(guides_text + "\n")
    (CONTENT_DIR / "deletion-guides-LICENSE.txt").write_bytes(fetch("LICENSE"))
    print(f"{len(guides)} domains saved")


if __name__ == "__main__":
    main()
