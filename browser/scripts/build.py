import argparse
import os
import plistlib
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from apply_defaults_to_firefox import copy_defaults, install_defaults
from apply_patches import existing_source_tree
from brand_installer_stub import brand_stub
from fetch_speed_profile import MOZILLA_TARGETS, fetch_speed_profile
from firefox_release import (
    APP_RESOURCES,
    BROWSER_DIR,
    DIST_DIR,
    read_meliodas_version,
)
from make_update import build_details

MOZCONFIG_DIR = BROWSER_DIR / "mozconfigs"
GENERATED_MOZCONFIG_DIR = MOZCONFIG_DIR / "generated"
INSTALLER_LOOK_DIR = BROWSER_DIR / "branding" / "installer"
INSTALLER_ICON = BROWSER_DIR / "branding" / "meliodas" / "firefox.ico"
INSTALLER_NAME = "meliodas.exe"
INSTALLER_STUB = "other-licenses/7zstub/firefox/7zSD.Win32.sfx"
LINUX_PACKAGE_PATTERN = "meliodas-*.linux-x86_64.tar.xz"
WINDOWS_PACKAGE_PATTERN = "meliodas-*.win64.zip"
EVERYDAY_ENTITLEMENTS = "meliodas"
DEBUGGING_ENTITLEMENTS = "developer"


@dataclass(frozen=True)
class BuildTarget:
    platform: str
    profile: str

    @property
    def objdir(self) -> Path:
        prefix = "windows-" if self.platform == "windows" else ""
        return Path(f"obj-meliodas-{prefix}{self.profile}")

    @property
    def objdir_dist(self) -> Path:
        return self.objdir / "dist"

    @property
    def uses_speed_profile(self) -> bool:
        return self.profile == "release" and self.platform in MOZILLA_TARGETS

    @property
    def staging_dir(self) -> Path:
        return DIST_DIR / f"dmg-root-{self.profile}.noindex"

    def dmg_path(self, version: str) -> Path:
        return DIST_DIR / f"Meliodas-{version}-macos-{self.profile}.dmg"


def write_mozconfig(target: BuildTarget) -> Path:
    GENERATED_MOZCONFIG_DIR.mkdir(parents=True, exist_ok=True)
    profile = "release-with-profile" if target.uses_speed_profile else (
        target.profile
    )
    layers = ["common", target.platform, profile]
    lines = [f'. "{MOZCONFIG_DIR / layer}.mozconfig"' for layer in layers]
    lines.append(f"mk_add_options MOZ_OBJDIR=@TOPSRCDIR@/{target.objdir}")
    if target.uses_speed_profile:
        speed_profile = fetch_speed_profile(target.platform)
        lines.insert(0, f'MELIODAS_SPEED_PROFILE="{speed_profile}"')
    mozconfig = GENERATED_MOZCONFIG_DIR / (
        f"{target.platform}-{target.profile}.mozconfig"
    )
    mozconfig.write_text("\n".join(lines) + "\n")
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


def list_files_for_updates(tree_dir: Path, settings_dir: Path) -> None:
    script = tree_dir / "config" / "createprecomplete.py"
    subprocess.run(["python3", str(script)], cwd=settings_dir, check=True)


def arrange_installer_window(staging_dir: Path) -> None:
    background_dir = staging_dir / ".background"
    background_dir.mkdir()
    shutil.copy(INSTALLER_LOOK_DIR / "background.png", background_dir)
    shutil.copy(INSTALLER_LOOK_DIR / "DS_Store", staging_dir / ".DS_Store")


def stage_mac_app(tree_dir: Path, target: BuildTarget) -> Path:
    if target.staging_dir.exists():
        shutil.rmtree(target.staging_dir)
    target.staging_dir.mkdir(parents=True)
    packaged_app = tree_dir / target.objdir_dist / "meliodas" / "Meliodas.app"
    staged_app = target.staging_dir / packaged_app.name
    shutil.copytree(packaged_app, staged_app, symlinks=True)
    (target.staging_dir / "Applications").symlink_to("/Applications")
    arrange_installer_window(target.staging_dir)
    return staged_app


