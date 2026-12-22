import argparse
import os
import plistlib
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

from apply_defaults_to_firefox import install_defaults
from apply_patches import existing_source_tree
from firefox_release import (
    APP_RESOURCES,
    BROWSER_DIR,
    read_meliodas_version,
)

MOZCONFIG_DIR = BROWSER_DIR / "mozconfigs"
GENERATED_MOZCONFIG_DIR = MOZCONFIG_DIR / "generated"
DIST_DIR = BROWSER_DIR / "dist"
LINUX_PACKAGE_PATTERN = "meliodas-*.linux-x86_64.tar.xz"
EVERYDAY_ENTITLEMENTS = "meliodas"
DEBUGGING_ENTITLEMENTS = "developer"


@dataclass(frozen=True)
class BuildTarget:
    platform: str
    profile: str

    @property
    def objdir_dist(self) -> Path:
        return Path(f"obj-meliodas-{self.profile}") / "dist"

    @property
    def staging_dir(self) -> Path:
        return DIST_DIR / f"dmg-root-{self.profile}"

    def dmg_path(self, version: str) -> Path:
        return DIST_DIR / f"Meliodas-{version}-macos-{self.profile}.dmg"


def write_mozconfig(target: BuildTarget) -> Path:
    GENERATED_MOZCONFIG_DIR.mkdir(parents=True, exist_ok=True)
    layers = ["common", target.platform, target.profile]
    sourced = [f'. "{MOZCONFIG_DIR / layer}.mozconfig"' for layer in layers]
    mozconfig = GENERATED_MOZCONFIG_DIR / (
        f"{target.platform}-{target.profile}.mozconfig"
    )
    mozconfig.write_text("\n".join(sourced) + "\n")
    return mozconfig


def run_mach(
    tree_dir: Path, target: BuildTarget, *mach_arguments: str
) -> None:
    mozconfig = write_mozconfig(target)
    environment = {**os.environ, "MOZCONFIG": str(mozconfig)}
    subprocess.run(
        ["./mach", *mach_arguments], cwd=tree_dir, env=environment, check=True
    )


def bootstrap(tree_dir: Path, target: BuildTarget, allow_system: bool) -> None:
    bootstrap_arguments = [
        "--no-interactive", "bootstrap", "--application-choice=browser",
    ]
    if not allow_system:
        bootstrap_arguments.append("--no-system-changes")
    run_mach(tree_dir, target, *bootstrap_arguments)


def shrink_front_end(
    tree_dir: Path, target: BuildTarget, resources_dir: Path
) -> None:
    script = Path(__file__).with_name("shrink_front_end.py")
    run_mach(tree_dir, target, "python", str(script), str(resources_dir))


def stage_mac_app(tree_dir: Path, target: BuildTarget) -> Path:
    if target.staging_dir.exists():
        shutil.rmtree(target.staging_dir)
    target.staging_dir.mkdir(parents=True)
    packaged_app = tree_dir / target.objdir_dist / "meliodas" / "Meliodas.app"
    staged_app = target.staging_dir / packaged_app.name
    shutil.copytree(packaged_app, staged_app, symlinks=True)
    (target.staging_dir / "Applications").symlink_to("/Applications")
    return staged_app


def write_shown_version(staged_app: Path) -> None:
    info_file = staged_app / "Contents" / "Info.plist"
    info = plistlib.loads(info_file.read_bytes())
    info["CFBundleShortVersionString"] = read_meliodas_version()
    info_file.write_bytes(plistlib.dumps(info))


def sign_mac_app(
    tree_dir: Path, target: BuildTarget, staged_app: Path, entitlements: str
) -> None:
    run_mach(
        tree_dir, target, "macos-sign", "-a", str(staged_app),
        "-e", entitlements, "-c", "release",
    )


def create_dmg(version: str, target: BuildTarget) -> Path:
    dmg_path = target.dmg_path(version)
    dmg_path.unlink(missing_ok=True)
    subprocess.run(
        ["diskutil", "image", "create", "from", "--format", "ULMO",
         "--volumeName", "Meliodas", str(target.staging_dir), str(dmg_path)],
        check=True,
    )
    return dmg_path


def finish_macos(
    tree_dir: Path, target: BuildTarget, entitlements: str
) -> Path:
    staged_app = stage_mac_app(tree_dir, target)
    shrink_front_end(
        tree_dir, target, target.staging_dir / APP_RESOURCES
    )
    install_defaults(staged_app)
    write_shown_version(staged_app)
    sign_mac_app(tree_dir, target, staged_app, entitlements)
    return create_dmg(read_meliodas_version(), target)


def finish_linux(tree_dir: Path, target: BuildTarget) -> Path:
    packages = sorted(
        (tree_dir / target.objdir_dist).glob(LINUX_PACKAGE_PATTERN)
    )
    if not packages:
        raise SystemExit(f"No Linux package in {target.objdir_dist}.")
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    destination = DIST_DIR / f"meliodas-linux-x86_64-{target.profile}.tar.xz"
    return Path(shutil.copy2(packages[-1], destination))


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build and package Meliodas from the patched source."
    )
    parser.add_argument("--platform", choices=["macos", "linux"],
                        default="macos")
    parser.add_argument("--profile", choices=["dev", "release"],
                        default="dev")
    parser.add_argument("--skip-bootstrap", action="store_true")
    parser.add_argument("--allow-system-bootstrap", action="store_true")
    parser.add_argument("--skip-build", action="store_true")
    parser.add_argument(
        "--debug-entitlements", action="store_true",
        help="Sign so a debugger can attach and DYLD variables work.",
    )
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    tree_dir = existing_source_tree()
    target = BuildTarget(arguments.platform, arguments.profile)
    if target.platform == "linux" and target.profile == "release":
        raise SystemExit("Linux release builds need PGO under Xvfb; "
                         "not supported yet.")
    if not arguments.skip_bootstrap:
        bootstrap(tree_dir, target, arguments.allow_system_bootstrap)
    if not arguments.skip_build:
        run_mach(tree_dir, target, "build")
    run_mach(tree_dir, target, "package")
    if target.platform == "macos":
        entitlements = (
            DEBUGGING_ENTITLEMENTS if arguments.debug_entitlements
            else EVERYDAY_ENTITLEMENTS
        )
        print(finish_macos(tree_dir, target, entitlements))
        return
    print(finish_linux(tree_dir, target))


if __name__ == "__main__":
    main()
