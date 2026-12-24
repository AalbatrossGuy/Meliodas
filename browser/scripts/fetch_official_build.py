import shutil
import urllib.request
from pathlib import Path

from fetch_source import CHUNK_SIZE, DOWNLOAD_DIR, verify_checksum
from firefox_release import read_pinned_release, read_pinned_setting

BUILD_URL = (
    "https://archive.mozilla.org/pub/firefox/releases/{version}/"
    "linux-x86_64/en-US/firefox-{version}.tar.xz"
)
CHECKSUM_KEY = "linux_build_sha256"


def download_build(download_dir: Path) -> Path:
    version, _ = read_pinned_release()
    target = download_dir / f"firefox-{version}.tar.xz"
    if target.exists():
        return target
    download_dir.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(target.name + ".partial")
    with urllib.request.urlopen(BUILD_URL.format(version=version)) as response:
        with partial.open("wb") as build_file:
            shutil.copyfileobj(response, build_file, CHUNK_SIZE)
    partial.rename(target)
    return target


def fetch_official_build(download_dir: Path = DOWNLOAD_DIR) -> Path:
    build_file = download_build(download_dir)
    verify_checksum(build_file, read_pinned_setting(CHECKSUM_KEY))
    return build_file


if __name__ == "__main__":
    print(fetch_official_build())
