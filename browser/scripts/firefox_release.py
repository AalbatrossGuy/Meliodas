from pathlib import Path

BROWSER_DIR = Path(__file__).resolve().parents[1]
VERSION_FILE = BROWSER_DIR / "firefox-version.txt"
SOURCE_DIR = BROWSER_DIR / "source"


def read_pinned_release() -> tuple[str, str]:
    lines = VERSION_FILE.read_text().splitlines()
    settings = dict(line.split("=", 1) for line in lines if "=" in line)
    return settings["version"], settings["sha256"]


def source_tree_path() -> Path:
    version, _ = read_pinned_release()
    return SOURCE_DIR / f"firefox-{version}"