def require_matching_build_ids(staged_app: Path) -> None:
    _, build_id = build_details(staged_app / "Contents" / "Resources")
    program = staged_app / "Contents" / "MacOS" / "meliodas"
    if build_id.encode() not in program.read_bytes():
        raise SystemExit(
            f"The program does not carry build ID {build_id}, so installed "
            "copies would keep old cached files. "
            "Run ./mach build binaries first."
        )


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
        ["hdiutil", "create", "-quiet", "-fs", "APFS", "-format", "ULMO",
         "-volname", "Meliodas", "-srcfolder", str(target.staging_dir),
         str(dmg_path)],
        check=True,
    )
    return dmg_path


def finish_macos(
    tree_dir: Path, target: BuildTarget, entitlements: str
) -> Path:
    staged_app = stage_mac_app(tree_dir, target)
    require_matching_build_ids(staged_app)
    shrink_front_end(
        tree_dir, target, target.staging_dir / APP_RESOURCES
    )
    install_defaults(staged_app)
    write_shown_version(staged_app)
    list_files_for_updates(tree_dir, target.staging_dir / APP_RESOURCES)
    sign_mac_app(tree_dir, target, staged_app, entitlements)
    staged_app.touch()
    return create_dmg(read_meliodas_version(), target)


def newest_package(tree_dir: Path, target: BuildTarget, pattern: str) -> Path:
    packages = sorted(
        (tree_dir / target.objdir_dist).glob(pattern),
        key=lambda package: package.stat().st_mtime,
    )
    if not packages:
        raise SystemExit(f"No {pattern} in {target.objdir_dist}.")
    return packages[-1]


def unpack_with_defaults(
    tree_dir: Path, target: BuildTarget, package: Path, folder: Path
) -> Path:
    shutil.unpack_archive(package, folder)
    program_dir = folder / "meliodas"
    start_tile = program_dir / "firefox.VisualElementsManifest.xml"
    if start_tile.exists():
        start_tile.rename(program_dir / "meliodas.VisualElementsManifest.xml")
    shrink_front_end(tree_dir, target, program_dir)
    copy_defaults(program_dir)
    list_files_for_updates(tree_dir, program_dir)
    return program_dir


def finish_linux(tree_dir: Path, target: BuildTarget) -> Path:
    package = newest_package(tree_dir, target, LINUX_PACKAGE_PATTERN)
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    destination = DIST_DIR / f"meliodas-linux-x86_64-{target.profile}.tar.xz"
    with tempfile.TemporaryDirectory() as folder:
        unpack_with_defaults(tree_dir, target, package, Path(folder))
        subprocess.run(
            ["tar", "--owner=0", "--group=0", "--sort=name", "-cJf",
             str(destination), "-C", folder, "meliodas"],
            check=True,
        )
    return destination


def finish_windows(tree_dir: Path, target: BuildTarget) -> Path:
    package = newest_package(tree_dir, target, WINDOWS_PACKAGE_PATTERN)
    name = f"Meliodas-{read_meliodas_version()}-windows-{target.profile}"
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    installer = DIST_DIR / f"{name}-setup.exe"
    with tempfile.TemporaryDirectory() as folder:
        unpack_with_defaults(tree_dir, target, package, Path(folder))
        portable = Path(
            shutil.make_archive(
                str(DIST_DIR / f"{name}-portable"), "zip", folder, "meliodas"
            )
        )
        stub = Path(folder) / "installer-stub.sfx"
        stub.write_bytes(
            brand_stub(
                (tree_dir / INSTALLER_STUB).read_bytes(),
                INSTALLER_ICON.read_bytes(),
                read_meliodas_version(),
            )
        )
        setup_program = Path(folder) / INSTALLER_NAME
        shutil.copy(
            tree_dir / target.objdir
            / "browser/installer/windows/instgen/setup.exe",
            setup_program,
        )
        run_mach(
            tree_dir, target, "repackage", "installer",
            "-o", str(installer),
            "--package", str(portable),
            "--package-name", "meliodas",
            "--tag", str(INSTALLER_LOOK_DIR / "app.tag"),
            "--setupexe", str(setup_program),
            "--sfx-stub", str(stub),
        )
    return installer


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build and package Meliodas from the patched source."
    )
    parser.add_argument("--platform", choices=["macos", "linux", "windows"],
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
    finish = finish_windows if target.platform == "windows" else finish_linux
    print(finish(tree_dir, target))


if __name__ == "__main__":
    main()
