import io
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path

from apply_defaults_to_firefox import (
    GOOGLE_REGISTRATION_DIR,
    google_preferences,
    meliodas_settings,
)
from firefox_release import DIST_DIR, read_meliodas_version
from package_linux import RELEASE_TARBALL, fetch_pinned

SETTINGS_FILE = "meliodas/meliodas.cfg"
INSTALLER_SETTINGS_FILE = "core/meliodas.cfg"
SEVEN_ZIP_SIGNATURE = b"7z\xbc\xaf\x27\x1c"
SEVEN_ZIP_URL = (
    "https://github.com/ip7z/7zip/releases/download/26.06/7z2606-mac.tar.xz"
)
SEVEN_ZIP_SHA256 = (
    "b6f17920b4240940461dac8ef4009891881ac44d2a5ead625ede2ec8472185dd"
)
MOZILLA_INSTALLER_SWITCHES = (
    "-mx", "-m0=BCJ2", "-m1=LZMA:d25", "-m2=LZMA:d19", "-m3=LZMA:d19",
    "-mb0:1", "-mb0s1:2", "-mb0s2:3",
)


def partial_path(package: Path) -> Path:
    return package.with_name(package.name + ".partial")


def update_tarball(tarball: Path, settings: bytes) -> None:
    partial = partial_path(tarball)
    with tarfile.open(tarball) as original, \
            tarfile.open(partial, "w:xz") as updated:
        for member in original:
            content = original.extractfile(member) if member.isreg() else None
            if member.name == SETTINGS_FILE:
                member.size = len(settings)
                content = io.BytesIO(settings)
            updated.addfile(member, content)
    partial.replace(tarball)


def update_zip(package: Path, settings: bytes) -> None:
    partial = partial_path(package)
    with zipfile.ZipFile(package) as original, \
            zipfile.ZipFile(partial, "w") as updated:
        for entry in original.infolist():
            is_settings = entry.filename == SETTINGS_FILE
            content = settings if is_settings else original.read(entry)
            updated.writestr(entry, content)
    partial.replace(package)


def fetch_seven_zip(folder: Path) -> Path:
    archive = fetch_pinned(SEVEN_ZIP_URL, SEVEN_ZIP_SHA256)
    shutil.unpack_archive(archive, folder, filter="data")
    return folder / "7zz"


def update_installer(installer: Path, settings: bytes) -> None:
    content = installer.read_bytes()
    archive_start = content.index(SEVEN_ZIP_SIGNATURE)
    with tempfile.TemporaryDirectory() as folder:
        work_dir = Path(folder)
        seven_zip = fetch_seven_zip(work_dir)
        program_dir = work_dir / "program"
        original = work_dir / "original.7z"
        updated = work_dir / "updated.7z"
        original.write_bytes(content[archive_start:])
        subprocess.run(
            [seven_zip, "x", "-bd", f"-o{program_dir}", original],
            check=True, stdout=subprocess.DEVNULL,
        )
        (program_dir / INSTALLER_SETTINGS_FILE).write_bytes(settings)
        subprocess.run(
            [seven_zip, "a", "-bd", "-r", "-t7z", updated,
             *MOZILLA_INSTALLER_SWITCHES],
            check=True, cwd=program_dir, stdout=subprocess.DEVNULL,
        )
        installer.write_bytes(content[:archive_start] + updated.read_bytes())


def main() -> None:
    if not google_preferences():
        raise SystemExit(f"No Google key file in {GOOGLE_REGISTRATION_DIR}.")
    settings = meliodas_settings().encode()
    windows_name = f"Meliodas-{read_meliodas_version()}-windows-release"
    installer = DIST_DIR / f"{windows_name}-setup.exe"
    portable = DIST_DIR / f"{windows_name}-portable.zip"
    update_tarball(RELEASE_TARBALL, settings)
    update_zip(portable, settings)
    update_installer(installer, settings)
    for package in (RELEASE_TARBALL, portable, installer):
        print(package)


if __name__ == "__main__":
    main()
