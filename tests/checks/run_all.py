import argparse
import importlib
import subprocess
import sys

from repo_files import REPO_DIR, repo_files, shown_name

MODULE_GROUPS = {
    "secrets": ("check_secrets",),
    "files": ("check_files",),
    "front-end": (
        "check_javascript", "check_styles", "check_fluent", "check_names",
    ),
    "python": ("check_python",),
    "tree": ("check_tree",),
}
CARGO_COMMANDS = (
    ("fmt", "--check"),
    ("clippy", "--all-targets", "--locked", "--", "-D", "warnings"),
    ("test", "--locked"),
)


def command_problems(command: list[str], folder: str) -> list[str]:
    result = subprocess.run(
        command, cwd=REPO_DIR / folder, capture_output=True, text=True
    )
    if result.returncode == 0:
        return []
    return [(result.stdout + result.stderr).strip()]


def unit_problems() -> list[str]:
    tests = [
        shown_name(path)
        for path in repo_files(".test.mjs")
    ]
    if not tests:
        return ["no unit tests found under tests/unit"]
    return command_problems(
        ["node", "--import", "./tests/unit/load.mjs", "--test", *tests], "."
    )


def server_problems() -> list[str]:
    return [
        problem
        for arguments in CARGO_COMMANDS
        for problem in command_problems(["cargo", *arguments], "server")
    ]


def group_problems(group: str) -> list[str]:
    if group == "unit":
        return unit_problems()
    if group == "server":
        return server_problems()
    return [
        problem
        for module_name in MODULE_GROUPS[group]
        for problem in importlib.import_module(module_name).find_problems()
    ]


def main() -> None:
    every_group = [*MODULE_GROUPS, "unit", "server"]
    parser = argparse.ArgumentParser(description="Run Meliodas checks.")
    parser.add_argument("groups", nargs="*", help=", ".join(every_group))
    groups = parser.parse_args().groups or every_group
    unknown = set(groups) - set(every_group)
    if unknown:
        parser.error(f"unknown group: {', '.join(sorted(unknown))}")
    failed = []
    for group in groups:
        problems = group_problems(group)
        print(f"== {group}: {'FAILED' if problems else 'ok'}", flush=True)
        for problem in problems:
            print(problem, flush=True)
        if problems:
            failed.append(group)
    if failed:
        sys.exit(f"Failed: {', '.join(failed)}")


if __name__ == "__main__":
    main()
