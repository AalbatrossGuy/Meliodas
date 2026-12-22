import os
import subprocess

from repo_files import REPO_DIR

SHARED = (".github/workflows/checks.yml", "tests/checks/")
AREA_PREFIXES = {
    "tree": ("browser/", *SHARED),
    "server": ("server/", *SHARED),
}


def changed_names(base: str) -> list[str] | None:
    if not base:
        return None
    result = subprocess.run(
        ["git", "diff", "--name-only", base, "HEAD"],
        cwd=REPO_DIR, capture_output=True, text=True,
    )
    if result.returncode != 0:
        return None
    return result.stdout.splitlines()


def main() -> None:
    names = changed_names(os.environ.get("BASE_COMMIT", ""))
    for area, prefixes in AREA_PREFIXES.items():
        is_changed = names is None or any(
            name.startswith(prefixes) for name in names
        )
        print(f"{area}={str(is_changed).lower()}")


if __name__ == "__main__":
    main()
