from pathlib import Path

BROWSER_DIR = Path(__file__).resolve().parents[1]
APP_RESOURCES = Path("Meliodas.app") / "Contents" / "Resources"
VERSION_FILE = BROWSER_DIR / "firefox-version.txt"
MELIODAS_VERSION_FILE = BROWSER_DIR / "meliodas-version.txt"
SOURCE_DIR = BROWSER_DIR / "source"
DIST_DIR = BROWSER_DIR / "dist"


def read_pinned_setting(name: str) -> str:
    lines = VERSION_FILE.read_text().splitlines()
    settings = dict(line.split("=", 1) for line in lines if "=" in line)
    return settings[name]


def read_pinned_release() -> tuple[str, str]:
    return read_pinned_setting("version"), read_pinned_setting("sha256")


def read_meliodas_version() -> str:
    return MELIODAS_VERSION_FILE.read_text().strip()


def source_tree_path() -> Path:
    version, _ = read_pinned_release()
    return SOURCE_DIR / f"firefox-{version}"
