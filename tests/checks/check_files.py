import json

from repo_files import read_text, repo_files, shown_name

LINE_LIMIT = 500
CODE_SUFFIXES = (
    ".py", ".mjs", ".js", ".css", ".html", ".rs", ".sh", ".ftl", ".cfg",
    ".sql", ".yml",
)


def size_problems() -> list[str]:
    counted = [
        (shown_name(path), len(read_text(path).splitlines()))
        for path in repo_files(*CODE_SUFFIXES)
    ]
    return [
        f"{name} has {lines} lines, over {LINE_LIMIT}"
        for name, lines in counted
        if lines > LINE_LIMIT
    ]


def json_problems() -> list[str]:
    problems = []
    for path in repo_files(".json"):
        try:
            json.loads(read_text(path))
        except json.JSONDecodeError as error:
            problems.append(f"{shown_name(path)}:{error.lineno} {error.msg}")
    return problems


def find_problems() -> list[str]:
    return [*size_problems(), *json_problems()]
