import argparse
import configparser
import hashlib
import json
import shlex
import subprocess
import tempfile
from pathlib import Path

from build import BuildTarget
from firefox_release import read_pinned_release

RELEASE_TARGET = BuildTarget(platform="macos", profile="release")
APP_RESOURCES = Path("Meliodas.app") / "Contents" / "Resources"
CHUNK_SIZE = 1024 * 1024
SIGN_STDIN_COMMAND = (
    "set -e; unsigned=$(mktemp); trap 'rm -f \"$unsigned\"' EXIT; "
    "cat > \"$unsigned\"; "
    "openssl pkeyutl -sign -rawin -in \"$unsigned\" "
    "-inkey ~/.config/meliodas/update-signing.pem | base64 -w 0"
)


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


def write_manifest(installer: Path, manifest_path: Path) -> None:
    version, _ = read_pinned_release()
    application_ini = RELEASE_TARGET.staging_dir / APP_RESOURCES / (
        "application.ini"
    )
    manifest = {
        "version": version,
        "buildId": build_id(application_ini),
        "url": installer.name,
        "sha256": file_sha256(installer),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")


def write_signature(manifest_path: Path, signing_host: str) -> Path:
    signed = subprocess.run(
        ["ssh", signing_host, f"bash -o pipefail -c {shlex.quote(SIGN_STDIN_COMMAND)}"],
        input=manifest_path.read_bytes(),
        stdout=subprocess.PIPE,
        check=True,
    )
    signature_path = manifest_path.with_name(f"{manifest_path.name}.sig")
    signature_path.write_bytes(signed.stdout)
    return signature_path


def upload(files: list[Path], destination: str) -> None:
    subprocess.run(
        ["rsync", "-a", "--chmod=F644", *map(str, files), destination],
        check=True,
    )


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Publish the macOS release build to the update feed."
    )
    parser.add_argument("--destination", required=True,
                        help="rsync target such as host:updates/")
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    version, _ = read_pinned_release()
    installer = RELEASE_TARGET.dmg_path(version)
    if not installer.exists():
        raise SystemExit(f"{installer} missing; run build.py first.")
    signing_host = arguments.destination.partition(":")[0]
    with tempfile.TemporaryDirectory() as staging_dir:
        manifest_path = Path(staging_dir) / "macos.json"
        write_manifest(installer, manifest_path)
        signature_path = write_signature(manifest_path, signing_host)
        upload([installer], arguments.destination)
        upload([signature_path, manifest_path], arguments.destination)
    print(f"Published {installer.name}")


if __name__ == "__main__":
    main()
