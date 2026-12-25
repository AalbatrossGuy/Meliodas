import re

from repo_files import line_of, read_text, repo_files, shown_name

SECRET_PATTERNS = {
    "private key": r"-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/]{20}",
    "cloud access key": r"\bAKIA[0-9A-Z]{16}\b",
    "Google API key": r"\bAIza[0-9A-Za-z_-]{35}\b",
    "Google client secret": r"\bGOCSPX-[0-9A-Za-z_-]{28}",
    "GitHub token": r"\b(?:gh[pousr]_[0-9A-Za-z]{36}|github_pat_\w{40,})",
    "chat token": r"\bxox[abprs]-[0-9A-Za-z-]{10,}",
    "API secret key": r"\bsk-[A-Za-z0-9_-]{32,}",
    "signed token": r"\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}",
    "private network address": (
        r"(?<![\d.])(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|"
        r"172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|"
        r"100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2})"
        r"(?![\d./])"
    ),
    "tailnet host name": r"\b[a-z0-9-]+\.ts\.net\b",
    "personal folder path": (
        r"(?<![\w.-])/(?:Users|home)/(?!runner\b)[a-z][\w.-]+/"
    ),
}
SKIPPED_SUFFIXES = (".png", ".ico", ".icns", ".jpg", ".woff2")


def find_problems() -> list[str]:
    problems: list[str] = []
    for path in repo_files():
        if path.suffix in SKIPPED_SUFFIXES:
            continue
        text = read_text(path)
        problems.extend(
            f"{shown_name(path)}:{line_of(text, found.start())} "
            f"looks like a {label}"
            for label, pattern in SECRET_PATTERNS.items()
            for found in re.finditer(pattern, text)
        )
    return problems
