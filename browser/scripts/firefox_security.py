import re
from urllib.request import Request, urlopen

FIXED_PROBLEMS = (
    "https://www.mozilla.org/en-US/security/known-vulnerabilities/firefox/"
)
FIXED_IN = re.compile(r'<h3 id="firefox(\d+(?:\.\d+)*)"')


def version_parts(version: str) -> tuple[int, ...]:
    parts = tuple(int(part) for part in version.split("."))
    return parts + (0,) * (3 - len(parts))


def newest_security_version(page: str, version: str) -> str:
    known = [
        found
        for found in FIXED_IN.findall(page)
        if version_parts(found) <= version_parts(version)
    ]
    if not known:
        raise SystemExit("Mozilla's list of fixed problems has a new shape")
    newest = max(known, key=version_parts)
    return newest if "." in newest else f"{newest}.0"


def last_security_version(version: str) -> str:
    request = Request(FIXED_PROBLEMS, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(request, timeout=30) as answer:
        page = answer.read().decode()
    return newest_security_version(page, version)
