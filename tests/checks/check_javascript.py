import subprocess

from repo_files import CHECKS_DIR, REPO_DIR, repo_files, shown_name

ESLINT = CHECKS_DIR / "node_modules" / ".bin" / "eslint"


def find_problems() -> list[str]:
    scripts = [
        shown_name(path)
        for path in repo_files(".mjs", ".js", ".cfg")
    ]
    result = subprocess.run(
        [str(ESLINT), "--config", str(CHECKS_DIR / "eslint.config.mjs"),
         "--max-warnings", "0", *scripts],
        cwd=REPO_DIR, capture_output=True, text=True,
    )
    if result.returncode == 0:
        return []
    return [(result.stdout + result.stderr).strip()]
