import hashlib
import shutil
import subprocess
import tempfile
import urllib.request
from pathlib import Path

from firefox_release import SOURCE_DIR, read_pinned_release, source_tree_path

DOWNLOAD_DIR = SOURCE_DIR / "downloads"
ARCHIVE_URL_TEMPLATE = (
    "https://archive.mozilla.org/pub/firefox/releases/{version}/source/"
    "firefox-{version}.source.tar.xz"
)
CHUNK_SIZE = 1024 * 1024


def download_archive(version: str) -> Path:
    DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
    archive_path = DOWNLOAD_DIR / f"firefox-{version}.source.tar.xz"
    if archive_path.exists():
        return archive_path
    partial_path = archive_path.with_suffix(".partial")
    archive_url = ARCHIVE_URL_TEMPLATE.format(version=version)
    with urllib.request.urlopen(archive_url) as response:
        with partial_path.open("wb") as archive_file:
            shutil.copyfileobj(response, archive_file, CHUNK_SIZE)
    partial_path.rename(archive_path)
    return archive_path


def verify_checksum(archive_path: Path, expected_sha256: str) -> None:
    digest = hashlib.sha256()
    with archive_path.open("rb") as archive_file:
        while chunk := archive_file.read(CHUNK_SIZE):
            digest.update(chunk)
    if digest.hexdigest() == expected_sha256:
        return
    archive_path.unlink()
    raise SystemExit(f"Checksum mismatch: {archive_path.name} removed.")


def extract_archive(archive_path: Path, tree_dir: Path) -> Path:
    if tree_dir.exists():
        return tree_dir
    with tempfile.TemporaryDirectory(dir=SOURCE_DIR) as staging_dir:
        subprocess.run(
            ["tar", "-xf", str(archive_path), "-C", staging_dir], check=True
        )
        Path(staging_dir, tree_dir.name).rename(tree_dir)
    return tree_dir


def main() -> None:
    version, expected_sha256 = read_pinned_release()
    archive_path = download_archive(version)
    verify_checksum(archive_path, expected_sha256)
    print(extract_archive(archive_path, source_tree_path()))


if __name__ == "__main__":
    main()
