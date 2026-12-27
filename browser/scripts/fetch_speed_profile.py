import shutil
import tarfile
import urllib.request
from pathlib import Path

from fetch_source import CHUNK_SIZE, DOWNLOAD_DIR, verify_checksum
from firefox_release import (
    read_pinned_release,
    read_pinned_setting,
    source_tree_path,
)

PROFILE_URL = (
    "https://firefox-ci-tc.services.mozilla.com/api/index/v1/task/"
    "gecko.v2.mozilla-release.revision.{revision}.firefox.{target}-profile/"
    "artifacts/public/build/profdata.tar.xz"
)
MOZILLA_TARGETS = {"linux": "linux64", "windows": "win64"}


def source_revision() -> str:
    stamp = (source_tree_path() / "sourcestamp.txt").read_text()
    return stamp.splitlines()[1].rsplit("/", 1)[-1]


def fetch_speed_profile(platform: str) -> Path:
    version, _ = read_pinned_release()
    name = f"speed-profile-{platform}-{version}"
    profile_dir = DOWNLOAD_DIR / name
    if profile_dir.exists():
        return profile_dir
    url = PROFILE_URL.format(
        revision=source_revision(), target=MOZILLA_TARGETS[platform]
    )
    archive = DOWNLOAD_DIR / f"{name}.tar.xz"
    with urllib.request.urlopen(url) as response, archive.open("wb") as file:
        shutil.copyfileobj(response, file, CHUNK_SIZE)
    verify_checksum(archive, read_pinned_setting(f"{platform}_profile_sha256"))
    with tarfile.open(archive) as profile:
        profile.extractall(profile_dir, filter="data")
    return profile_dir


if __name__ == "__main__":
    for name in MOZILLA_TARGETS:
        print(fetch_speed_profile(name))
