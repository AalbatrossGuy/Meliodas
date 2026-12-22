import os
import subprocess
import sys

from repo_files import CHECKS_DIR, REPO_DIR

CHECKED_FOLDERS = (
    "browser/scripts", "benchmarks", "tests/browser", "tests/checks",
)
IMPORT_FOLDERS = ("browser/scripts", "tests/browser", "tests/checks")


def tool_problems(*arguments: str) -> list[str]:
    search_path = os.pathsep.join(
        str(REPO_DIR / folder) for folder in IMPORT_FOLDERS
    )
    result = subprocess.run(
        [sys.executable, "-m", *arguments],
        cwd=REPO_DIR, capture_output=True, text=True,
        env={**os.environ, "MYPYPATH": search_path},
    )
    if result.returncode == 0:
        return []
    return [(result.stdout + result.stderr).strip()]


def find_problems() -> list[str]:
    problems = tool_problems(
        "ruff", "check", "--config", str(CHECKS_DIR / "ruff.toml"),
        *CHECKED_FOLDERS,
    )
    for folder in CHECKED_FOLDERS:
        problems += tool_problems(
            "mypy", "--config-file", str(CHECKS_DIR / "mypy.ini"), folder,
        )
    return problems
