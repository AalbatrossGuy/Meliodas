import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from firefox_release import BROWSER_DIR

SOURCE_DIR = BROWSER_DIR / "editor-engine"
OUTPUT_DIR = (
    BROWSER_DIR
    / "overlay/browser/components/meliodaseditor/content/engine"
)
ENTRY_POINTS = ("index.mjs", "markdown.mjs", "merge.mjs", "tidy.mjs", "vim.mjs")
LICENSE_FILE = "LICENSES.txt"


def install_packages(build_dir: Path) -> None:
    subprocess.run(
        ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
        cwd=build_dir,
        check=True,
    )


def bundle(build_dir: Path) -> None:
    subprocess.run(
        [
            "node_modules/.bin/esbuild",
            *ENTRY_POINTS,
            "--bundle",
            "--splitting",
            "--minify",
            "--format=esm",
            "--platform=browser",
            "--target=firefox162",
            "--legal-comments=none",
            "--out-extension:.js=.mjs",
            f"--outdir={OUTPUT_DIR}",
        ],
        cwd=build_dir,
        check=True,
    )


def shipped_packages(build_dir: Path) -> list[Path]:
    lock = json.loads((build_dir / "package-lock.json").read_text())
    return sorted(
        build_dir / location
        for location, details in lock["packages"].items()
        if location and not details.get("dev")
    )


def license_text(package_dir: Path) -> str:
    details = json.loads((package_dir / "package.json").read_text())
    texts = [
        path.read_text().strip()
        for path in sorted(package_dir.iterdir())
        if path.name.lower().startswith(("licen", "copying"))
    ]
    body = "\n\n".join(texts) or f"Licence: {details['license']}"
    return f"{details['name']} {details['version']}\n\n{body}\n"


def write_licenses(build_dir: Path) -> None:
    separator = "\n" + "-" * 72 + "\n\n"
    texts = [license_text(path) for path in shipped_packages(build_dir)]
    (OUTPUT_DIR / LICENSE_FILE).write_text(separator.join(texts))


def main() -> None:
    shutil.rmtree(OUTPUT_DIR, ignore_errors=True)
    OUTPUT_DIR.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as temporary_dir:
        build_dir = Path(temporary_dir) / "engine"
        shutil.copytree(SOURCE_DIR, build_dir)
        install_packages(build_dir)
        bundle(build_dir)
        write_licenses(build_dir)


if __name__ == "__main__":
    main()
