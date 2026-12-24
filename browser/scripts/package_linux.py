import argparse
import configparser
import os
import platform
import shutil
import subprocess
import tempfile
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from string import Template

from fetch_source import CHUNK_SIZE, DOWNLOAD_DIR, verify_checksum
from firefox_release import BROWSER_DIR, DIST_DIR, read_meliodas_version

PACKAGING_DIR = BROWSER_DIR / "packaging" / "linux"
BRANDING_DIR = BROWSER_DIR / "branding" / "meliodas"
PINNED_TOOLS_FILE = PACKAGING_DIR / "pinned-tools.txt"
RELEASE_TARBALL = DIST_DIR / "meliodas-linux-x86_64-release.tar.xz"
FLATPAK_ID = "com.vargoseus.Meliodas"
ICON_SIZES = (16, 22, 24, 32, 48, 64, 128, 256)
NFPM_FORMATS = {
    "deb": ("deb", "deb"),
    "rpm": ("rpm", "rpm"),
    "arch": ("archlinux", "pkg.tar.zst"),
}
FORMATS = (*NFPM_FORMATS, "appimage", "flatpak")
NFPM_URL = (
    "https://github.com/goreleaser/nfpm/releases/download/"
    "v{version}/nfpm_{version}_{host}.tar.gz"
)
APPIMAGE_RUNTIME_URL = (
    "https://github.com/AppImage/type2-runtime/releases/download/"
    "{version}/runtime-x86_64"
)
TOOLS_IMAGE = "meliodas-pkg-tools"


@dataclass(frozen=True)
class Program:
    folder: Path
    version: str
    window_class: str
    build_date: str

    def launcher_values(self, app_id: str) -> dict[str, str]:
        return {
            "app_id": app_id,
            "version": self.version,
            "window_class": self.window_class,
            "release_date": self.build_date,
        }


def read_pinned_tools() -> dict[str, str]:
    lines = PINNED_TOOLS_FILE.read_text().splitlines()
    return dict(line.split("=", 1) for line in lines)


def fetch_pinned(url: str, sha256: str) -> Path:
    target = DOWNLOAD_DIR / url.rsplit("/", 1)[-1]
    if not target.exists():
        DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(target.name + ".partial")
        with urllib.request.urlopen(url) as response:
            with partial.open("wb") as download:
                shutil.copyfileobj(response, download, CHUNK_SIZE)
        partial.rename(target)
    verify_checksum(target, sha256)
    return target


def fetch_nfpm(folder: Path) -> Path:
    tools = read_pinned_tools()
    host = f"{platform.system()}_{platform.machine()}"
    checksum = tools.get(f"nfpm_{host}_sha256")
    if checksum is None:
        raise SystemExit(f"No pinned nfpm for {host}.")
    url = NFPM_URL.format(version=tools["nfpm_version"], host=host)
    shutil.unpack_archive(fetch_pinned(url, checksum), folder, filter="data")
    return folder / "nfpm"


def fetch_appimage_runtime() -> Path:
    tools = read_pinned_tools()
    url = APPIMAGE_RUNTIME_URL.format(
        version=tools["appimage_runtime_version"]
    )
    return fetch_pinned(url, tools["appimage_runtime_sha256"])


def unpack_program(tarball: Path, folder: Path) -> Program:
    shutil.unpack_archive(tarball, folder, filter="data")
    program_dir = folder / "meliodas"
    parser = configparser.ConfigParser()
    parser.read(program_dir / "application.ini")
    built = datetime.strptime(parser["App"]["BuildID"], "%Y%m%d%H%M%S")
    return Program(
        folder=program_dir,
        version=read_meliodas_version(),
        window_class=parser["App"]["RemotingName"],
        build_date=built.date().isoformat(),
    )


def fill_template(name: str, target: Path, values: dict[str, str]) -> None:
    template = Template((PACKAGING_DIR / name).read_text())
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(template.substitute(values))


def install_icons(icons_dir: Path, app_id: str) -> None:
    for size in ICON_SIZES:
        folder = icons_dir / "hicolor" / f"{size}x{size}" / "apps"
        folder.mkdir(parents=True)
        shutil.copyfile(
            BRANDING_DIR / f"default{size}.png", folder / f"{app_id}.png"
        )


