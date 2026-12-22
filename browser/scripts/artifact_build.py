import argparse
import configparser
import os
import subprocess
import tarfile
from pathlib import Path

from apply_defaults_to_firefox import copy_defaults
from apply_patches import existing_source_tree
from fetch_official_build import fetch_official_build
from firefox_release import BROWSER_DIR

MOZCONFIG = BROWSER_DIR / "mozconfigs" / "ci-artifact.mozconfig"
BIN_DIR = Path("obj-meliodas-ci") / "dist" / "bin"
STAMP_MEMBER = "firefox/platform.ini"


def mach_environment(build_file: Path) -> dict[str, str]:
    environment = {
        **os.environ,
        "MOZCONFIG": str(MOZCONFIG),
        "MOZ_ARTIFACT_FILE": str(build_file),
    }
    environment.pop("MOZ_AUTOMATION", None)
    return environment


def run_mach(
    tree_dir: Path, environment: dict[str, str], *mach_arguments: str
) -> None:
    subprocess.run(
        ["./mach", *mach_arguments], cwd=tree_dir, env=environment, check=True
    )


def make_checkout(tree_dir: Path) -> None:
    if (tree_dir / ".git").exists():
        return
    git = ["git", "-c", "user.name=ci", "-c", "user.email=ci@localhost",
           "-c", "commit.gpgsign=false"]
    for git_arguments in (["init"], ["commit", "--allow-empty", "-m", "base"]):
        subprocess.run(
            [*git, *git_arguments, "--quiet"], cwd=tree_dir, check=True
        )


def official_source_stamp(build_file: Path) -> str:
    platform_file = configparser.ConfigParser()
    with tarfile.open(build_file) as archive:
        member = archive.extractfile(STAMP_MEMBER)
        if member is None:
            raise SystemExit(f"{STAMP_MEMBER} is not a file in {build_file}.")
        platform_file.read_string(member.read().decode())
    return platform_file["Build"]["SourceStamp"]


def check_source_stamp(tree_dir: Path, build_file: Path) -> None:
    source_lines = (tree_dir / "sourcestamp.txt").read_text().splitlines()
    expected = source_lines[1].rsplit("/", 1)[-1]
    built_from = official_source_stamp(build_file)
    if built_from != expected:
        raise SystemExit(
            f"Official build is from {built_from}, source from {expected}."
        )


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Linux test build from Mozilla's binaries and our files."
    )
    parser.add_argument("--bootstrap", action="store_true")
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    tree_dir = existing_source_tree()
    build_file = fetch_official_build()
    check_source_stamp(tree_dir, build_file)
    environment = mach_environment(build_file)
    make_checkout(tree_dir)
    if arguments.bootstrap:
        run_mach(tree_dir, environment, "--no-interactive", "bootstrap",
                 "--application-choice=browser_artifact_mode")
    run_mach(tree_dir, environment, "build")
    copy_defaults(tree_dir / BIN_DIR)
    print(tree_dir / BIN_DIR / "firefox")


if __name__ == "__main__":
    main()
