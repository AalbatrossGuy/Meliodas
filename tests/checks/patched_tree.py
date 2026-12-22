import subprocess
import sys
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from repo_files import OVERLAY_DIR, REPO_DIR

sys.path.insert(0, str(REPO_DIR / "browser" / "scripts"))

import apply_patches  # noqa: E402
import fetch_source  # noqa: E402
from firefox_release import read_pinned_release  # noqa: E402


@dataclass
class PatchedTree:
    root: Path
    added_files: list[str]
    patch_problems: list[str]


def pristine_archive() -> Path:
    version, checksum = read_pinned_release()
    archive = fetch_source.download_archive(version)
    fetch_source.verify_checksum(archive, checksum)
    return archive


def extract_into(folder: Path) -> Path:
    version, _ = read_pinned_release()
    archive = pristine_archive()
    subprocess.run(["tar", "-xf", str(archive), "-C", str(folder)], check=True)
    return folder / f"firefox-{version}"


def files_missing_upstream(tree: Path) -> list[str]:
    overlay_files = [
        str(path.relative_to(OVERLAY_DIR))
        for path in sorted(OVERLAY_DIR.rglob("*"))
        if path.is_file() and path.name != ".DS_Store"
    ]
    return [name for name in overlay_files if not (tree / name).exists()]


def apply_one_patch(tree: Path, patch_file: Path) -> str:
    result = subprocess.run(
        ["patch", "-p1", "--forward", "--fuzz=0", "--no-backup-if-mismatch",
         "-i", str(patch_file)],
        cwd=tree, capture_output=True, text=True,
    )
    if result.returncode == 0:
        return ""
    name = patch_file.relative_to(apply_patches.PATCHES_DIR)
    return f"patch {name} does not apply without fuzz:\n{result.stdout}"


def apply_all_patches(tree: Path) -> list[str]:
    patch_files = sorted(apply_patches.PATCHES_DIR.rglob("*.patch"))
    problems = [apply_one_patch(tree, patch) for patch in patch_files]
    return [problem for problem in problems if problem]


@contextmanager
def patched_tree() -> Iterator[PatchedTree]:
    with tempfile.TemporaryDirectory(prefix="meliodas-tree-") as folder:
        tree = extract_into(Path(folder))
        added_files = files_missing_upstream(tree)
        apply_patches.install_branding(tree)
        apply_patches.install_overlay(tree)
        yield PatchedTree(tree, added_files, apply_all_patches(tree))