def install_program(
    program: Program, prefix: Path, app_id: str, package_format: str
) -> None:
    program_dir = prefix / "lib" / "meliodas"
    shutil.copytree(program.folder, program_dir)
    (program_dir / "is-packaged-app").write_text(package_format)
    values = program.launcher_values(app_id)
    share_dir = prefix / "share"
    fill_template(
        "meliodas.desktop.in",
        share_dir / "applications" / f"{app_id}.desktop", values,
    )
    fill_template(
        "metainfo.xml.in",
        share_dir / "metainfo" / f"{FLATPAK_ID}.metainfo.xml", values,
    )
    install_icons(share_dir / "icons", app_id)


def output_path(program: Program, extension: str) -> Path:
    return DIST_DIR / f"Meliodas-{program.version}-linux-x86_64.{extension}"


def make_nfpm_package(
    program: Program, work_dir: Path, package_format: str
) -> Path:
    packager, extension = NFPM_FORMATS[package_format]
    install_program(
        program, work_dir / "root" / "usr", "meliodas", package_format
    )
    shutil.copytree(PACKAGING_DIR, work_dir / "packaging")
    package = output_path(program, extension)
    subprocess.run(
        [str(fetch_nfpm(work_dir)), "package",
         "--config", "packaging/nfpm.yaml",
         "--packager", packager, "--target", str(package)],
        cwd=work_dir,
        env={**os.environ, "MELIODAS_VERSION": program.version},
        check=True,
    )
    return package


def run_in_tools_container(work_dir: Path, script: str) -> None:
    subprocess.run(
        ["docker", "build", "--quiet", "--tag", TOOLS_IMAGE,
         str(PACKAGING_DIR)],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    subprocess.run(
        ["docker", "run", "--rm",
         "--volume", f"{work_dir}:/work",
         "--volume", f"{PACKAGING_DIR}:/packaging:ro",
         TOOLS_IMAGE, "sh", f"/packaging/{script}"],
        check=True,
    )


def make_appimage(program: Program, work_dir: Path) -> Path:
    app_dir = work_dir / "AppDir"
    install_program(program, app_dir / "usr", "meliodas", "appimage")
    shutil.copy(PACKAGING_DIR / "appimage" / "AppRun", app_dir)
    shutil.copy(
        app_dir / "usr/share/applications/meliodas.desktop", app_dir
    )
    for icon_name in ("meliodas.png", ".DirIcon"):
        shutil.copyfile(BRANDING_DIR / "default256.png", app_dir / icon_name)
    shutil.copyfile(fetch_appimage_runtime(), work_dir / "runtime")
    run_in_tools_container(work_dir, "appimage/build.sh")
    return Path(
        shutil.move(
            work_dir / "Meliodas.AppImage", output_path(program, "AppImage")
        )
    )


def make_flatpak(program: Program, work_dir: Path) -> Path:
    files_dir = work_dir / "app" / "files"
    install_program(program, files_dir, FLATPAK_ID, "flatpak")
    (files_dir / "bin").mkdir()
    shutil.copy(PACKAGING_DIR / "flatpak" / "meliodas", files_dir / "bin")
    shutil.copy(PACKAGING_DIR / "flatpak" / "metadata", work_dir / "app")
    run_in_tools_container(work_dir, "flatpak/build.sh")
    return Path(
        shutil.move(
            work_dir / "Meliodas.flatpak", output_path(program, "flatpak")
        )
    )


def make_package(
    program: Program, work_dir: Path, package_format: str
) -> Path:
    if package_format == "appimage":
        return make_appimage(program, work_dir)
    if package_format == "flatpak":
        return make_flatpak(program, work_dir)
    return make_nfpm_package(program, work_dir, package_format)


def package_linux(tarball: Path, package_formats: list[str]) -> list[Path]:
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    packages = []
    with tempfile.TemporaryDirectory() as folder:
        work_dir = Path(folder).resolve()
        program = unpack_program(tarball, work_dir)
        for package_format in package_formats:
            format_dir = work_dir / package_format
            format_dir.mkdir()
            packages.append(make_package(program, format_dir, package_format))
            shutil.rmtree(format_dir)
    return packages


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Make Linux packages from the finished Meliodas tarball."
    )
    parser.add_argument("--tarball", type=Path, default=RELEASE_TARBALL)
    parser.add_argument(
        "--formats", nargs="+", choices=FORMATS, default=list(FORMATS)
    )
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    for package in package_linux(arguments.tarball, arguments.formats):
        print(package)


if __name__ == "__main__":
    main()
