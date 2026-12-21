import argparse
import configparser
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

from firefox_release import BROWSER_DIR, read_pinned_release

DIST_DIR = BROWSER_DIR / "dist"
APP_RESOURCES = Path("Meliodas.app") / "Contents" / "Resources"
CHUNK_SIZE = 1024 * 1024


def build_id(application_ini: Path) -> str:
    parser = configparser.ConfigParser()
    parser.read(application_ini)
    return parser["App"]["BuildID"]


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as installer:
        while chunk := installer.read(CHUNK_SIZE):
            digest.update(chunk)
    return digest.hexdigest()


def write_manifest(
    installer: Path, manifest_path: Path, profile: str
) -> None:
    version, _ = read_pinned_release()
    application_ini = (
        DIST_DIR / f"dmg-root-{profile}" / APP_RESOURCES / "application.ini"
    )
    manifest = {
        "version": version,
        "buildId": build_id(application_ini),
        "url": installer.name,
        "sha256": file_sha256(installer),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")


def upload(files: list[Path], destination: str) -> None:
    subprocess.run(
        ["rsync", "-a", "--chmod=F644", *map(str, files), destination],
        check=True,
    )


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Publish a macOS Meliodas build to the update feed."
    )
    parser.add_argument("--profile", choices=["dev", "release"],
                        default="release")
    parser.add_argument("--destination", required=True,
                        help="rsync target such as host:updates/")
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    version, _ = read_pinned_release()
    installer = DIST_DIR / f"Meliodas-{version}-macos-{arguments.profile}.dmg"
    if not installer.exists():
        raise SystemExit(f"{installer} missing; run build.py first.")
    with tempfile.TemporaryDirectory() as staging_dir:
        manifest_path = Path(staging_dir) / "macos.json"
        write_manifest(installer, manifest_path, arguments.profile)
        upload([installer], arguments.destination)
        upload([manifest_path], arguments.destination)
    print(f"Published {installer.name}")


if __name__ == "__main__":
    main()
