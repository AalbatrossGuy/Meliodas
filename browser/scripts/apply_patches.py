import shutil
import subprocess
from pathlib import Path

from firefox_release import BROWSER_DIR, source_tree_path

BRANDING_OVERRIDES_DIR = BROWSER_DIR / "branding" / "meliodas"
OVERLAY_DIR = BROWSER_DIR / "overlay"
PATCHES_DIR = BROWSER_DIR / "patches"
APPLIED_MARKER = ".meliodas-applied"
OVERLAY_MARKER = ".meliodas-overlay-files"


def existing_source_tree() -> Path:
    tree_dir = source_tree_path()
    if not tree_dir.exists():
        raise SystemExit(f"{tree_dir} missing; run fetch_source.py first.")
    return tree_dir


def install_branding(tree_dir: Path) -> None:
    branding_root = tree_dir / "browser" / "branding"
    branding_dir = branding_root / "meliodas"
    if branding_dir.exists():
        shutil.rmtree(branding_dir)
    shutil.copytree(branding_root / "unofficial", branding_dir)
    shutil.copytree(BRANDING_OVERRIDES_DIR, branding_dir, dirs_exist_ok=True)


def overlay_file_names() -> set[str]:
    return {
        str(path.relative_to(OVERLAY_DIR))
        for path in OVERLAY_DIR.rglob("*")
        if path.is_file()
    }


def install_overlay(tree_dir: Path) -> None:
    marker = tree_dir / OVERLAY_MARKER
    added_before = read_lines(marker)
    wanted = overlay_file_names()
    for name in added_before - wanted:
        (tree_dir / name).unlink(missing_ok=True)
    added = {
        name
        for name in wanted
        if name in added_before or not (tree_dir / name).exists()
    }
    shutil.copytree(OVERLAY_DIR, tree_dir, dirs_exist_ok=True)
    marker.write_text("\n".join(sorted(added)) + "\n")


def read_lines(marker: Path) -> set[str]:
    if not marker.exists():
        return set()
    return set(marker.read_text().splitlines())


def run_patch(tree_dir: Path, patch_file: Path, *options: str) -> bool:
    command = ["patch", "-p1", *options, "-i", str(patch_file)]
    return subprocess.run(command, cwd=tree_dir).returncode == 0


def ensure_applied(tree_dir: Path, patch_file: Path) -> bool:
    if run_patch(tree_dir, patch_file, "--forward", "--dry-run"):
        return run_patch(
            tree_dir, patch_file, "--forward", "--no-backup-if-mismatch"
        )
    return run_patch(tree_dir, patch_file, "--reverse", "--dry-run", "--force")


def apply_patch_files(tree_dir: Path) -> None:
    marker = tree_dir / APPLIED_MARKER
    applied = read_lines(marker)
    for patch_file in sorted(PATCHES_DIR.rglob("*.patch")):
        patch_name = str(patch_file.relative_to(PATCHES_DIR))
        if patch_name in applied:
            continue
        if not ensure_applied(tree_dir, patch_file):
            raise SystemExit(f"{patch_name} does not apply")
        applied.add(patch_name)
        marker.write_text("\n".join(sorted(applied)) + "\n")


def main() -> None:
    tree_dir = existing_source_tree()
    install_branding(tree_dir)
    install_overlay(tree_dir)
    apply_patch_files(tree_dir)
    print(tree_dir)


if __name__ == "__main__":
    main()
