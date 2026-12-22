import subprocess
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parents[2]
CHECKS_DIR = REPO_DIR / "tests" / "checks"
OVERLAY_DIR = REPO_DIR / "browser" / "overlay"
GENERATED_DIRS = (
    "browser/overlay/browser/components/meliodaseditor/content/engine/",
)


def repo_files(*suffixes: str) -> list[Path]:
    listing = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others",
         "--exclude-standard"],
        cwd=REPO_DIR, check=True, capture_output=True, text=True,
    )
    names = sorted(name for name in listing.stdout.split("\0") if name)
    return [
        REPO_DIR / name
        for name in names
        if (not suffixes or name.endswith(suffixes))
        and not name.startswith(GENERATED_DIRS)
        and (REPO_DIR / name).is_file()
    ]


def shown_name(path: Path) -> str:
    return str(path.relative_to(REPO_DIR))


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def line_of(text: str, position: int) -> int:
    return text.count("\n", 0, position) + 1
