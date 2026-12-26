import argparse
import configparser
import hashlib
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree

from apply_patches import existing_source_tree
from firefox_release import DIST_DIR, read_meliodas_version
from firefox_security import last_security_version

KEY_DIR = Path.home() / ".config" / "meliodas" / "update-signing"
KEY_NAME = "primary"
TOOLS_OBJDIR = "obj-meliodas-dev"
UPDATES_DIR = DIST_DIR / "updates"
UPDATES_URL = "https://melsync.vargoseus.com/updates"


@dataclass(frozen=True)
class UpdateTarget:
    build_target: str
    settings_dir: str
    program_file: str
    compression: str = "--x86"
    also_asked_as: str = ""


TARGETS = {
    "macos": UpdateTarget(
        "Darwin_aarch64-gcc3",
        "Contents/Resources",
        "Contents/MacOS/meliodas",
        compression="",
    ),
    "linux": UpdateTarget("Linux_x86_64-gcc3", ".", "meliodas"),
    "windows": UpdateTarget(
        "WINNT_x86_64-msvc-x64",
        ".",
        "meliodas.exe",
        also_asked_as="WINNT_x86_64-msvc-aarch64",
    ),
}


def file_digest(path: Path, algorithm: str) -> str:
    with path.open("rb") as content:
        return hashlib.file_digest(content, algorithm).hexdigest()


def build_details(settings_dir: Path) -> tuple[str, str]:
    parser = configparser.ConfigParser()
    parser.read(settings_dir / "application.ini")
    return parser["App"]["Version"], parser["App"]["BuildID"]


def write_update_file(
    program_dir: Path, platform: str, version: str, unsigned: Path
) -> None:
    tree_dir = existing_source_tree()
    script = tree_dir / "tools" / "update-packaging" / "make_full_update.sh"
    environment = {
        **os.environ,
        "MAR": str(tree_dir / TOOLS_OBJDIR / "dist" / "host" / "bin" / "mar"),
        "MAR_CHANNEL_ID": f"meliodas-release-{platform}",
        "MOZ_PRODUCT_VERSION": version,
        "BCJ_OPTIONS": TARGETS[platform].compression,
    }
    subprocess.run(
        ["bash", str(script), "-q", str(unsigned), str(program_dir),
         "meliodas"],
        env=environment,
        check=True,
        stderr=subprocess.DEVNULL,
    )


def key_database(folder: Path, key_dir: Path, tools_dir: Path) -> Path:
    bundle = folder / "key.p12"
    subprocess.run(
        ["openssl", "pkcs12", "-export", "-passout", "pass:",
         "-inkey", str(key_dir / f"{KEY_NAME}.key"),
         "-in", str(key_dir / f"{KEY_NAME}.crt"),
         "-name", KEY_NAME, "-out", str(bundle)],
        check=True,
    )
    database = folder / "nss"
    database.mkdir()
    subprocess.run(
        [str(tools_dir / "certutil"), "-N", "-d", str(database),
         "--empty-password"],
        check=True,
    )
    subprocess.run(
        [str(tools_dir / "pk12util"), "-i", str(bundle), "-d", str(database),
         "-W", "", "-K", ""],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    return database


def sign_update_file(unsigned: Path, signed: Path, key_dir: Path) -> None:
    tools_dir = existing_source_tree() / TOOLS_OBJDIR / "dist" / "bin"
    signed.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        database = key_database(Path(folder), key_dir, tools_dir)
        subprocess.run(
            [str(tools_dir / "signmar"), "-d", str(database), "-n", KEY_NAME,
             "-s", str(unsigned), str(signed)],
            check=True,
        )


def write_answer(
    update_file: Path,
    answer: Path,
    version: str,
    build_id: str,
    base_url: str,
    has_security_fixes: bool,
) -> None:
    updates = ElementTree.Element("updates")
    update = ElementTree.SubElement(
        updates, "update", type="minor", appVersion=version, buildID=build_id,
        displayVersion=read_meliodas_version(),
        hasSecurityFixes=str(has_security_fixes).lower(),
        lastSecurityVersion=last_security_version(version),
    )
    ElementTree.SubElement(
        update, "patch", type="complete", hashFunction="sha512",
        hashValue=file_digest(update_file, "sha512"),
        size=str(update_file.stat().st_size),
        URL=f"{base_url}/{update_file.name}",
    )
    ElementTree.ElementTree(updates).write(
        answer, encoding="utf-8", xml_declaration=True
    )


def make_update(
    platform: str,
    program_dir: Path,
    output_dir: Path = UPDATES_DIR,
    base_url: str = UPDATES_URL,
    key_dir: Path = KEY_DIR,
    has_security_fixes: bool = False,
) -> Path:
    target = TARGETS[platform]
    if not (program_dir / target.program_file).is_file():
        raise SystemExit(f"{program_dir} is not a {platform} program folder")
    version, build_id = build_details(program_dir / target.settings_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    name = f"Meliodas-{read_meliodas_version()}-{platform}-{build_id}.mar"
    signed = output_dir / name
    with tempfile.TemporaryDirectory() as folder:
        unsigned = Path(folder) / name
        write_update_file(program_dir, platform, version, unsigned)
        sign_update_file(unsigned, signed, key_dir)
    answer = output_dir / f"{target.build_target}.xml"
    write_answer(
        signed, answer, version, build_id, base_url, has_security_fixes
    )
    if target.also_asked_as:
        shutil.copyfile(answer, output_dir / f"{target.also_asked_as}.xml")
    return answer


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Make a signed update from a finished program folder."
    )
    parser.add_argument("--platform", choices=list(TARGETS), required=True)
    parser.add_argument("--program", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=UPDATES_DIR)
    parser.add_argument("--base-url", default=UPDATES_URL)
    parser.add_argument("--keys", type=Path, default=KEY_DIR)
    parser.add_argument("--security", action="store_true",
                        help="this update fixes a hole in our own code; "
                        "Mozilla's fixes are found without it")
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    print(
        make_update(
            arguments.platform, arguments.program.resolve(), arguments.output,
            arguments.base_url, arguments.keys, arguments.security,
        )
    )


if __name__ == "__main__":
    main()
