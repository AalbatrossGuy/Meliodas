import shutil
import subprocess
from pathlib import Path

from firefox_release import BROWSER_DIR, source_tree_path

BRANDING_OVERRIDES_DIR = BROWSER_DIR / "branding" / "meliodas"
OVERLAY_DIR = BROWSER_DIR / "overlay"
PATCHES_DIR = BROWSER_DIR / "patches"
APPLIED_MARKER = ".meliodas-applied"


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


def install_overlay(tree_dir: Path) -> None:
    if OVERLAY_DIR.exists():
        shutil.copytree(OVERLAY_DIR, tree_dir, dirs_exist_ok=True)


def read_applied_patches(marker: Path) -> set[str]:
    if not marker.exists():
        return set()
    return set(marker.read_text().splitlines())


def apply_patch_files(tree_dir: Path) -> None:
    marker = tree_dir / APPLIED_MARKER
    applied = read_applied_patches(marker)
    for patch_file in sorted(PATCHES_DIR.rglob("*.patch")):
        patch_name = str(patch_file.relative_to(PATCHES_DIR))
        if patch_name in applied:
            continue
        subprocess.run(
            ["patch", "-p1", "--forward", "--no-backup-if-mismatch",
             "-i", str(patch_file)],
            cwd=tree_dir,
            check=True,
        )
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
