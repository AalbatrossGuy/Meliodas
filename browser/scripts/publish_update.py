import argparse
import configparser
import json
import shlex
import subprocess
import tarfile
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree

from firefox_release import DIST_DIR, read_meliodas_version
from make_update import (
    TARGETS,
    UPDATES_DIR,
    UPDATES_URL,
    build_details,
    file_digest,
)

LINUX_PROGRAM = DIST_DIR / "meliodas-linux-x86_64-release.tar.xz"
NOTICE_VALID_SECONDS = 90 * 24 * 60 * 60
PACKAGES = {
    "linux-deb": "linux-x86_64.deb",
    "linux-rpm": "linux-x86_64.rpm",
    "linux-arch": "linux-x86_64.pkg.tar.zst",
    "linux-appimage": "linux-x86_64.AppImage",
    "linux-flatpak": "linux-x86_64.flatpak",
}
SIGN_STDIN_COMMAND = (
    "set -e; unsigned=$(mktemp); trap 'rm -f \"$unsigned\"' EXIT; "
    "cat > \"$unsigned\"; "
    "openssl pkeyutl -sign -rawin -in \"$unsigned\" "
    "-inkey ~/.config/meliodas/update-signing.pem | base64 -w 0"
)


@dataclass(frozen=True)
class Notice:
    platform: str
    build_id: str
    download: Path
    code_hash: str = ""
    has_security_fixes: bool = False
    last_security_version: str = ""

    def content(self) -> bytes:
        details: dict[str, str | int | bool] = {
            "version": read_meliodas_version(),
            "buildId": self.build_id,
            "url": self.download.name,
            "sha256": file_digest(self.download, "sha256"),
            "platform": self.platform,
            "expires": int(time.time()) + NOTICE_VALID_SECONDS,
            "hasSecurityFixes": self.has_security_fixes,
            "lastSecurityVersion": self.last_security_version,
        }
        if self.code_hash:
            details["codeHash"] = self.code_hash
        return (json.dumps(details, indent=2) + "\n").encode()


def code_hash(app: Path) -> str:
    details = subprocess.run(
        ["codesign", "--display", "-vvv", str(app)],
        capture_output=True,
        text=True,
        check=True,
    ).stderr
    for line in details.splitlines():
        name, _, value = line.partition("=")
        if name == "CDHash":
            return value
    raise SystemExit(f"{app} has no code hash")


def mac_notice(app: Path) -> Notice:
    _, build_id = build_details(app / TARGETS["macos"].settings_dir)
    version = read_meliodas_version()
    installer = DIST_DIR / f"Meliodas-{version}-macos-release.dmg"
    return Notice("macos", build_id, installer, code_hash(app))


def linux_build_id() -> str:
    with tarfile.open(LINUX_PROGRAM) as program:
        settings = program.extractfile("meliodas/application.ini")
        if settings is None:
            raise SystemExit(f"{LINUX_PROGRAM} has no application.ini")
        parser = configparser.ConfigParser()
        parser.read_string(settings.read().decode())
    return parser["App"]["BuildID"]


def package_notices(
    has_security_fixes: bool, last_security_version: str
) -> list[Notice]:
    version = read_meliodas_version()
    build_id = linux_build_id()
    return [
        Notice(
            platform,
            build_id,
            DIST_DIR / f"Meliodas-{version}-{ending}",
            has_security_fixes=has_security_fixes,
            last_security_version=last_security_version,
        )
        for platform, ending in PACKAGES.items()
    ]


def checked_updates() -> tuple[list[Path], list[Path], bool, str]:
    answers = sorted(UPDATES_DIR.glob("*.xml"))
    update_files = set()
    security_marks = set()
    for answer in answers:
        update = ElementTree.parse(answer).getroot().find("update")
        patch = None if update is None else update.find("patch")
        if update is None or patch is None:
            raise SystemExit(f"{answer} offers nothing")
        security_marks.add((
            update.get("hasSecurityFixes") == "true",
            update.get("lastSecurityVersion", ""),
        ))
        folder, _, name = patch.get("URL", "").rpartition("/")
        update_file = UPDATES_DIR / name
        is_right = folder == UPDATES_URL and patch.get(
            "hashValue"
        ) == file_digest(update_file, "sha512")
        if not is_right:
            raise SystemExit(f"{answer} does not match {update_file}")
        update_files.add(update_file)
    if len(security_marks) != 1:
        raise SystemExit("the updates disagree about security fixes")
    [(has_security_fixes, last_security_version)] = security_marks
    if not last_security_version:
        raise SystemExit("make the updates again to mark security fixes")
    return (
        sorted(update_files), answers, has_security_fixes,
        last_security_version,
    )


def sign(content: bytes, signing_host: str) -> bytes:
    remote_command = f"bash -o pipefail -c {shlex.quote(SIGN_STDIN_COMMAND)}"
    return subprocess.run(
        ["ssh", signing_host, remote_command],
        input=content,
        stdout=subprocess.PIPE,
        check=True,
    ).stdout


def write_notice(
    notice: Notice, folder: Path, signing_host: str
) -> list[Path]:
    content = notice.content()
    signature = sign(content, signing_host)
    names = [f"{notice.platform}.json"]
    if notice.code_hash:
        names.append(f"{notice.platform}-{notice.build_id}.json")
    written = []
    for name in names:
        for path, data in (
            (folder / f"{name}.sig", signature),
            (folder / name, content),
        ):
            path.write_bytes(data)
            written.append(path)
    return written


def upload(files: list[Path], destination: str) -> None:
    subprocess.run(
        ["rsync", "-a", "--chmod=u=rw,go=r", *map(str, files), destination],
        check=True,
    )


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Publish updates made by make_update.py, the installers "
        "and the signed notices."
    )
    parser.add_argument("--destination", required=True,
                        help="rsync target such as host:updates/")
    parser.add_argument("--mac-app", type=Path, required=True)
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    signing_host = arguments.destination.partition(":")[0]
    update_files, answers, has_security_fixes, last_security_version = (
        checked_updates()
    )
    notices = [
        mac_notice(arguments.mac_app),
        *package_notices(has_security_fixes, last_security_version),
    ]
    with tempfile.TemporaryDirectory() as folder:
        notice_files = [
            path
            for notice in notices
            for path in write_notice(notice, Path(folder), signing_host)
        ]
        downloads = [notice.download for notice in notices]
        upload([*update_files, *downloads], arguments.destination)
        upload([*answers, *notice_files], arguments.destination)
    print(f"Published Meliodas {read_meliodas_version()}")


if __name__ == "__main__":
    main()
